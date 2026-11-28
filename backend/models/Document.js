const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  documentType: { type: String, enum: ['Aadhaar','PAN','Bank Statement','Salary Slip','Employment Proof','Address Proof','Other'], required: true },
  fileName: { type: String, required: true },
  filePath: { type: String, required: true },
  mimeType: String,
  size: Number,
  status: { type: String, enum: ['Pending Verification','Verified','Rejected'], default: 'Pending Verification' },
  verificationRemarks: String,
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });
module.exports = mongoose.model('Document', schema);
