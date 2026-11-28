const mongoose = require('mongoose');
module.exports = mongoose.model('Bank', new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  contactName: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true, match: /^(?:|[^\s@]+@[^\s@]+\.[^\s@]+)$/ },
  phone: { type: String, trim: true, match: /^(?:|[+()\-\s\d]{7,20})$/ },
  status: { type: String, enum: ['Active','Inactive'], default: 'Active' }
}, { timestamps: true }));
