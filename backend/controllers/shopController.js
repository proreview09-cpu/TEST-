const Shop = require('../models/Shop');
const Review = require('../models/Review');
const TokenUsage = require('../models/TokenUsage');
const { generateReviewsForShop } = require('../services/openaiService');

function getFrontendUrl(req) {
  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:5176';
  return `${protocol}://${host}`;
}

exports.getMyShop = async (req, res) => {
  try {
    const shop = await Shop.findOne({ owner: req.user._id }).populate('category', 'name');
    if (!shop) return res.status(404).json({ message: 'No shop found' });

    const reviewStats = await Review.aggregate([
      { $match: { shop: shop._id } },
      { $group: { _id: null, total: { $sum: 1 }, used: { $sum: { $cond: ['$isUsed', 1, 0] } }, posted: { $sum: { $cond: ['$isPosted', 1, 0] } } } },
    ]);

    const tokenStats = await TokenUsage.aggregate([
      { $match: { shop: shop._id } },
      { $group: { _id: null, totalTokens: { $sum: '$totalTokens' }, totalCalls: { $sum: 1 }, reviewsGenerated: { $sum: '$reviewsGenerated' } } },
    ]);

    res.json({
      shop,
      reviewLink: `${getFrontendUrl(req)}/review/${shop._id}`,
      stats: {
        totalReviews: reviewStats[0]?.total || 0,
        usedReviews: reviewStats[0]?.used || 0,
        postedReviews: reviewStats[0]?.posted || 0,
        availableReviews: (reviewStats[0]?.total || 0) - (reviewStats[0]?.used || 0),
        totalCopied: shop.totalReviewsCopied,
        totalPosted: shop.totalReviewsPosted,
      },
      tokenUsage: tokenStats[0] || { totalTokens: 0, totalCalls: 0, reviewsGenerated: 0 },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateMyShop = async (req, res) => {
  try {
    const shop = await Shop.findOne({ owner: req.user._id });
    if (!shop) return res.status(404).json({ message: 'No shop found' });
    if (!shop.canOwnerSetTone) return res.status(403).json({ message: 'Admin has disabled this feature' });

    const { reviewTone, language } = req.body;
    if (reviewTone) shop.reviewTone = reviewTone;
    if (language) shop.language = language;
    await shop.save();

    if (reviewTone || language) {
      await Review.deleteMany({ shop: shop._id });
      try {
        const reviews = await generateReviewsForShop(shop, shop.reviewBatchSize || 50);
        if (reviews.length) await Review.insertMany(reviews.map((content) => ({ shop: shop._id, content })));
      } catch (genErr) {
        console.error('Review regeneration failed:', genErr.message);
      }
    }

    res.json({ shop });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
