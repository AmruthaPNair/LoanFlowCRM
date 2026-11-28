require('dotenv').config();
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const connectDB = require('./config/db');
const User = require('./models/User');
const AppSettings = require('./models/AppSettings');

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'LoanFlow CRM API' }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }), require('./routes/authRoutes'));
app.use('/api/employees', require('./routes/employeeRoutes'));
app.use('/api/leads', require('./routes/leadRoutes'));
app.use('/api', require('./routes/operationalRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));

app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 11000) return res.status(409).json({ message: 'Duplicate value', field: Object.keys(err.keyValue || {})[0] });
  if (err.name === 'ValidationError') return res.status(400).json({ message: Object.values(err.errors).map(x => x.message).join(', ') });
  if (err.name === 'CastError') return res.status(400).json({ message: `Invalid ${err.path || 'parameter'}` });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON request body' });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Uploaded file exceeds the maximum allowed size' });
  if (err.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ message: 'Unexpected file field in upload' });
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
});

async function startServer(port = process.env.PORT || 5000) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be configured with at least 32 characters');
  await connectDB();
  const settings = await AppSettings.findOne({ key: 'global' });
  if (settings?.timezone) process.env.APP_TIMEZONE = settings.timezone;
  const count = await User.countDocuments();
  if (count === 0) {
    console.log('Seeding development data...');
    await require('./utils/seed')();
  }
  return app.listen(port, () => console.log(`LoanFlow API listening on http://localhost:${port}`));
}

if (require.main === module) {
  startServer().catch(err => {
    console.error('Startup failed:', err.message);
    process.exit(1);
  });
}

module.exports = { app, startServer };
