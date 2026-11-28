const router = require('express').Router();
const Lead = require('../models/Lead');
const User = require('../models/User');
const CallLog = require('../models/CallLog');
const Notification = require('../models/Notification');
const AssignmentLog = require('../models/AssignmentLog');
const { auth, allow } = require('../middleware/auth');
const parseCsv = require('../utils/parseCsv');
const multer = require('multer');
const uploadCsv = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.use(auth);

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const csvEscape = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
const normalizePhone = value => String(value || '').replace(/\D/g, '');

async function findActiveStaff(employeeId) {
  if (!employeeId) return null;
  return User.findOne({ _id: employeeId, role: 'Staff', status: 'Active' });
}

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const filter = {};
    if (req.user.role === 'Staff') filter.assignedTo = req.user._id;
    else if (req.query.employee) filter.assignedTo = req.query.employee;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.loanType) filter.loanType = req.query.loanType;
    if (req.query.priority) filter.priority = req.query.priority;
    if (req.query.from || req.query.to) {
      filter.createdAt = {};
      if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
      if (req.query.to) filter.createdAt.$lte = new Date(req.query.to);
    }
    if (req.query.search) {
      const search = new RegExp(escapeRegex(req.query.search), 'i');
      filter.$or = [{ customerName: search }, { phone: search }, { email: search }];
    }
    const [items, total] = await Promise.all([
      Lead.find(filter).populate('assignedTo', 'fullName email').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Lead.countDocuments(filter)
    ]);
    res.json({ items, total, page, pages: Math.ceil(total / limit) });
  } catch (error) { next(error); }
});

router.get('/export.csv', allow('Admin'), async (req, res, next) => {
  try {
    const filter = {};
    ['status', 'loanType', 'priority'].forEach(key => { if (req.query[key]) filter[key] = req.query[key]; });
    const leads = await Lead.find(filter).populate('assignedTo', 'fullName').sort({ createdAt: -1 });
    const headers = ['Customer Name','Phone','Alternate Phone','Email','City','State','Address','Employment Type','Monthly Income','Loan Type','Requested Amount','Lead Source','Assigned Employee','Status','Priority','Remarks','Created At'];
    const lines = leads.map(lead => [
      lead.customerName, lead.phone, lead.alternatePhone, lead.email, lead.city, lead.state, lead.address,
      lead.employmentType, lead.monthlyIncome, lead.loanType, lead.requestedAmount, lead.leadSource,
      lead.assignedTo?.fullName, lead.status, lead.priority, lead.remarks, lead.createdAt?.toISOString()
    ].map(csvEscape).join(','));
    res.type('text/csv').attachment('loanflow-leads.csv').send([headers.map(csvEscape).join(','), ...lines].join('\r\n'));
  } catch (error) { next(error); }
});

router.get('/assignments/workload', allow('Admin'), async (req, res, next) => {
  try {
    const employees = await User.find({ role: 'Staff', status: 'Active' }).select('fullName employeeId email dailyCallTarget');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const workloads = await Promise.all(employees.map(async employee => {
      const [assignedLeads, callsToday] = await Promise.all([
        Lead.countDocuments({ assignedTo: employee._id }),
        CallLog.countDocuments({ employee: employee._id, callDate: { $gte: today } })
      ]);
      return { employee, assignedLeads, callsToday, dailyCallTarget: employee.dailyCallTarget };
    }));
    res.json(workloads);
  } catch (error) { next(error); }
});

router.get('/assignments/history', allow('Admin'), async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.employee) filter.employee = req.query.employee;
    const history = await AssignmentLog.find(filter)
      .populate('lead', 'customerName phone')
      .populate('employee previousEmployee assignedBy', 'fullName employeeId')
      .sort({ assignedAt: -1 }).limit(500);
    res.json(history);
  } catch (error) { next(error); }
});

async function assignLeads(leadIds, employeeId, assignedBy, res) {
  if (!Array.isArray(leadIds) || leadIds.length === 0 || !employeeId) {
    res.status(400).json({ message: 'At least one lead and an employee are required' });
    return;
  }
  const employee = await findActiveStaff(employeeId);
  if (!employee) {
    res.status(400).json({ message: 'Select an active staff employee' });
    return;
  }
  const leads = await Lead.find({ _id: { $in: leadIds } });
  if (leads.length !== new Set(leadIds.map(String)).size) {
    res.status(404).json({ message: 'One or more selected leads were not found' });
    return;
  }
  const assignedAt = new Date();
  await Promise.all(leads.map(async lead => {
    const previousEmployee = lead.assignedTo || null;
    lead.assignedTo = employee._id;
    lead.assignedAt = assignedAt;
    lead.status = 'Assigned';
    await lead.save();
    await AssignmentLog.create({ lead: lead._id, employee: employee._id, previousEmployee, assignedBy, assignedAt });
  }));
  await Notification.create({
    recipient: employee._id,
    title: 'Leads assigned',
    message: `${leads.length} lead(s) assigned to you`,
    type: 'assignment'
  });
  res.json({ modifiedCount: leads.length, employee: { id: employee._id, fullName: employee.fullName } });
}

router.post('/assign', allow('Admin'), async (req, res, next) => {
  try {
    const leadIds = req.body.leadIds || (req.body.leadId ? [req.body.leadId] : []);
    await assignLeads(leadIds, req.body.employeeId || req.body.assignedTo, req.user._id, res);
  } catch (error) { next(error); }
});

router.post('/assign/:id', allow('Admin'), async (req, res, next) => {
  try {
    await assignLeads([req.params.id], req.body.employeeId || req.body.assignedTo, req.user._id, res);
  } catch (error) { next(error); }
});

router.put('/:id/assign', allow('Admin'), async (req, res, next) => {
  try {
    await assignLeads([req.params.id], req.body.employeeId || req.body.assignedTo, req.user._id, res);
  } catch (error) { next(error); }
});

router.post('/bulk-upload', allow('Admin'), uploadCsv.single('file'), async (req, res, next) => {
  try {
    const csv = req.file ? req.file.buffer.toString('utf8') : req.body.csv;
    if (!csv || typeof csv !== 'string') return res.status(400).json({ message: 'Upload a CSV file or provide CSV text' });
    const rows = parseCsv(csv);
    if (!rows.length) return res.status(400).json({ message: 'CSV must include a header row and at least one lead' });
    const phoneKeys = ['phone', 'phonenumber', 'customerphone'];
    const nameKeys = ['customername', 'name', 'customer'];
    const amountKeys = ['requestedamount', 'loanamount', 'amount'];
    const typeKeys = ['loantype', 'loan'];
    const pick = (row, keys) => keys.map(key => row[key]).find(value => value !== undefined);
    const candidates = [];
    const rejected = [];
    const seen = new Set();
    rows.forEach((row, index) => {
      const phone = normalizePhone(pick(row, phoneKeys));
      const customerName = pick(row, nameKeys);
      const requestedAmount = Number(pick(row, amountKeys));
      if (!customerName || phone.length < 10 || !Number.isFinite(requestedAmount) || requestedAmount <= 0) {
        rejected.push({ row: index + 2, reason: 'Customer name, valid 10-digit phone and positive requested amount are required' });
        return;
      }
      if (seen.has(phone)) {
        rejected.push({ row: index + 2, phone, reason: 'Duplicate phone number in this CSV' });
        return;
      }
      seen.add(phone);
      const allowedTypes = ['Personal Loan', 'Home Loan', 'Business Loan', 'Vehicle Loan', 'Education Loan', 'Other'];
      const requestedType = pick(row, typeKeys);
      const loanType = allowedTypes.find(value => value.toLowerCase() === String(requestedType || '').toLowerCase()) || 'Other';
      candidates.push({
        customerName: customerName.trim(), phone,
        alternatePhone: row.alternatephone || row.alternatephonenumber,
        email: String(row.email || '').trim() || undefined,
        city: row.city,
        state: row.state,
        address: row.address,
        employmentType: row.employmenttype,
        monthlyIncome: Number(row.monthlyincome) || undefined,
        loanType,
        requestedAmount,
        leadSource: row.leadsource || 'CSV Import',
        priority: ['Low', 'Medium', 'High'].includes(row.priority) ? row.priority : 'Medium',
        remarks: row.remarks
      });
    });
    if (!candidates.length) return res.status(400).json({ message: 'No valid rows to import', created: 0, rejected });
    const existing = new Set((await Lead.find({ phone: { $in: candidates.map(row => row.phone) } }).select('phone')).map(lead => lead.phone));
    const unique = candidates.filter(row => {
      if (!existing.has(row.phone)) return true;
      rejected.push({ phone: row.phone, reason: 'A lead already exists with this phone number' });
      return false;
    });
    const created = unique.length ? await Lead.insertMany(unique, { ordered: false }) : [];
    res.status(201).json({ created: created.length, rejected });
  } catch (error) { next(error); }
});

router.post('/', allow('Admin'), async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    if (!req.body.customerName?.trim()) return res.status(400).json({ message: 'Customer name is required' });
    if (phone.length < 10 || phone.length > 15) return res.status(400).json({ message: 'A valid phone number is required' });
    if (!Number.isFinite(Number(req.body.requestedAmount)) || Number(req.body.requestedAmount) <= 0) return res.status(400).json({ message: 'Requested amount must be greater than zero' });
    const existing = await Lead.findOne({ phone });
    if (existing) return res.status(409).json({ message: 'A lead already exists with this phone number', leadId: existing._id });
    const email = String(req.body.email || '').trim();
    const lead = await Lead.create({ ...req.body, email, phone, assignedTo: null, assignedAt: null });
    res.status(201).json(lead);
  } catch (error) { next(error); }
});

router.get('/:id/history', allow('Admin'), async (req, res, next) => {
  try {
    const history = await AssignmentLog.find({ lead: req.params.id })
      .populate('employee previousEmployee assignedBy', 'fullName employeeId')
      .sort({ assignedAt: -1 });
    res.json(history);
  } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const lead = await Lead.findById(req.params.id).populate('assignedTo', 'fullName email phone');
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    if (req.user.role === 'Staff' && String(lead.assignedTo?._id) !== String(req.user._id)) return res.status(403).json({ message: 'This lead is not assigned to you' });
    res.json(lead);
  } catch (error) { next(error); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    if (req.user.role === 'Staff') {
      if (String(lead.assignedTo) !== String(req.user._id)) return res.status(403).json({ message: 'This lead is not assigned to you' });
      const allowedFields = ['status', 'remarks'];
      if (Object.keys(req.body).some(key => !allowedFields.includes(key))) return res.status(403).json({ message: 'Staff can only update lead status and remarks' });
      const staffStatuses = ['Assigned', 'Contacted', 'Interested', 'Not Interested', 'Follow-up', 'Documents Pending', 'Application Submitted'];
      if (req.body.status && !staffStatuses.includes(req.body.status)) return res.status(403).json({ message: 'Staff cannot set an approval, rejection, or disbursement status' });
    } else {
      if (Object.prototype.hasOwnProperty.call(req.body, 'assignedTo') && String(req.body.assignedTo || '') !== String(lead.assignedTo || '')) {
        return res.status(400).json({ message: 'Use the assignment endpoint to change lead ownership' });
      }
      const allowedFields = ['customerName','phone','alternatePhone','email','city','state','address','employmentType','monthlyIncome','loanType','requestedAmount','leadSource','status','priority','remarks'];
      if (Object.keys(req.body).some(key => !allowedFields.includes(key))) return res.status(400).json({ message: 'Unsupported lead field' });
    }
    if (req.body.phone && normalizePhone(req.body.phone) !== lead.phone) {
      const phone = normalizePhone(req.body.phone);
      if (await Lead.exists({ _id: { $ne: lead._id }, phone })) return res.status(409).json({ message: 'A lead already exists with this phone number' });
      req.body.phone = phone;
    }
    if (req.body.email !== undefined) req.body.email = String(req.body.email || '').trim();
    Object.assign(lead, req.body);
    await lead.save();
    res.json(lead);
  } catch (error) { next(error); }
});

router.delete('/:id', allow('Admin'), async (req, res, next) => {
  try {
    const lead = await Lead.findByIdAndDelete(req.params.id);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    res.status(204).send();
  } catch (error) { next(error); }
});

module.exports = router;
