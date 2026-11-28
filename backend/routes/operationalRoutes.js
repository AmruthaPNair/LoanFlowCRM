const router = require('express').Router();
const mongoose = require('mongoose');
const crypto = require('crypto');
const CallLog = require('../models/CallLog');
const FollowUp = require('../models/FollowUp');
const Document = require('../models/Document');
const LoanApplication = require('../models/LoanApplication');
const Bank = require('../models/Bank');
const LoanScheme = require('../models/LoanScheme');
const Lead = require('../models/Lead');
const User = require('../models/User');
const AppSettings = require('../models/AppSettings');
const { auth, allow } = require('../middleware/auth');
const { getDayRange, getZonedDateTime, getZonedDateRange } = require('../utils/dateRange');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const fsp = require('fs/promises');

router.use(auth);

function dateRange(query, field) {
  const bounds = getZonedDateRange(query.from, query.to);
  const range = {};
  if (bounds.start) range.$gte = bounds.start;
  if (bounds.end) range.$lt = bounds.end;
  return Object.keys(range).length ? { [field]: range } : {};
}

function parseDate(value, label) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) throw Object.assign(new Error(`${label} is required and must be a valid date`), { status: 400 });
  return date;
}

function dateInApplicationTimezone(value) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function activeStaff(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return User.findOne({ _id: id, role: 'Staff', status: 'Active' });
}

const startOfToday = () => getDayRange().start;

router.get('/calls', async (req, res, next) => {
  try {
    const filter = req.user.role === 'Staff' ? { employee: req.user._id } : {};
    Object.assign(filter, dateRange(req.query, 'callDate'));
    if (req.query.employee && req.user.role === 'Admin') filter.employee = req.query.employee;
    if (req.query.outcome) filter.outcome = req.query.outcome;
    if (req.query.lead) filter.lead = req.query.lead;
    const calls = await CallLog.find(filter)
      .populate('lead employee', 'customerName fullName employeeId phone')
      .sort({ callDate: -1 })
      .limit(Math.min(2000, Math.max(1, Number(req.query.limit) || 500)));
    res.json(calls);
  } catch (error) { next(error); }
});

router.post('/calls', async (req, res, next) => {
  const idempotencyKey = req.get('Idempotency-Key') || req.body.idempotencyKey;
  try {
    const { lead: leadId, outcome } = req.body;
    if (!mongoose.isValidObjectId(leadId)) return res.status(400).json({ message: 'A valid lead is required' });
    if (!outcome) return res.status(400).json({ message: 'Call outcome is required' });
    const lead = await Lead.findById(leadId);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    if (req.user.role === 'Staff' && String(lead.assignedTo) !== String(req.user._id)) return res.status(403).json({ message: 'This lead is not assigned to you' });
    const employeeId = req.user.role === 'Admin' ? (req.body.employee || lead.assignedTo || req.user._id) : req.user._id;
    if (req.user.role === 'Admin' && String(employeeId) !== String(req.user._id) && !(await activeStaff(employeeId))) {
      return res.status(400).json({ message: 'Select an active staff employee for this call' });
    }
    if (req.user.role === 'Admin' && String(employeeId) !== String(req.user._id) && String(lead.assignedTo) !== String(employeeId)) {
      return res.status(400).json({ message: 'The selected employee must own this lead' });
    }
    const duration = Number(req.body.duration || 0);
    if (!Number.isFinite(duration) || duration < 0 || duration > 86400) return res.status(400).json({ message: 'Call duration must be between 0 and 86400 seconds' });
    const callDate = req.body.callDate ? parseDate(req.body.callDate, 'Call date') : new Date();
    if (callDate > new Date(Date.now() + 5 * 60 * 1000)) return res.status(400).json({ message: 'Call date cannot be in the future' });
    if (idempotencyKey) {
      if (String(idempotencyKey).length > 128) return res.status(400).json({ message: 'Idempotency key must be 128 characters or fewer' });
      const previous = await CallLog.findOne({ idempotencyKey });
      if (previous) {
        if (req.user.role === 'Staff' && String(previous.employee) !== String(req.user._id)) return res.status(409).json({ message: 'Idempotency key has already been used' });
        return res.status(200).json(previous);
      }
    }
    const call = await CallLog.create({
      lead: lead._id,
      employee: employeeId,
      callDate,
      duration,
      outcome,
      remarks: req.body.remarks,
      nextFollowUpDate: req.body.nextFollowUpDate ? parseDate(req.body.nextFollowUpDate, 'Next follow-up date') : undefined,
      followUpNotes: req.body.followUpNotes,
      idempotencyKey
    });
    const leadStatus = outcome === 'Interested' ? 'Interested'
      : outcome === 'Not Interested' ? 'Not Interested'
        : outcome === 'Follow-up Required' ? 'Follow-up' : null;
    if (leadStatus && lead.status !== leadStatus) {
      lead.status = leadStatus;
      await lead.save();
    }
    res.status(201).json(call);
  } catch (error) {
    if (error.code === 11000 && idempotencyKey) {
      const previous = await CallLog.findOne({ idempotencyKey });
      if (previous && (req.user.role === 'Admin' || String(previous.employee) === String(req.user._id))) return res.status(200).json(previous);
      if (previous) return res.status(409).json({ message: 'Idempotency key has already been used' });
    }
    next(error);
  }
});

router.get('/followups', async (req, res, next) => {
  try {
    const filter = req.user.role === 'Staff' ? { employee: req.user._id } : {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.employee && req.user.role === 'Admin') filter.employee = req.query.employee;
    const bucket = req.query.bucket;
    if (bucket) {
      const { start, end } = getDayRange();
      if (bucket === 'today') filter.date = { $gte: start, $lt: end };
      else if (bucket === 'overdue') filter.date = { $lt: start };
      else if (bucket === 'upcoming') filter.date = { $gte: end };
      else return res.status(400).json({ message: 'Bucket must be today, overdue, or upcoming' });
      if (!req.query.status) filter.status = 'Pending';
    } else {
      Object.assign(filter, dateRange(req.query, 'date'));
    }
    const followUps = await FollowUp.find(filter)
      .populate('lead employee', 'customerName fullName employeeId phone')
      .sort({ date: 1, time: 1 }).limit(2000);
    res.json(followUps);
  } catch (error) { next(error); }
});

router.post('/followups', async (req, res, next) => {
  try {
    const { lead: leadId, date, time, reason } = req.body;
    if (!mongoose.isValidObjectId(leadId)) return res.status(400).json({ message: 'A valid lead is required' });
    const lead = await Lead.findById(leadId);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    if (!lead.assignedTo) return res.status(400).json({ message: 'Assign this lead to an employee before scheduling a follow-up' });
    if (req.user.role === 'Staff' && String(lead.assignedTo) !== String(req.user._id)) return res.status(403).json({ message: 'This lead is not assigned to you' });
    const employeeId = req.user.role === 'Staff' ? req.user._id : (req.body.employee || lead.assignedTo);
    if (String(employeeId) !== String(lead.assignedTo)) return res.status(400).json({ message: 'Follow-up employee must own the lead' });
    if (!(await activeStaff(employeeId))) return res.status(400).json({ message: 'Follow-up employee must be active' });
    const followUpDate = getZonedDateTime(String(date || '').slice(0, 10), time || '');
    if (getDayRange(followUpDate).start < startOfToday()) return res.status(400).json({ message: 'Follow-up date cannot be in the past' });
    if (!reason?.trim()) return res.status(400).json({ message: 'Follow-up reason is required' });
    const followUp = await FollowUp.create({
      lead: lead._id, employee: employeeId, date: followUpDate, time, reason: reason.trim(),
      notes: req.body.notes, status: 'Pending'
    });
    lead.status = 'Follow-up';
    await lead.save();
    res.status(201).json(followUp);
  } catch (error) { next(error); }
});

router.put('/followups/:id', async (req, res, next) => {
  try {
    const existing = await FollowUp.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Follow-up not found' });
    if (req.user.role === 'Staff' && String(existing.employee) !== String(req.user._id)) return res.status(403).json({ message: 'Forbidden' });
    const editable = req.user.role === 'Admin'
      ? ['date', 'time', 'reason', 'notes', 'status']
      : ['date', 'time', 'reason', 'notes', 'status'];
    if (Object.keys(req.body).some(key => !editable.includes(key))) return res.status(400).json({ message: 'Lead and employee cannot be changed through follow-up editing' });
    if (req.body.date !== undefined || req.body.time !== undefined) {
      const dateValue = req.body.date === undefined ? dateInApplicationTimezone(existing.date) : String(req.body.date).slice(0, 10);
      const timeValue = req.body.time === undefined ? existing.time : req.body.time;
      const updatedDate = getZonedDateTime(dateValue, timeValue);
      if ((req.body.status || existing.status) === 'Pending' && getDayRange(updatedDate).start < startOfToday()) {
        return res.status(400).json({ message: 'Follow-up date cannot be in the past' });
      }
      existing.date = updatedDate;
      existing.time = timeValue;
    }
    if (req.body.reason !== undefined) {
      if (!String(req.body.reason).trim()) return res.status(400).json({ message: 'Follow-up reason is required' });
      existing.reason = String(req.body.reason).trim();
    }
    if (req.body.notes !== undefined) existing.notes = req.body.notes;
    if (req.body.status !== undefined) existing.status = req.body.status;
    await existing.save();
    res.json(existing);
  } catch (error) { next(error); }
});

const uploadDir = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    if (!allowed.includes(file.mimetype)) return callback(Object.assign(new Error('Only PDF, JPG and PNG files are allowed'), { status: 400 }));
    callback(null, true);
  }
});

async function validateDocumentSignature(file) {
  const handle = await fsp.open(file.path, 'r');
  try {
    const header = Buffer.alloc(8);
    const { bytesRead } = await handle.read(header, 0, 8, 0);
    const bytes = header.subarray(0, bytesRead);
    if (file.mimetype === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
    if (file.mimetype === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (file.mimetype === 'image/png') return bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    return false;
  } finally { await handle.close(); }
}

router.get('/documents', async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === 'Staff') {
      const leads = await Lead.find({ assignedTo: req.user._id }).select('_id');
      filter.lead = { $in: leads.map(lead => lead._id) };
    } else if (req.query.status) filter.status = req.query.status;
    res.json(await Document.find(filter).populate('lead uploadedBy verifiedBy', 'customerName fullName').sort({ createdAt: -1 }));
  } catch (error) { next(error); }
});

router.post('/documents/upload', upload.single('file'), async (req, res, next) => {
  let uploadedPath;
  try {
    if (!req.file) return res.status(400).json({ message: 'File is required' });
    uploadedPath = req.file.path;
    const settings = await AppSettings.findOne({ key: 'global' });
    const maxSize = (settings?.maximumDocumentSizeMb || 5) * 1024 * 1024;
    if (req.file.size > maxSize) {
      await fsp.unlink(uploadedPath);
      return res.status(413).json({ message: `File exceeds the ${Math.floor(maxSize / 1024 / 1024)} MB upload limit` });
    }
    if (!(await validateDocumentSignature(req.file))) {
      await fsp.unlink(uploadedPath);
      return res.status(400).json({ message: 'File content does not match an allowed PDF, JPG or PNG type' });
    }
    if (!mongoose.isValidObjectId(req.body.lead)) {
      await fsp.unlink(uploadedPath);
      return res.status(400).json({ message: 'A valid lead is required' });
    }
    const lead = await Lead.findById(req.body.lead);
    if (!lead) {
      await fsp.unlink(uploadedPath);
      return res.status(404).json({ message: 'Lead not found' });
    }
    if (req.user.role === 'Staff' && String(lead.assignedTo) !== String(req.user._id)) {
      await fsp.unlink(uploadedPath);
      return res.status(403).json({ message: 'Lead is not assigned to you' });
    }
    const doc = await Document.create({
      lead: lead._id, uploadedBy: req.user._id,
      documentType: req.body.documentType || 'Other',
      fileName: path.basename(req.file.originalname).slice(0, 255),
      filePath: path.basename(req.file.filename),
      mimeType: req.file.mimetype,
      size: req.file.size
    });
    res.status(201).json(doc);
  } catch (error) {
    if (uploadedPath && fs.existsSync(uploadedPath)) await fsp.unlink(uploadedPath).catch(() => {});
    next(error);
  }
});

router.get('/documents/:id/file', async (req, res, next) => {
  try {
    const doc = await Document.findById(req.params.id).populate('lead');
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    if (req.user.role === 'Staff' && String(doc.lead?.assignedTo) !== String(req.user._id)) return res.status(403).json({ message: 'Forbidden' });
    const filename = path.basename(doc.filePath);
    const filePath = path.resolve(uploadDir, filename);
    if (!filePath.startsWith(`${path.resolve(uploadDir)}${path.sep}`)) return res.status(400).json({ message: 'Invalid document path' });
    res.download(filePath, path.basename(doc.fileName));
  } catch (error) { next(error); }
});

router.put('/documents/:id/verify', allow('Admin'), async (req, res, next) => {
  try {
    if (!['Verified', 'Rejected'].includes(req.body.status)) return res.status(400).json({ message: 'Document status must be Verified or Rejected' });
    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    doc.status = req.body.status;
    doc.verificationRemarks = req.body.verificationRemarks;
    doc.verifiedBy = req.user._id;
    await doc.save();
    res.json(doc);
  } catch (error) { next(error); }
});

router.get('/applications/:id', async (req, res, next) => {
  try {
    const filter = { _id: req.params.id };
    if (req.user.role === 'Staff') filter.employee = req.user._id;
    const application = await LoanApplication.findOne(filter).populate('lead employee bank scheme');
    if (!application) return res.status(404).json({ message: 'Application not found' });
    res.json(application);
  } catch (error) { next(error); }
});

router.get('/applications', async (req, res, next) => {
  try {
    const filter = req.user.role === 'Staff' ? { employee: req.user._id } : {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.employee && req.user.role === 'Admin') filter.employee = req.query.employee;
    if (req.query.bank) filter.bank = req.query.bank;
    Object.assign(filter, dateRange(req.query, 'applicationDate'));
    const apps = await LoanApplication.find(filter).populate('lead employee bank scheme').sort({ updatedAt: -1 }).limit(2000);
    res.json(apps);
  } catch (error) { next(error); }
});

router.post('/applications', async (req, res, next) => {
  try {
    const lead = await Lead.findById(req.body.lead);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    if (req.user.role === 'Staff' && String(lead.assignedTo) !== String(req.user._id)) return res.status(403).json({ message: 'This lead is not assigned to you' });
    const employeeId = req.user.role === 'Staff' ? req.user._id : (req.body.employee || lead.assignedTo);
    const employee = await activeStaff(employeeId);
    if (!employee || String(lead.assignedTo) !== String(employee._id)) return res.status(400).json({ message: 'Application employee must be the active owner of the lead' });
    const bank = await Bank.findOne({ _id: req.body.bank, status: 'Active' });
    const scheme = await LoanScheme.findOne({ _id: req.body.scheme, status: 'Active' });
    if (!bank || !scheme) return res.status(400).json({ message: 'Select an active bank and loan scheme' });
    if (String(scheme.bank) !== String(bank._id)) return res.status(400).json({ message: 'Selected scheme does not belong to the selected bank' });
    const loanAmount = Number(req.body.loanAmount);
    if (!Number.isFinite(loanAmount) || loanAmount <= 0) return res.status(400).json({ message: 'Loan amount must be greater than zero' });
    const initialStatus = req.body.status || 'Draft';
    if (!['Draft', 'Documents Pending', 'Submitted'].includes(initialStatus)) return res.status(400).json({ message: 'New applications must start as Draft, Documents Pending, or Submitted' });
    const application = await LoanApplication.create({
      lead: lead._id, employee: employee._id, bank: bank._id, scheme: scheme._id,
      loanType: req.body.loanType || scheme.loanType, loanAmount,
      applicationDate: req.body.applicationDate ? parseDate(req.body.applicationDate, 'Application date') : new Date(),
      status: initialStatus, remarks: req.body.remarks,
      applicationId: `LF-${new Date().getFullYear()}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
      timeline: [{ status: initialStatus, note: 'Application created', date: new Date() }]
    });
    lead.status = initialStatus === 'Submitted' ? 'Application Submitted' : 'Documents Pending';
    await lead.save();
    res.status(201).json(application);
  } catch (error) { next(error); }
});

const applicationTransitions = {
  Draft: ['Documents Pending', 'Submitted', 'Closed'],
  'Documents Pending': ['Submitted', 'Closed'],
  Submitted: ['Under Review', 'Approved', 'Rejected', 'Closed'],
  'Under Review': ['Approved', 'Rejected', 'Closed'],
  Approved: ['Disbursed', 'Closed'],
  Rejected: ['Closed'],
  Disbursed: ['Closed'],
  Closed: []
};

router.put('/applications/:id', async (req, res, next) => {
  try {
    const application = await LoanApplication.findById(req.params.id);
    if (!application) return res.status(404).json({ message: 'Application not found' });
    if (req.user.role === 'Staff' && String(application.employee) !== String(req.user._id)) return res.status(403).json({ message: 'Forbidden' });
    const adminFields = ['bank', 'scheme', 'loanType', 'loanAmount', 'remarks', 'status', 'disbursedAmount', 'disbursementDate', 'closureReason'];
    const staffFields = ['remarks', 'status'];
    const allowedFields = req.user.role === 'Admin' ? adminFields : staffFields;
    if (Object.keys(req.body).some(key => !allowedFields.includes(key))) return res.status(400).json({ message: 'One or more application fields cannot be changed by this role' });
    const nextStatus = req.body.status || application.status;
    if (nextStatus !== application.status) {
      if (!(applicationTransitions[application.status] || []).includes(nextStatus)) {
        return res.status(409).json({ message: `Cannot move an application from ${application.status} to ${nextStatus}` });
      }
      if (req.user.role === 'Staff' && !['Documents Pending', 'Submitted'].includes(nextStatus)) {
        return res.status(403).json({ message: 'Staff can only submit applications or mark their documents pending' });
      }
      if (nextStatus === 'Disbursed') {
        const amount = Number(req.body.disbursedAmount ?? application.disbursedAmount);
        const date = req.body.disbursementDate ? parseDate(req.body.disbursementDate, 'Disbursement date') : application.disbursementDate;
        if (!Number.isFinite(amount) || amount <= 0 || !date) return res.status(400).json({ message: 'A positive disbursed amount and disbursement date are required' });
        application.disbursedAmount = amount;
        application.disbursementDate = date;
      }
      if (nextStatus === 'Closed') {
        const reason = String(req.body.closureReason || req.body.remarks || '').trim();
        if (!reason) return res.status(400).json({ message: 'A closure reason is required' });
        application.closureReason = reason;
        application.closureDate = new Date();
      }
      if (nextStatus === 'Approved') application.approvalDate = new Date();
      application.status = nextStatus;
      application.timeline.push({ status: nextStatus, note: req.body.remarks || req.body.closureReason || `Status changed to ${nextStatus}`, date: new Date() });
    }
    for (const key of ['bank', 'scheme', 'loanType', 'loanAmount', 'remarks']) {
      if (req.body[key] !== undefined) application[key] = req.body[key];
    }
    if (application.status === 'Disbursed' && req.user.role === 'Admin') {
      if (req.body.disbursedAmount !== undefined) {
        const amount = Number(req.body.disbursedAmount);
        if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: 'Disbursed amount must be greater than zero' });
        application.disbursedAmount = amount;
      }
      if (req.body.disbursementDate !== undefined) application.disbursementDate = parseDate(req.body.disbursementDate, 'Disbursement date');
    }
    await application.save();
    if (application.status === 'Approved' || application.status === 'Disbursed') {
      await Lead.findByIdAndUpdate(application.lead, { status: application.status });
    } else if (application.status === 'Rejected') {
      await Lead.findByIdAndUpdate(application.lead, { status: 'Rejected' });
    }
    res.json(application);
  } catch (error) { next(error); }
});

router.get('/banks', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    res.json(await Bank.find(filter).sort({ name: 1 }));
  } catch (error) { next(error); }
});
router.post('/banks', allow('Admin'), async (req, res, next) => {
  try {
    if (!req.body.name?.trim()) return res.status(400).json({ message: 'Bank name is required' });
    res.status(201).json(await Bank.create({ ...req.body, name: req.body.name.trim() }));
  } catch (error) { next(error); }
});
router.put('/banks/:id', allow('Admin'), async (req, res, next) => {
  try {
    const allowed = ['name', 'contactName', 'email', 'phone', 'status'];
    if (Object.keys(req.body).some(key => !allowed.includes(key))) return res.status(400).json({ message: 'Unsupported bank field' });
    if (req.body.name !== undefined && !String(req.body.name).trim()) return res.status(400).json({ message: 'Bank name is required' });
    const bank = await Bank.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!bank) return res.status(404).json({ message: 'Bank not found' });
    res.json(bank);
  } catch (error) { next(error); }
});
router.delete('/banks/:id', allow('Admin'), async (req, res, next) => {
  try {
    const bank = await Bank.findByIdAndUpdate(req.params.id, { status: 'Inactive' }, { new: true, runValidators: true });
    if (!bank) return res.status(404).json({ message: 'Bank not found' });
    await LoanScheme.updateMany({ bank: bank._id }, { status: 'Inactive' });
    res.json(bank);
  } catch (error) { next(error); }
});

router.get('/schemes', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.bank) filter.bank = req.query.bank;
    if (req.query.loanType) filter.loanType = req.query.loanType;
    res.json(await LoanScheme.find(filter).populate('bank').sort({ name: 1 }));
  } catch (error) { next(error); }
});
router.post('/schemes', allow('Admin'), async (req, res, next) => {
  try {
    const bank = await Bank.findOne({ _id: req.body.bank, status: 'Active' });
    if (!bank) return res.status(400).json({ message: 'Select an active bank' });
    if (!req.body.name?.trim() || !req.body.loanType) return res.status(400).json({ message: 'Scheme name and loan type are required' });
    if (!Number.isFinite(Number(req.body.interestRate)) || Number(req.body.interestRate) <= 0) return res.status(400).json({ message: 'Interest rate must be greater than zero' });
    if (req.body.minimumAmount !== undefined && req.body.maximumAmount !== undefined && Number(req.body.minimumAmount) > Number(req.body.maximumAmount)) {
      return res.status(400).json({ message: 'Minimum amount cannot exceed maximum amount' });
    }
    res.status(201).json(await LoanScheme.create({ ...req.body, name: req.body.name.trim() }));
  } catch (error) { next(error); }
});
router.put('/schemes/:id', allow('Admin'), async (req, res, next) => {
  try {
    const allowed = ['name', 'bank', 'loanType', 'interestRate', 'minimumAmount', 'maximumAmount', 'tenure', 'eligibility', 'status'];
    if (Object.keys(req.body).some(key => !allowed.includes(key))) return res.status(400).json({ message: 'Unsupported scheme field' });
    if (req.body.bank && !(await Bank.exists({ _id: req.body.bank, status: 'Active' }))) return res.status(400).json({ message: 'Select an active bank' });
    if (req.body.name !== undefined && !String(req.body.name).trim()) return res.status(400).json({ message: 'Scheme name is required' });
    if (req.body.minimumAmount !== undefined && req.body.maximumAmount !== undefined && Number(req.body.minimumAmount) > Number(req.body.maximumAmount)) {
      return res.status(400).json({ message: 'Minimum amount cannot exceed maximum amount' });
    }
    const scheme = await LoanScheme.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true }).populate('bank');
    if (!scheme) return res.status(404).json({ message: 'Scheme not found' });
    res.json(scheme);
  } catch (error) { next(error); }
});
router.delete('/schemes/:id', allow('Admin'), async (req, res, next) => {
  try {
    const scheme = await LoanScheme.findByIdAndUpdate(req.params.id, { status: 'Inactive' }, { new: true, runValidators: true });
    if (!scheme) return res.status(404).json({ message: 'Scheme not found' });
    res.json(scheme);
  } catch (error) { next(error); }
});

module.exports = router;
