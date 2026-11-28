require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const Lead = require('../models/Lead');
const CallLog = require('../models/CallLog');
const FollowUp = require('../models/FollowUp');
const LoanApplication = require('../models/LoanApplication');
const Bank = require('../models/Bank');
const LoanScheme = require('../models/LoanScheme');

const loanTypes = ['Personal Loan','Home Loan','Business Loan','Vehicle Loan','Education Loan','Other'];
const statuses = ['New','Assigned','Contacted','Interested','Not Interested','Follow-up','Documents Pending','Application Submitted','Approved','Rejected','Disbursed'];
const names = ['Aarav','Vivaan','Aditya','Vihaan','Arjun','Sai','Reyansh','Ayaan','Krishna','Ishaan','Ananya','Diya','Myra','Sara','Riya','Aditi','Ira','Pihu','Avni','Navya'];

async function seed() {
  if (mongoose.connection.readyState !== 1) await connectDB();
  await Promise.all([User.deleteMany({}), Lead.deleteMany({}), CallLog.deleteMany({}), FollowUp.deleteMany({}), LoanApplication.deleteMany({}), Bank.deleteMany({}), LoanScheme.deleteMany({})]);
  await User.create({ fullName: 'System Administrator', employeeId: 'LF-ADM-001', email: 'admin@loanflow.local', phone: '9999900000', password: 'Admin@12345', role: 'Admin', department: 'Administration', designation: 'CRM Administrator', status: 'Active', dailyCallTarget: 100 });
  const staff = [];
  for (let i = 0; i < 20; i++) {
    staff.push(await User.create({
      fullName: `${names[i]} ${i % 2 ? 'Sharma' : 'Patel'}`,
      employeeId: `LF-EMP-${String(i + 1).padStart(3, '0')}`,
      email: `staff${i + 1}@loanflow.local`,
      phone: `98765${String(i).padStart(5, '0')}`,
      password: 'Staff@12345',
      role: 'Staff',
      department: 'Loan Sales',
      designation: i % 3 === 0 ? 'Senior Loan Executive' : 'Loan Executive',
      status: i === 19 ? 'Inactive' : 'Active',
      dailyCallTarget: i % 5 === 0 ? 120 : 100,
      dateJoined: new Date(2025, i % 12, 5 + i)
    }));
  }
  const banks = await Bank.insertMany([
    { name: 'HDFC Bank', contactName: 'Rahul Mehta', email: 'partners@hdfc.example', phone: '18002026161', status: 'Active' },
    { name: 'ICICI Bank', contactName: 'Neha Kapoor', email: 'partners@icici.example', phone: '18001080', status: 'Active' },
    { name: 'Axis Bank', contactName: 'Vikram Singh', email: 'partners@axis.example', phone: '18605005555', status: 'Active' },
    { name: 'State Bank of India', contactName: 'Anita Rao', email: 'partners@sbi.example', phone: '18001234', status: 'Active' }
  ]);
  await LoanScheme.insertMany([
    { name: 'HDFC Personal Elite', bank: banks[0]._id, loanType: 'Personal Loan', interestRate: 10.75, minimumAmount: 50000, maximumAmount: 2500000, tenure: '24-60 months', eligibility: 'Salaried applicants', status: 'Active' },
    { name: 'ICICI Home Advantage', bank: banks[1]._id, loanType: 'Home Loan', interestRate: 8.75, minimumAmount: 500000, maximumAmount: 10000000, tenure: '5-30 years', eligibility: 'Property-backed applicants', status: 'Active' },
    { name: 'Axis Business Growth', bank: banks[2]._id, loanType: 'Business Loan', interestRate: 12.25, minimumAmount: 100000, maximumAmount: 5000000, tenure: '12-84 months', eligibility: 'GST registered business', status: 'Active' },
    { name: 'SBI Auto Secure', bank: banks[3]._id, loanType: 'Vehicle Loan', interestRate: 9.15, minimumAmount: 100000, maximumAmount: 3000000, tenure: '12-84 months', eligibility: 'Salaried or self-employed', status: 'Active' }
  ]);
  const leads = [];
  for (let i = 0; i < 120; i++) {
    const assigned = i % 7 === 0 ? null : staff[i % 19];
    const assignedAt = assigned ? new Date(Date.now() - (i % 10) * 86400000) : null;
    const leadStatus = assigned ? statuses[(i * 3 + 1) % statuses.length] : 'New';
    leads.push(await Lead.create({
      customerName: `Customer ${String(i + 1).padStart(3, '0')}`,
      phone: `900000${String(i).padStart(4, '0')}`,
      alternatePhone: i % 5 === 0 ? `800000${String(i).padStart(4, '0')}` : undefined,
      email: `customer${i + 1}@example.com`,
      city: ['Mumbai','Pune','Ahmedabad','Delhi','Chennai','Bengaluru'][i % 6],
      state: ['Maharashtra','Maharashtra','Gujarat','Delhi','Tamil Nadu','Karnataka'][i % 6],
      address: `${10 + i} Market Road`,
      employmentType: i % 2 ? 'Salaried' : 'Self-employed',
      monthlyIncome: 25000 + (i * 1750) % 125000,
      loanType: loanTypes[i % loanTypes.length],
      requestedAmount: 100000 + (i * 75000) % 2500000,
      leadSource: ['Website','Referral','Walk-in','Campaign'][i % 4],
      assignedTo: assigned?._id || null,
      assignedAt,
      status: leadStatus,
      priority: ['Low','Medium','High'][i % 3],
      remarks: i % 4 === 0 ? 'Warm lead, prefers evening call.' : 'Initial data import.'
    }));
  }
  for (let i = 0; i < 180; i++) {
    const lead = leads[i % leads.length];
    if (!lead.assignedTo) continue;
    const employee = await User.findById(lead.assignedTo);
    await CallLog.create({
      lead: lead._id,
      employee: employee._id,
      callDate: new Date(Date.now() - (i % 7) * 86400000 - (i % 5) * 3600000),
      duration: 45 + (i * 23) % 600,
      outcome: ['Connected','Interested','No Answer','Follow-up Required','Not Interested'][i % 5],
      remarks: 'Demo call record'
    });
  }
  for (let i = 0; i < 35; i++) {
    const lead = leads[(i * 3) % leads.length];
    if (!lead.assignedTo) continue;
    await FollowUp.create({
      lead: lead._id, employee: lead.assignedTo,
      date: new Date(Date.now() + ((i % 5) - 2) * 86400000),
      time: `${10 + i % 8}:00`,
      reason: i % 3 ? 'Discuss loan options' : 'Document collection',
      notes: 'Follow up with customer',
      status: i % 8 === 0 ? 'Completed' : i % 11 === 0 ? 'Cancelled' : 'Pending'
    });
  }
  const applicationStatuses = ['Draft','Documents Pending','Submitted','Under Review','Approved','Rejected','Disbursed'];
  const assignedLeads = leads.filter(lead => lead.assignedTo);
  const schemes = await LoanScheme.find().sort({ name: 1 });
  for (let i = 0; i < 28; i++) {
    const lead = assignedLeads[(i * 3) % assignedLeads.length];
    const scheme = schemes[i % schemes.length];
    const status = applicationStatuses[i % applicationStatuses.length];
    const applicationDate = new Date(Date.now() - (i % 30) * 86400000);
    await LoanApplication.create({
      applicationId: `LF-${new Date().getFullYear()}-DEMO-${String(i + 1).padStart(3, '0')}`,
      lead: lead._id,
      employee: lead.assignedTo,
      bank: scheme.bank,
      scheme: scheme._id,
      loanType: scheme.loanType,
      loanAmount: lead.requestedAmount,
      applicationDate,
      status,
      remarks: 'Seeded application for workflow demonstration',
      approvalDate: ['Approved','Disbursed'].includes(status) ? applicationDate : undefined,
      disbursementDate: status === 'Disbursed' ? applicationDate : undefined,
      disbursedAmount: status === 'Disbursed' ? Math.round(lead.requestedAmount * 0.95) : undefined,
      timeline: [
        { status: 'Draft', note: 'Application created', date: applicationDate },
        ...(status !== 'Draft' ? [{ status, note: 'Demo workflow status', date: applicationDate }] : [])
      ]
    });
  }
  console.log('Seed complete');
  console.log('Admin: admin@loanflow.local / Admin@12345');
  console.log('Staff: staff1@loanflow.local / Staff@12345');
}
module.exports = seed;
if (require.main === module) {
  seed().catch(err => { console.error(err); process.exit(1); }).finally(() => connectDB.stopMemoryServer());
}
