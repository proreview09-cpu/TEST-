const Shop = require('../models/Shop');
const Review = require('../models/Review');
const { generateReviewsForShop } = require('../services/openaiService');
const { log } = require('../services/logService');

exports.getShopPublic = async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.shopId);
    if (!shop || !shop.isActive) return res.status(404).json({ message: 'Shop not found' });

    const unusedReviews = await Review.find({ shop: shop._id, isUsed: false })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('_id content');

    res.json({
      shop: {
        _id: shop._id,
        shopName: shop.shopName,
        businessName: shop.businessName,
        googleReviewUrl: shop.googleReviewUrl,
        language: shop.language,
        captureFields: shop.captureFields || [],
      },
      reviews: unusedReviews,
      reviewCount: unusedReviews.length,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.copyReview = async (req, res) => {
  try {
    const review = await Review.findById(req.params.reviewId);
    if (!review) return res.status(404).json({ message: 'Review not found' });
    if (review.isUsed) return res.status(400).json({ message: 'Review already used' });

    review.isUsed = true;
    review.usedAt = new Date();
    review.copiedByIp = req.ip || req.connection?.remoteAddress || '';
    review.copiedByUA = (req.headers['user-agent'] || '').substring(0, 200);
    await review.save();

    const shop = await Shop.findByIdAndUpdate(review.shop, { $inc: { totalReviewsCopied: 1 } }, { new: true });
    log('COPY', 'review', `Review copied for "${shop.shopName}"`, { shop: shop._id, ip: req.ip });

    const unusedCount = await Review.countDocuments({ shop: review.shop, isUsed: false });
    if (unusedCount < shop.reviewPoolMin) {
      generateReviewsForShop(shop, shop.reviewBatchSize || 10)
        .then(async (reviews) => {
          if (reviews.length) await Review.insertMany(reviews.map((content) => ({ shop: shop._id, content })));
          log('GENERATE', 'reviews', `Auto-refilled ${reviews.length} reviews for "${shop.shopName}"`, { shop: shop._id });
        })
        .catch((err) => console.error('Refill generation failed:', err.message));
    }

    res.json({ message: 'Review copied successfully', googleReviewUrl: shop.googleReviewUrl });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.generateMore = async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.shopId);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    const unusedCount = await Review.countDocuments({ shop: shop._id, isUsed: false });
    const needed = Math.max(0, shop.reviewPoolMin - unusedCount);

    if (needed > 0) {
      const reviews = await generateReviewsForShop(shop, needed);
      if (reviews.length) await Review.insertMany(reviews.map((content) => ({ shop: shop._id, content })));
      return res.json({ message: `Generated ${reviews.length} new reviews`, generated: reviews.length });
    }

    res.json({ message: 'Pool is full', generated: 0 });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.markPosted = async (req, res) => {
  try {
    const review = await Review.findById(req.params.reviewId);
    if (!review) return res.status(404).json({ message: 'Review not found' });
    if (review.isPosted) return res.json({ message: 'Already marked as posted' });

    review.isPosted = true;
    review.postedAt = new Date();
    await review.save();

    const shop = await Shop.findByIdAndUpdate(review.shop, { $inc: { totalReviewsPosted: 1 } }, { new: true });
    log('POSTED', 'review', `Review posted on Google for "${shop.shopName}"`, { shop: shop._id, ip: req.ip });

    res.json({ message: 'Review marked as posted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
