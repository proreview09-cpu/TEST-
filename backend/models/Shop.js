const mongoose = require('mongoose');

const shopSchema = new mongoose.Schema({
  shopName: { type: String, required: true, trim: true },
  businessName: { type: String, required: true, trim: true },
  ownerName: { type: String, trim: true, default: '' },
  address: { type: String, trim: true, default: '' },
  phone: { type: String, trim: true, default: '' },
  googleReviewUrl: { type: String, required: true, trim: true },
  qrCodeData: { type: String, default: '' },
  reviewTone: {
    type: String,
    enum: ['professional', 'friendly', 'casual', 'enthusiastic', 'grateful', 'humorous'],
    default: 'friendly',
  },
  language: {
    type: String,
    enum: ['english', 'gujarati', 'hindi'],
    default: 'english',
  },
  canOwnerSetTone: { type: Boolean, default: false },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  isActive: { type: Boolean, default: true },
  totalReviewsCopied: { type: Number, default: 0 },
  totalReviewsPosted: { type: Number, default: 0 },
  reviewPoolMin: { type: Number, default: 50 },
  reviewBatchSize: { type: Number, default: 50 },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
  aiPrompt: { type: String, trim: true, default: '' },
  promptMode: {
    type: String,
    enum: ['override', 'merge'],
    default: 'override',
  },
  captureFields: { type: [String], default: [] },
}, { timestamps: true });

module.exports = mongoose.model('Shop', shopSchema);
