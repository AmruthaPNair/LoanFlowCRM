const mongoose = require('mongoose');
module.exports = mongoose.model('Notification', new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  title: String,
  message: String,
  type: { type: String, default: 'info' },
  read: { type: Boolean, default: false }
}, { timestamps: true }));
