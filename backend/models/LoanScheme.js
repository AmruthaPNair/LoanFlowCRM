const mongoose = require('mongoose');
module.exports = mongoose.model('LoanScheme', new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  bank: { type: mongoose.Schema.Types.ObjectId, ref: 'Bank', required: true },
  loanType: { type: String, required: true },
  interestRate: { type: Number, required: true, min: 0.01 },
  minimumAmount: { type: Number, min: 0 },
  maximumAmount: { type: Number, min: 0 },
  tenure: String,
  eligibility: String,
  status: { type: String, enum: ['Active','Inactive'], default: 'Active' }
}, { timestamps: true }));
