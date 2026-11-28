const router = require('express').Router();
const Lead = require('../models/Lead');
const CallLog = require('../models/CallLog');
const LoanApplication = require('../models/LoanApplication');
const FollowUp = require('../models/FollowUp');
const User = require('../models/User');
const { auth, allow } = require('../middleware/auth');
const { getZonedDateRange } = require('../utils/dateRange');
router.use(auth, allow('Admin'));

function getRange(query, field = 'createdAt') {
  const bounds = getZonedDateRange(query.from, query.to);
  const range = {};
  if (bounds.start) range.$gte = bounds.start;
  if (bounds.end) range.$lt = bounds.end;
  return Object.keys(range).length ? { [field]: range } : {};
}

router.get('/performance', async (req, res, next) => {
  try {
    const dateFilter = getRange(req.query, 'callDate');
    const employees = await User.find({ role: 'Staff' }).select('fullName employeeId status dailyCallTarget');
    const callCounts = await CallLog.aggregate([
      { $match: dateFilter },
      { $group: { _id: '$employee', calls: { $sum: 1 }, duration: { $sum: '$duration' } } }
    ]);
    const callMap = new Map(callCounts.map(row => [String(row._id), row]));
    const range = getRange(req.query, 'createdAt');
    const leadCounts = await Lead.aggregate([
      { $match: range },
      { $group: { _id: '$assignedTo', assignedLeads: { $sum: 1 }, interestedLeads: { $sum: { $cond: [{ $eq: ['$status', 'Interested'] }, 1, 0] } } } }
    ]);
    const leadMap = new Map(leadCounts.map(row => [String(row._id), row]));
    res.json(employees.map(employee => {
      const calls = callMap.get(String(employee._id)) || { calls: 0, duration: 0 };
      const leads = leadMap.get(String(employee._id)) || { assignedLeads: 0, interestedLeads: 0 };
      return {
        employeeId: employee._id,
        fullName: employee.fullName,
        employeeCode: employee.employeeId,
        status: employee.status,
        calls: calls.calls,
        callDuration: calls.duration,
        target: employee.dailyCallTarget,
        targetPercent: employee.dailyCallTarget ? Math.min(100, Math.round(calls.calls / employee.dailyCallTarget * 100)) : 0,
        ...leads
      };
    }).sort((a, b) => b.calls - a.calls));
  } catch (error) { next(error); }
});

router.get('/calls', async (req, res, next) => {
  try {
    const filter = getRange(req.query, 'callDate');
    if (req.query.employee) filter.employee = req.query.employee;
    if (req.query.outcome) filter.outcome = req.query.outcome;
    const calls = await CallLog.find(filter).populate('employee lead', 'fullName employeeId customerName phone')
      .sort({ callDate: -1 }).limit(Math.min(5000, Math.max(1, Number(req.query.limit) || 1000)));
    res.json(calls);
  } catch (error) { next(error); }
});

router.get('/leads', async (req, res, next) => {
  try {
    const filter = getRange(req.query);
    if (req.query.employee) filter.assignedTo = req.query.employee;
    const results = await Lead.aggregate([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 }, requestedAmount: { $sum: '$requestedAmount' } } },
      { $sort: { count: -1 } }
    ]);
    res.json(results);
  } catch (error) { next(error); }
});

router.get('/conversion', async (req, res, next) => {
  try {
    const filter = getRange(req.query);
    const total = await Lead.countDocuments(filter);
    const [interested, submitted, approved, disbursed, rejected] = await Promise.all([
      Lead.countDocuments({ ...filter, status: 'Interested' }),
      Lead.countDocuments({ ...filter, status: { $in: ['Application Submitted', 'Approved', 'Disbursed'] } }),
      Lead.countDocuments({ ...filter, status: { $in: ['Approved', 'Disbursed'] } }),
      Lead.countDocuments({ ...filter, status: 'Disbursed' }),
      Lead.countDocuments({ ...filter, status: 'Rejected' })
    ]);
    res.json({ total, interested, submitted, approved, disbursed, rejected, conversionRate: total ? Number((disbursed / total * 100).toFixed(2)) : 0 });
  } catch (error) { next(error); }
});

router.get('/applications', async (req, res, next) => {
  try {
    const filter = getRange(req.query, 'applicationDate');
    const applications = await LoanApplication.aggregate([
      { $match: filter },
      { $group: {
        _id: '$status',
        count: { $sum: 1 },
        amount: { $sum: '$loanAmount' },
        approvals: { $sum: { $cond: [{ $ne: ['$approvalDate', null] }, 1, 0] } },
        disbursements: { $sum: { $cond: [{ $ne: ['$disbursementDate', null] }, 1, 0] } },
        disbursedAmount: { $sum: '$disbursedAmount' }
      } },
      { $sort: { count: -1 } }
    ]);
    res.json(applications);
  } catch (error) { next(error); }
});

router.get('/disbursements', async (req, res, next) => {
  try {
    const filter = { disbursementDate: { $ne: null } };
    const range = getRange(req.query, 'disbursementDate');
    if (range.disbursementDate) Object.assign(filter.disbursementDate, range.disbursementDate);
    const [summary, applications] = await Promise.all([
      LoanApplication.aggregate([{ $match: filter }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$disbursedAmount' } } }]),
      LoanApplication.find(filter).populate('lead employee bank', 'customerName fullName name').sort({ disbursementDate: -1 }).limit(2000)
    ]);
    res.json({ count: summary[0]?.count || 0, amount: summary[0]?.amount || 0, applications });
  } catch (error) { next(error); }
});

router.get('/followups', async (req, res, next) => {
  try {
    const filter = getRange(req.query);
    if (req.query.employee) filter.employee = req.query.employee;
    const records = await FollowUp.find(filter).populate('lead employee', 'customerName fullName employeeId').sort({ date: 1 }).limit(2000);
    const counts = await FollowUp.aggregate([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    res.json({ counts, records, overdue: records.filter(item => item.status === 'Pending' && item.date < new Date()).length });
  } catch (error) { next(error); }
});

module.exports = router;
