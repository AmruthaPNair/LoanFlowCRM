const router = require('express').Router();
const Lead = require('../models/Lead');
const CallLog = require('../models/CallLog');
const FollowUp = require('../models/FollowUp');
const LoanApplication = require('../models/LoanApplication');
const User = require('../models/User');
const { getDayRange } = require('../utils/dateRange');
const { auth } = require('../middleware/auth');

router.use(auth);

router.get('/admin', async (req, res, next) => {
  try {
    const { start, end } = getDayRange();
    const [totalLeads,todaysAssigned,callsToday,interested,followupsDue,inProgress,approved,disbursed,rejected,statuses,recentLeads,recentCalls,employees] = await Promise.all([
      Lead.countDocuments(),
      Lead.countDocuments({ assignedAt: { $gte: start, $lt: end } }),
      CallLog.countDocuments({ callDate: { $gte: start, $lt: end } }),
      Lead.countDocuments({ status: 'Interested' }),
      FollowUp.countDocuments({ status: 'Pending', date: { $lt: end } }),
      LoanApplication.countDocuments({ status: { $in: ['Draft','Documents Pending','Submitted','Under Review'] } }),
      LoanApplication.countDocuments({ approvalDate: { $ne: null } }),
      LoanApplication.countDocuments({ disbursementDate: { $ne: null } }),
      LoanApplication.countDocuments({ status: 'Rejected' }),
      Lead.aggregate([{ $group: { _id: '$status', value: { $sum: 1 } } }]),
      Lead.find().populate('assignedTo', 'fullName').sort({ createdAt: -1 }).limit(8),
      CallLog.find().populate('lead employee', 'customerName fullName').sort({ callDate: -1 }).limit(8),
      User.find({ role: 'Staff', status: 'Active' }).select('fullName dailyCallTarget')
    ]);
    const empPerformance = await Promise.all(employees.map(async employee => ({
      name: employee.fullName,
      employeeId: employee._id,
      calls: await CallLog.countDocuments({ employee: employee._id, callDate: { $gte: start, $lt: end } }),
      target: employee.dailyCallTarget
    })));
    res.json({
      stats: { totalLeads, todaysAssigned, callsToday, dailyTarget: employees.reduce((sum,e) => sum + e.dailyCallTarget,0), interested, followupsDue, inProgress, approved, disbursed, rejected },
      leadStatuses: statuses.map(x => ({ name: x._id, value: x.value })),
      employeePerformance: empPerformance.sort((a,b) => b.calls-a.calls),
      recentLeads,
      recentActivities: recentCalls,
      followupsDue
    });
  } catch (e) { next(e); }
});

router.get('/staff', async (req, res, next) => {
  try {
    const { start, end } = getDayRange();
    const [assigned, interested, followupsDue, inProgress, callsToday, recentCalls] = await Promise.all([
      Lead.countDocuments({ assignedTo: req.user._id }),
      Lead.countDocuments({ assignedTo: req.user._id, status: 'Interested' }),
      FollowUp.countDocuments({ employee: req.user._id, status: 'Pending', date: { $gte: start, $lt: end } }),
      LoanApplication.countDocuments({ employee: req.user._id, status: { $in: ['Draft','Documents Pending','Submitted','Under Review'] } }),
      CallLog.countDocuments({ employee: req.user._id, callDate: { $gte: start, $lt: end } }),
      CallLog.find({ employee: req.user._id }).populate('lead', 'customerName').sort({ callDate: -1 }).limit(8)
    ]);
    res.json({ stats: { assigned, interested, followupsDue, inProgress, callsToday, dailyTarget: req.user.dailyCallTarget }, recentCalls });
  } catch (e) { next(e); }
});

module.exports = router;
