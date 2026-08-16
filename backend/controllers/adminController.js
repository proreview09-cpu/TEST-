const User = require('../models/User');
const Shop = require('../models/Shop');
const Review = require('../models/Review');
const Category = require('../models/Category');
const Setting = require('../models/Setting');
const TokenUsage = require('../models/TokenUsage');
const ActivityLog = require('../models/ActivityLog');
const { generateQR } = require('../services/qrService');
const { generateReviewsForShop } = require('../services/openaiService');
const { log } = require('../services/logService');

function getFrontendUrl(req) {
  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:5176';
  return `${protocol}://${host}`;
}

async function globalDefaults() {
  const tone = await Setting.findOne({ key: 'defaultTone' });
  const language = await Setting.findOne({ key: 'defaultLanguage' });
  return { tone: tone?.value || 'friendly', language: language?.value || 'english' };
}

exports.getDashboard = async (req, res) => {
  try {
    const totalShops = await Shop.countDocuments();
    const activeShops = await Shop.countDocuments({ isActive: true });
    const totalShopOwners = await User.countDocuments({ role: 'shop_owner' });
    const totalCategories = await Category.countDocuments();
    const totalReviewsGenerated = await Review.countDocuments();
    const copiedResult = await Shop.aggregate([{ $group: { _id: null, total: { $sum: '$totalReviewsCopied' } } }]);
    const postedResult = await Shop.aggregate([{ $group: { _id: null, total: { $sum: '$totalReviewsPosted' } } }]);

    const tokenStats = await TokenUsage.aggregate([
      { $group: { _id: null, totalTokens: { $sum: '$totalTokens' }, totalCalls: { $sum: 1 }, promptTokens: { $sum: '$promptTokens' }, completionTokens: { $sum: '$completionTokens' } } },
    ]);

    const recentShops = await Shop.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('owner', 'name email')
      .populate('category', 'name');

    res.json({
      stats: {
        totalShops,
        activeShops,
        totalShopOwners,
        totalCategories,
        totalReviewsGenerated,
        totalReviewsCopied: copiedResult[0]?.total || 0,
        totalReviewsPosted: postedResult[0]?.total || 0,
        tokenUsage: tokenStats[0] || { totalTokens: 0, totalCalls: 0, promptTokens: 0, completionTokens: 0 },
      },
      recentShops,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getShops = async (req, res) => {
  try {
    const shops = await Shop.find()
      .populate('owner', 'name email')
      .populate('category', 'name')
      .sort({ createdAt: -1 });
    res.json({ shops });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createShop = async (req, res) => {
  try {
    const {
      ownerEmail, ownerName, ownerPassword,
      shopName, businessName, googleReviewUrl,
      reviewTone, address, phone, language,
      canOwnerSetTone, reviewPoolMin, reviewBatchSize,
      category, aiPrompt, promptMode, captureFields,
    } = req.body;

    if (!ownerEmail || !shopName || !businessName || !googleReviewUrl) {
      return res.status(400).json({ message: 'Owner email, shop name, business name and Google review URL are required' });
    }

    let owner = await User.findOne({ email: ownerEmail.toLowerCase() });
    if (!owner) {
      owner = await User.create({
        name: ownerName || ownerEmail.split('@')[0],
        email: ownerEmail,
        password: ownerPassword || 'password123',
        role: 'shop_owner',
      });
    }

    const gd = await globalDefaults();
    const cat = category ? await Category.findById(category) : null;

    const shop = await Shop.create({
      shopName,
      businessName,
      ownerName: ownerName || owner.name,
      googleReviewUrl,
      address: address || '',
      phone: phone || '',
      reviewTone: reviewTone || gd.tone,
      language: language || gd.language,
      canOwnerSetTone: !!canOwnerSetTone,
      reviewPoolMin: parseInt(reviewPoolMin, 10) > 0 ? parseInt(reviewPoolMin, 10) : 50,
      reviewBatchSize: parseInt(reviewBatchSize, 10) > 0 ? parseInt(reviewBatchSize, 10) : 50,
      category: cat?._id || null,
      aiPrompt: (aiPrompt || '').trim(),
      promptMode: promptMode || 'override',
      captureFields: Array.isArray(captureFields) ? captureFields : [],
      owner: owner._id,
    });

    const { url, qrDataUrl } = await generateQR(shop._id.toString(), getFrontendUrl(req));
    shop.qrCodeData = qrDataUrl;
    await shop.save();

    const warnings = [];
    try {
      const reviews = await generateReviewsForShop(shop, shop.reviewBatchSize);
      if (reviews.length) await Review.insertMany(reviews.map((content) => ({ shop: shop._id, content })));
      log('GENERATE', 'reviews', `Generated ${reviews.length} reviews for "${shopName}"`, { performedBy: req.user.email, performedByRole: 'admin', shop: shop._id });
    } catch (genErr) {
      console.error('Review generation failed:', genErr.message);
      warnings.push('Review generation failed: ' + genErr.message);
      log('ERROR', 'reviews', `Review generation failed for "${shopName}": ${genErr.message}`, { performedBy: req.user.email, shop: shop._id });
    }

    log('CREATE', 'shop', `Created shop "${shopName}"`, { performedBy: req.user.email, performedByRole: 'admin', shop: shop._id });
    res.status(201).json({ shop, reviewLink: url, warnings });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getShop = async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id)
      .populate('owner', 'name email')
      .populate('category', 'name description')
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    const reviewStats = await Review.aggregate([
      { $match: { shop: shop._id } },
      { $group: { _id: null, total: { $sum: 1 }, used: { $sum: { $cond: ['$isUsed', 1, 0] } }, posted: { $sum: { $cond: ['$isPosted', 1, 0] } } } },
    ]);

    const tokenStats = await TokenUsage.aggregate([
      { $match: { shop: shop._id } },
      { $group: { _id: null, totalTokens: { $sum: '$totalTokens' }, totalCalls: { $sum: 1 }, promptTokens: { $sum: '$promptTokens' }, completionTokens: { $sum: '$completionTokens' }, reviewsGenerated: { $sum: '$reviewsGenerated' } } },
    ]);

    const { qrDataUrl } = await generateQR(shop._id.toString(), getFrontendUrl(req));
    if (shop.qrCodeData !== qrDataUrl) {
      shop.qrCodeData = qrDataUrl;
      await shop.save();
    }

    res.json({
      shop,
      stats: {
        totalReviews: reviewStats[0]?.total || 0,
        usedReviews: reviewStats[0]?.used || 0,
        postedReviews: reviewStats[0]?.posted || 0,
        availableReviews: (reviewStats[0]?.total || 0) - (reviewStats[0]?.used || 0),
      },
      tokenUsage: tokenStats[0] || { totalTokens: 0, totalCalls: 0, promptTokens: 0, completionTokens: 0, reviewsGenerated: 0 },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateShop = async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    const updatable = ['shopName', 'businessName', 'ownerName', 'address', 'phone', 'googleReviewUrl', 'reviewTone', 'language', 'canOwnerSetTone', 'isActive', 'reviewPoolMin', 'reviewBatchSize', 'category', 'aiPrompt', 'promptMode', 'captureFields'];
    for (const field of updatable) {
      if (req.body[field] !== undefined) shop[field] = req.body[field];
    }
    await shop.save();

    const needsRegen = ['shopName', 'businessName', 'reviewTone', 'language', 'aiPrompt', 'category'].some((f) => req.body[f] !== undefined);
    if (needsRegen) {
      await Review.deleteMany({ shop: shop._id });
      try {
        const reviews = await generateReviewsForShop(shop, shop.reviewBatchSize || 50);
        if (reviews.length) await Review.insertMany(reviews.map((content) => ({ shop: shop._id, content })));
        log('REGENERATE', 'reviews', `Regenerated ${reviews.length} reviews for "${shop.shopName}"`, { performedBy: req.user.email, performedByRole: 'admin', shop: shop._id });
      } catch (genErr) {
        console.error('Review regeneration failed:', genErr.message);
      }
    }

    log('UPDATE', 'shop', `Updated shop "${shop.shopName}"`, { performedBy: req.user.email, performedByRole: 'admin', shop: shop._id });
    res.json({ shop });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.deleteShop = async (req, res) => {
  try {
    const shop = await Shop.findByIdAndDelete(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });
    await Review.deleteMany({ shop: shop._id });
    log('DELETE', 'shop', `Deleted shop "${shop.shopName}"`, { performedBy: req.user.email, performedByRole: 'admin', shop: shop._id });
    res.json({ message: 'Shop deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getShopReviews = async (req, res) => {
  try {
    const { page = 1, limit = 20, filter = 'all' } = req.query;
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    const query = { shop: shop._id };
    if (filter === 'available') query.isUsed = false;
    if (filter === 'used' || filter === 'copied') query.isUsed = true;

    const sort = filter === 'available' ? { createdAt: -1 } : { usedAt: -1, createdAt: -1 };
    const skip = (Number(page) - 1) * Number(limit);

    const [reviews, total] = await Promise.all([
      Review.find(query).sort(sort).skip(skip).limit(Number(limit))
        .select('content isUsed usedAt isPosted postedAt copiedByIp copiedByUA createdAt'),
      Review.countDocuments(query),
    ]);

    res.json({ reviews, total, page: Number(page), pages: Math.ceil(total / Number(limit)) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.regenerateShopReviews = async (req, res) => {
  try {
    const shop = await Shop.findById(req.params.id);
    if (!shop) return res.status(404).json({ message: 'Shop not found' });

    await Review.deleteMany({ shop: shop._id, isUsed: false });
    const unusedCount = await Review.countDocuments({ shop: shop._id, isUsed: false });
    const needed = Math.max(shop.reviewPoolMin - unusedCount, shop.reviewBatchSize || 50);

    const reviews = await generateReviewsForShop(shop, needed);
    if (reviews.length) await Review.insertMany(reviews.map((content) => ({ shop: shop._id, content })));

    log('REGENERATE', 'reviews', `Regenerated ${reviews.length} reviews for "${shop.shopName}"`, { performedBy: req.user.email, performedByRole: 'admin', shop: shop._id });
    res.json({ message: `Generated ${reviews.length} new reviews`, generated: reviews.length });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getSettings = async (req, res) => {
  try {
    const openaiKey = await Setting.findOne({ key: 'openaiApiKey' });
    const defaultTone = await Setting.findOne({ key: 'defaultTone' });
    const defaultLanguage = await Setting.findOne({ key: 'defaultLanguage' });
    const aiProviders = await Setting.findOne({ key: 'aiProviders' });
    const defaultPrompt = await Setting.findOne({ key: 'defaultPrompt' });

    let providers = [];
    if (aiProviders && Array.isArray(aiProviders.value) && aiProviders.value.length) {
      providers = aiProviders.value;
    } else if (openaiKey?.value && String(openaiKey.value).trim() && openaiKey.value !== 'your_openai_api_key_here') {
      providers = [{ provider: 'OpenAI', apiKey: openaiKey.value, model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', priority: 1, enabled: true }];
    }

    res.json({
      openaiApiKey: openaiKey?.value || '',
      defaultTone: defaultTone?.value || 'friendly',
      defaultLanguage: defaultLanguage?.value || 'english',
      aiProviders: providers,
      defaultPrompt: defaultPrompt?.value || '',
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const { openaiApiKey, defaultTone, defaultLanguage, aiProviders, defaultPrompt } = req.body;

    if (openaiApiKey !== undefined) {
      await Setting.findOneAndUpdate({ key: 'openaiApiKey' }, { value: openaiApiKey }, { upsert: true });
    }
    if (defaultTone) {
      await Setting.findOneAndUpdate({ key: 'defaultTone' }, { value: defaultTone }, { upsert: true });
    }
    if (defaultLanguage) {
      await Setting.findOneAndUpdate({ key: 'defaultLanguage' }, { value: defaultLanguage }, { upsert: true });
    }
    if (aiProviders !== undefined) {
      const clean = Array.isArray(aiProviders)
        ? aiProviders.filter((p) => p && p.apiKey && String(p.apiKey).trim()).map((p, i) => ({
            provider: p.provider || 'OpenAI',
            apiKey: p.apiKey,
            model: p.model || 'gpt-4o-mini',
            baseUrl: p.baseUrl || 'https://api.openai.com/v1',
            priority: typeof p.priority === 'number' ? p.priority : i + 1,
            enabled: p.enabled !== false,
          }))
        : [];
      await Setting.findOneAndUpdate({ key: 'aiProviders' }, { value: clean }, { upsert: true });
    }
    if (defaultPrompt !== undefined) {
      await Setting.findOneAndUpdate({ key: 'defaultPrompt' }, { value: defaultPrompt }, { upsert: true });
    }

    log('SETTINGS', 'settings', 'Settings updated', { performedBy: req.user.email, performedByRole: 'admin' });
    res.json({ message: 'Settings updated' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createOwner = async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return res.status(400).json({ message: 'Email already registered' });

    const user = await User.create({ name, email, password, role: 'shop_owner' });
    log('CREATE', 'owner', `Created shop owner "${name}"`, { performedBy: req.user.email, performedByRole: 'admin' });
    res.status(201).json({ user });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getLogs = async (req, res) => {
  try {
    const { page = 1, limit = 30, action } = req.query;
    const filter = {};
    if (action) filter.action = action;

    const logs = await ActivityLog.find(filter)
      .sort({ timestamp: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const total = await ActivityLog.countDocuments(filter);
    res.json({ logs, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
