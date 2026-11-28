const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true },
  employeeId: { type: String, trim: true, unique: true, sparse: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  password: { type: String, required: true, minlength: 8, select: false },
  passwordChangedAt: { type: Date, default: null },
  tokenVersion: { type: Number, default: 0 },
  role: { type: String, enum: ['Admin', 'Staff'], default: 'Staff' },
  department: { type: String, default: 'Sales' },
  designation: { type: String, default: 'Loan Executive' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  dailyCallTarget: { type: Number, default: 100, min: 1 },
  dateJoined: { type: Date, default: Date.now }
}, { timestamps: true });

userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});
userSchema.methods.comparePassword = function(password) {
  return bcrypt.compare(password, this.password);
};

module.exports = mongoose.model('User', userSchema);
