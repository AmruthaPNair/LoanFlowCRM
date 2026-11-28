const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const fs = require('node:fs/promises');
const path = require('node:path');

process.env.JWT_SECRET = 'loanflow-integration-test-secret-0123456789';
process.env.APP_TIMEZONE = 'Asia/Kolkata';

const { app } = require('../server');
const User = require('../models/User');
const Lead = require('../models/Lead');
const CallLog = require('../models/CallLog');
const FollowUp = require('../models/FollowUp');
const Document = require('../models/Document');
const LoanApplication = require('../models/LoanApplication');
const Bank = require('../models/Bank');
const LoanScheme = require('../models/LoanScheme');
const AssignmentLog = require('../models/AssignmentLog');
const AppSettings = require('../models/AppSettings');

let mongo;
let admin;
let staff;
let otherStaff;
let lead;
let otherLead;
let unassignedLead;
let bank;
let scheme;
let adminToken;
let staffToken;
let otherStaffToken;
let uploadedDocumentId;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await mongoose.connection.dropDatabase();
  [admin, staff, otherStaff] = await User.create([
    { fullName: 'Test Admin', email: 'admin@test.local', password: 'AdminPassword123', role: 'Admin', employeeId: 'TEST-ADMIN', dailyCallTarget: 100 },
    { fullName: 'Test Staff', email: 'staff@test.local', password: 'StaffPassword123', role: 'Staff', employeeId: 'TEST-STAFF', dailyCallTarget: 4 },
    { fullName: 'Other Staff', email: 'other@test.local', password: 'OtherPassword123', role: 'Staff', employeeId: 'OTHER-STAFF', dailyCallTarget: 5 }
  ]);
  [lead, otherLead, unassignedLead] = await Lead.create([
    { customerName: 'Assigned Customer', phone: '9000000001', loanType: 'Personal Loan', requestedAmount: 500000, assignedTo: staff._id, assignedAt: new Date(), status: 'Assigned' },
    { customerName: 'Private Customer', phone: '9000000002', loanType: 'Home Loan', requestedAmount: 1000000, assignedTo: otherStaff._id, assignedAt: new Date(), status: 'Assigned' },
    { customerName: 'Unassigned Customer', phone: '9000000003', loanType: 'Vehicle Loan', requestedAmount: 250000, status: 'New' }
  ]);
  bank = await Bank.create({ name: 'Test Bank', status: 'Active' });
  scheme = await LoanScheme.create({ name: 'Test Personal', bank: bank._id, loanType: 'Personal Loan', interestRate: 10.5, minimumAmount: 50000, maximumAmount: 1000000, status: 'Active' });
  const [adminLogin, staffLogin, otherLogin] = await Promise.all([
    request(app).post('/api/auth/login').send({ email: admin.email, password: 'AdminPassword123' }),
    request(app).post('/api/auth/login').send({ email: staff.email, password: 'StaffPassword123' }),
    request(app).post('/api/auth/login').send({ email: otherStaff.email, password: 'OtherPassword123' })
  ]);
  adminToken = adminLogin.body.token;
  staffToken = staffLogin.body.token;
  otherStaffToken = otherLogin.body.token;
});

after(async () => {
  if (mongoose.connection.readyState === 1) {
    const documents = await Document.find({ uploadedBy: staff?._id }).select('filePath');
    for (const document of documents) {
      const file = path.join(__dirname, '..', 'uploads', path.basename(document.filePath));
      await fs.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  }
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

test('authenticated CRM workflows persist and enforce role boundaries', async () => {
  const adminAuth = { Authorization: `Bearer ${adminToken}` };
  const staffAuth = { Authorization: `Bearer ${staffToken}` };
  const otherAuth = { Authorization: `Bearer ${otherStaffToken}` };

  assert.equal((await request(app).get('/api/health')).status, 200);
  assert.equal((await request(app).get('/api/leads').set(staffAuth)).body.total, 1);
  assert.equal((await request(app).get(`/api/leads/${otherLead._id}`).set(staffAuth)).status, 403);
  assert.equal((await request(app).get('/api/employees').set(staffAuth)).status, 403);
  assert.equal((await request(app).get('/api/reports/leads').set(staffAuth)).status, 403);

  const createdLead = await request(app).post('/api/leads').set(adminAuth).send({
    customerName: 'New Customer', phone: '+1 (415) 555-0199', loanType: 'Personal Loan', requestedAmount: 300000
  });
  assert.equal(createdLead.status, 201);
  assert.equal(createdLead.body.phone, '14155550199');
  assert.equal((await request(app).post('/api/leads').set(adminAuth).send({
    customerName: 'Duplicate Customer', phone: '14155550199', loanType: 'Personal Loan', requestedAmount: 300000
  })).status, 409);
  assert.equal((await request(app).put(`/api/leads/${createdLead.body._id}`).set(adminAuth).send({ remarks: 'Updated' })).status, 200);
  assert.equal((await request(app).delete(`/api/leads/${createdLead.body._id}`).set(adminAuth)).status, 204);

  const assignment = await request(app).post('/api/leads/assign').set(adminAuth).send({
    leadIds: [String(unassignedLead._id)], employeeId: String(staff._id)
  });
  assert.equal(assignment.status, 200);
  assert.equal((await Lead.findById(unassignedLead._id)).assignedTo.toString(), staff._id.toString());
  assert.equal(await AssignmentLog.countDocuments({ lead: unassignedLead._id }), 1);
  assert.equal((await request(app).get('/api/leads').set(staffAuth)).body.total, 2);
  assert.equal((await request(app).post('/api/leads/assign').set(staffAuth).send({ leadIds: [lead._id], employeeId: staff._id })).status, 403);
  assert.equal((await request(app).get('/api/leads/assignments/workload').set(adminAuth)).status, 200);
  assert.equal((await request(app).get('/api/leads/assignments/history').set(adminAuth)).body.length, 1);

  const callBody = { lead: lead._id, duration: 95, outcome: 'Interested', remarks: 'Wants a callback' };
  const firstCall = await request(app).post('/api/calls').set(staffAuth).set('Idempotency-Key', 'test-call-one').send(callBody);
  const retryCall = await request(app).post('/api/calls').set(staffAuth).set('Idempotency-Key', 'test-call-one').send(callBody);
  assert.equal(firstCall.status, 201);
  assert.equal(retryCall.status, 200);
  assert.equal(await CallLog.countDocuments({ lead: lead._id }), 1);
  assert.equal((await request(app).get('/api/dashboard/staff').set(staffAuth)).body.stats.callsToday, 1);
  const adminDashboard = await request(app).get('/api/dashboard/admin').set(adminAuth);
  assert.equal(adminDashboard.body.stats.callsToday, 1);
  assert.equal(adminDashboard.body.stats.dailyTarget, 9);
  assert.equal(adminDashboard.body.stats.todaysAssigned, 3);
  assert.ok(adminDashboard.body.employeePerformance.some(entry => entry.employeeId === String(staff._id) || String(entry.employeeId) === String(staff._id)));
  assert.equal((await request(app).post('/api/calls').set(otherAuth).send(callBody)).status, 403);

  const followupDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const followup = await request(app).post('/api/followups').set(staffAuth).send({
    lead: lead._id, date: followupDate, time: '14:30', reason: 'Discuss terms', notes: 'Customer requested afternoon'
  });
  assert.equal(followup.status, 201);
  assert.equal((await request(app).get('/api/followups?bucket=upcoming').set(staffAuth)).body.length, 1);
  assert.equal((await request(app).put(`/api/followups/${followup.body._id}`).set(otherAuth).send({ status: 'Completed' })).status, 403);
  assert.equal((await request(app).put(`/api/followups/${followup.body._id}`).set(staffAuth).send({ status: 'Completed' })).status, 200);
  assert.equal((await FollowUp.findById(followup.body._id)).status, 'Completed');

  const pdf = Buffer.from('%PDF-1.4\nLoanFlow test file\n%%EOF');
  const upload = await request(app).post('/api/documents/upload').set(staffAuth)
    .field('lead', String(lead._id)).field('documentType', 'PAN')
    .attach('file', pdf, { filename: 'pan.pdf', contentType: 'application/pdf' });
  assert.equal(upload.status, 201);
  const documentId = upload.body._id;
  uploadedDocumentId = documentId;
  assert.equal((await request(app).get(`/api/documents/${documentId}/file`).set(staffAuth)).status, 200);
  assert.equal((await request(app).get(`/api/documents/${documentId}/file`).set(otherAuth)).status, 403);
  assert.equal((await request(app).put(`/api/documents/${documentId}/verify`).set(staffAuth).send({ status: 'Verified' })).status, 403);
  const verified = await request(app).put(`/api/documents/${documentId}/verify`).set(adminAuth).send({ status: 'Verified', verificationRemarks: 'Legible' });
  assert.equal(verified.body.status, 'Verified');
  assert.equal((await Document.findById(documentId)).verificationRemarks, 'Legible');
  const invalidUpload = await request(app).post('/api/documents/upload').set(staffAuth)
    .field('lead', String(lead._id)).attach('file', Buffer.from('not a pdf'), { filename: 'bad.pdf', contentType: 'application/pdf' });
  assert.equal(invalidUpload.status, 400);

  const application = await request(app).post('/api/applications').set(adminAuth).send({
    lead: lead._id, employee: staff._id, bank: bank._id, scheme: scheme._id, loanAmount: 400000, status: 'Draft'
  });
  assert.equal(application.status, 201);
  const applicationId = application.body._id;
  assert.equal((await request(app).get(`/api/applications/${applicationId}`).set(otherAuth)).status, 404);
  for (const status of ['Submitted', 'Under Review', 'Approved']) {
    const updated = await request(app).put(`/api/applications/${applicationId}`).set(adminAuth).send({ status });
    assert.equal(updated.status, 200, updated.body.message);
  }
  const disbursed = await request(app).put(`/api/applications/${applicationId}`).set(adminAuth).send({
    status: 'Disbursed', disbursedAmount: 390000, disbursementDate: new Date().toISOString()
  });
  assert.equal(disbursed.status, 200, disbursed.body.message);
  assert.equal(disbursed.body.disbursedAmount, 390000);
  const closed = await request(app).put(`/api/applications/${applicationId}`).set(adminAuth).send({
    status: 'Closed', closureReason: 'Account closed after settlement'
  });
  assert.equal(closed.status, 200, closed.body.message);
  assert.ok(closed.body.timeline.length >= 5);
  assert.equal((await request(app).get('/api/reports/disbursements').set(adminAuth)).body.count, 1);
  assert.equal((await request(app).get(`/api/applications/${applicationId}`).set(staffAuth)).status, 200);
  assert.equal((await request(app).get('/api/applications').set(otherAuth)).body.length, 0);

  const csv = 'Customer Name,Phone,Loan Type,Requested Amount\nCSV Customer,9000000099,Personal Loan,150000';
  const imported = await request(app).post('/api/leads/bulk-upload').set(adminAuth)
    .attach('file', Buffer.from(csv), { filename: 'leads.csv', contentType: 'text/csv' });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.created, 1);
  assert.equal((await request(app).get('/api/leads/export.csv').set(adminAuth)).type, 'text/csv');

  const settings = await request(app).put('/api/settings').set(adminAuth).send({ defaultDailyCallTarget: 70, companyName: 'Test LoanFlow' });
  assert.equal(settings.status, 200);
  const newEmployee = await request(app).post('/api/employees').set(adminAuth).send({
    fullName: 'New Executive', email: 'newexec@test.local', password: 'StartPassword123', employeeId: 'NEW-EXEC'
  });
  assert.equal(newEmployee.status, 201);
  const employeeId = newEmployee.body.id;
  assert.equal((await User.findById(employeeId)).dailyCallTarget, 70);
  const newLogin = await request(app).post('/api/auth/login').send({ email: 'newexec@test.local', password: 'StartPassword123' });
  const reset = await request(app).post(`/api/employees/${employeeId}/reset-password`).set(adminAuth).send({ password: 'ChangedPassword123' });
  assert.equal(reset.status, 200);
  assert.equal((await request(app).get('/api/auth/me').set({ Authorization: `Bearer ${newLogin.body.token}` })).status, 401);
  assert.equal((await request(app).post('/api/auth/login').send({ email: 'newexec@test.local', password: 'ChangedPassword123' })).status, 200);
  assert.equal((await request(app).delete(`/api/employees/${employeeId}`).set(adminAuth)).status, 200);
  assert.equal((await request(app).post('/api/auth/login').send({ email: 'newexec@test.local', password: 'ChangedPassword123' })).status, 401);

  assert.equal((await request(app).get('/api/reports/performance?from=2020-01-01&to=2099-12-31').set(adminAuth)).status, 200);
  assert.equal((await request(app).get('/api/reports/conversion').set(adminAuth)).status, 200);
  assert.equal((await request(app).get('/api/reports/calls?from=2020-01-01&to=2099-12-31').set(adminAuth)).status, 200);
  assert.equal((await request(app).get('/api/reports/followups').set(adminAuth)).status, 200);
  assert.equal((await request(app).get('/api/settings').set(staffAuth)).status, 403);
  assert.equal((await request(app).get('/api/settings').set(adminAuth)).body.defaultDailyCallTarget, 70);
});
