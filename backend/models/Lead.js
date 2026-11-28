const mongoose = require('mongoose');

const leadSchema = new mongoose.Schema({
  customerName: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  alternatePhone: String,
  email: { type: String, trim: true, lowercase: true, match: /^(?:|[^\s@]+@[^\s@]+\.[^\s@]+)$/ },
  city: String,
  state: String,
  address: String,
  employmentType: String,
  monthlyIncome: { type: Number, min: 0 },
  loanType: { type: String, enum: ['Personal Loan', 'Home Loan', 'Business Loan', 'Vehicle Loan', 'Education Loan', 'Other'], required: true },
  requestedAmount: { type: Number, required: true, min: 1 },
  leadSource: { type: String, default: 'Website' },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  assignedAt: { type: Date, default: null },
  status: { type: String, enum: ['New','Assigned','Contacted','Interested','Not Interested','Follow-up','Documents Pending','Application Submitted','Approved','Rejected','Disbursed'], default: 'New' },
  priority: { type: String, enum: ['Low','Medium','High'], default: 'Medium' },
  remarks: String
}, { timestamps: true });

leadSchema.index({ phone: 1 }, { unique: true });
leadSchema.index({ assignedTo: 1, assignedAt: -1 });

module.exports = mongoose.model('Lead', leadSchema);
