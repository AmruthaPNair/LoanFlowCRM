const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: Date, required: true },
  time: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  reason: { type: String, required: true, trim: true },
  notes: String,
  status: { type: String, enum: ['Pending','Completed','Cancelled'], default: 'Pending' }
}, { timestamps: true });
module.exports = mongoose.model('FollowUp', schema);
