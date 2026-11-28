const mongoose = require('mongoose');

module.exports = mongoose.model('AppSettings', new mongoose.Schema({
  key: { type: String, default: 'global', unique: true },
  companyName: { type: String, default: 'LoanFlow CRM', trim: true },
  defaultDailyCallTarget: { type: Number, default: 100, min: 1, max: 1000 },
  timezone: { type: String, default: 'Asia/Kolkata', trim: true },
  contactEmail: { type: String, default: '', trim: true, lowercase: true },
  maximumDocumentSizeMb: { type: Number, default: 5, min: 1, max: 25 }
}, { timestamps: true }));
