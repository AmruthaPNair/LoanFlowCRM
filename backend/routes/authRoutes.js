const router = require('express').Router();
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { auth, allow } = require('../middleware/auth');

const tokenFor = user => jwt.sign({ id: user._id, role: user.role, tokenVersion: user.tokenVersion }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
    if (!user || user.status !== 'Active' || !(await user.comparePassword(password)))
      return res.status(401).json({ message: 'Invalid email or password' });
    res.json({ token: tokenFor(user), user: { id: user._id, fullName: user.fullName, email: user.email, role: user.role } });
  } catch (error) { next(error); }
});

router.post('/register', auth, allow('Admin'), async (req, res, next) => {
  try {
    if (!req.body.fullName?.trim() || typeof req.body.password !== 'string' || req.body.password.length < 8) {
      return res.status(400).json({ message: 'Full name and a password of at least 8 characters are required' });
    }
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });
    const exists = await User.findOne({ email });
    if (exists) return res.status(409).json({ message: 'Email already exists' });
    const user = await User.create({ ...req.body, email, role: 'Staff' });
    res.status(201).json({ id: user._id, fullName: user.fullName, email: user.email, role: user.role });
  } catch (error) { next(error); }
});

router.get('/me', auth, (req, res) => res.json(req.user));

router.put('/me', auth, async (req, res, next) => {
  try {
    const allowed = ['fullName', 'phone'];
    if (Object.keys(req.body).some(key => !allowed.includes(key))) return res.status(400).json({ message: 'Only your name and phone number can be changed here' });
    const user = await User.findById(req.user._id);
    if (req.body.fullName !== undefined) {
      if (typeof req.body.fullName !== 'string' || !req.body.fullName.trim()) return res.status(400).json({ message: 'Full name cannot be empty' });
      user.fullName = req.body.fullName.trim();
    }
    if (req.body.phone !== undefined) user.phone = String(req.body.phone).trim();
    await user.save();
    res.json({ id: user._id, fullName: user.fullName, email: user.email, phone: user.phone, role: user.role });
  } catch (error) { next(error); }
});

router.post('/change-password', auth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (typeof newPassword !== 'string' || newPassword.length < 8) return res.status(400).json({ message: 'New password must be at least 8 characters' });
    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.comparePassword(currentPassword || ''))) return res.status(400).json({ message: 'Current password is incorrect' });
    user.password = newPassword;
    user.passwordChangedAt = new Date();
    user.tokenVersion += 1;
    await user.save();
    res.json({ message: 'Password changed. Sign in again with your new password.' });
  } catch (error) { next(error); }
});
module.exports = router;
