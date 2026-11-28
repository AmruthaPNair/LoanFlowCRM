const mongoose = require('mongoose');
const callSchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  callDate: { type: Date, default: Date.now },
  duration: { type: Number, default: 0, min: 0 },
  outcome: { type: String, enum: ['Connected','Not Connected','Busy','No Answer','Interested','Not Interested','Follow-up Required'], required: true },
  remarks: String,
  nextFollowUpDate: Date,
  followUpNotes: String,
  idempotencyKey: { type: String, unique: true, sparse: true }
}, { timestamps: true });
callSchema.index({ lead: 1, employee: 1, callDate: 1 });
module.exports = mongoose.model('CallLog', callSchema);
