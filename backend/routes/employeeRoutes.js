const router = require('express').Router();
const User = require('../models/User');
const Lead = require('../models/Lead');
const CallLog = require('../models/CallLog');
const FollowUp = require('../models/FollowUp');
const LoanApplication = require('../models/LoanApplication');
const AppSettings = require('../models/AppSettings');
const { auth, allow } = require('../middleware/auth');
router.use(auth, allow('Admin'));

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const startOfToday = () => { const date = new Date(); date.setHours(0, 0, 0, 0); return date; };

router.get('/', async (req, res, next) => {
  try {
    const filter = { role: 'Staff' };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.search) {
      const search = new RegExp(escapeRegex(req.query.search), 'i');
      filter.$or = [{ fullName: search }, { email: search }, { employeeId: search }];
    }
    const employees = await User.find(filter).select('-password').sort({ fullName: 1 });
    const data = await Promise.all(employees.map(async employee => {
      const [assignedLeads, callsToday] = await Promise.all([
        Lead.countDocuments({ assignedTo: employee._id }),
        CallLog.countDocuments({ employee: employee._id, callDate: { $gte: startOfToday() } })
      ]);
      return { ...employee.toObject(), assignedLeads, callsToday };
    }));
    res.json(data);
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const { fullName, email, password } = req.body;
    if (!fullName?.trim() || !email || !password) return res.status(400).json({ message: 'Name, email, and initial password are required' });
    if (password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return res.status(400).json({ message: 'Enter a valid email address' });
    if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ message: 'Email already exists' });
    const settings = await AppSettings.findOne({ key: 'global' });
    const employee = await User.create({
      ...req.body, fullName: fullName.trim(), email: normalizedEmail, role: 'Staff', status: 'Active',
      dailyCallTarget: req.body.dailyCallTarget || settings?.defaultDailyCallTarget || 100
    });
    res.status(201).json({ id: employee._id, fullName: employee.fullName, email: employee.email, employeeId: employee.employeeId, role: employee.role, status: employee.status });
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const employee = await User.findOne({ _id: req.params.id, role: 'Staff' }).select('-password');
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    const start = startOfToday();
    const [leadCount, interestedLeads, callsToday, totalCalls, pendingFollowUps, applications] = await Promise.all([
      Lead.countDocuments({ assignedTo: employee._id }),
      Lead.countDocuments({ assignedTo: employee._id, status: 'Interested' }),
      CallLog.countDocuments({ employee: employee._id, callDate: { $gte: start } }),
      CallLog.countDocuments({ employee: employee._id }),
      FollowUp.countDocuments({ employee: employee._id, status: 'Pending' }),
      LoanApplication.countDocuments({ employee: employee._id })
    ]);
    res.json({
      employee,
      assignedLeads: leadCount,
      interestedLeads,
      callsToday,
      totalCalls,
      dailyCallTarget: employee.dailyCallTarget,
      remainingCalls: Math.max(0, employee.dailyCallTarget - callsToday),
      pendingFollowUps,
      applications
    });
  } catch (error) { next(error); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const employee = await User.findOne({ _id: req.params.id, role: 'Staff' });
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    const editable = ['fullName', 'employeeId', 'email', 'phone', 'department', 'designation', 'status', 'dailyCallTarget', 'dateJoined'];
    const requested = Object.keys(req.body);
    if (requested.some(key => !editable.includes(key))) return res.status(400).json({ message: 'Only employee profile fields can be edited here; use password reset to change credentials' });
    if (req.body.email) {
      req.body.email = req.body.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email)) return res.status(400).json({ message: 'Enter a valid email address' });
      if (await User.exists({ _id: { $ne: employee._id }, email: req.body.email })) return res.status(409).json({ message: 'Email already exists' });
    }
    if (req.body.dailyCallTarget !== undefined && (!Number.isInteger(Number(req.body.dailyCallTarget)) || Number(req.body.dailyCallTarget) < 1 || Number(req.body.dailyCallTarget) > 1000)) {
      return res.status(400).json({ message: 'Daily call target must be an integer between 1 and 1000' });
    }
    Object.assign(employee, req.body);
    await employee.save();
    res.json(employee);
  } catch (error) { next(error); }
});

router.post('/:id/reset-password', async (req, res, next) => {
  try {
    const { password } = req.body;
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ message: 'Password must be at least 8 characters' });
    const employee = await User.findOne({ _id: req.params.id, role: 'Staff' });
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    employee.password = password;
    employee.passwordChangedAt = new Date();
    employee.tokenVersion += 1;
    await employee.save();
    res.json({ message: 'Employee password reset successfully' });
  } catch (error) { next(error); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const employee = await User.findOneAndUpdate({ _id: req.params.id, role: 'Staff' }, { status: 'Inactive' }, { new: true, runValidators: true }).select('-password');
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    res.json(employee);
  } catch (error) { next(error); }
});

module.exports = router;
