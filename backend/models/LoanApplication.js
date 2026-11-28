const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  applicationId: { type: String, unique: true, required: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  bank: { type: mongoose.Schema.Types.ObjectId, ref: 'Bank', required: true },
  scheme: { type: mongoose.Schema.Types.ObjectId, ref: 'LoanScheme', required: true },
  loanType: String,
  loanAmount: { type: Number, required: true, min: 1 },
  applicationDate: { type: Date, default: Date.now },
  status: { type: String, enum: ['Draft','Documents Pending','Submitted','Under Review','Approved','Rejected','Disbursed','Closed'], default: 'Draft' },
  remarks: String,
  approvalDate: Date,
  disbursementDate: Date,
  disbursedAmount: { type: Number, min: 0 },
  closureDate: Date,
  closureReason: String,
  timeline: [{ status: String, note: String, date: { type: Date, default: Date.now } }]
}, { timestamps: true });
module.exports = mongoose.model('LoanApplication', schema);
