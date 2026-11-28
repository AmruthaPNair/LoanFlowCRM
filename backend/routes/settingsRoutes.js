const router = require('express').Router();
const AppSettings = require('../models/AppSettings');
const { auth, allow } = require('../middleware/auth');

router.use(auth, allow('Admin'));

router.get('/', async (req, res, next) => {
  try {
    const settings = await AppSettings.findOneAndUpdate(
      { key: 'global' },
      { $setOnInsert: { key: 'global' } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    if (settings.timezone) process.env.APP_TIMEZONE = settings.timezone;
    res.json(settings);
  } catch (error) { next(error); }
});

router.put('/', async (req, res, next) => {
  try {
    const allowed = ['companyName', 'defaultDailyCallTarget', 'timezone', 'contactEmail', 'maximumDocumentSizeMb'];
    const input = {};
    for (const key of allowed) if (req.body[key] !== undefined) input[key] = req.body[key];
    if (Object.keys(input).length === 0) return res.status(400).json({ message: 'Provide at least one setting to update' });
    if (input.companyName !== undefined && !String(input.companyName).trim()) return res.status(400).json({ message: 'Company name cannot be empty' });
    if (input.defaultDailyCallTarget !== undefined && (!Number.isInteger(Number(input.defaultDailyCallTarget)) || Number(input.defaultDailyCallTarget) < 1 || Number(input.defaultDailyCallTarget) > 1000)) {
      return res.status(400).json({ message: 'Default daily call target must be an integer between 1 and 1000' });
    }
    if (input.maximumDocumentSizeMb !== undefined && (!Number.isInteger(Number(input.maximumDocumentSizeMb)) || Number(input.maximumDocumentSizeMb) < 1 || Number(input.maximumDocumentSizeMb) > 25)) {
      return res.status(400).json({ message: 'Maximum document size must be an integer between 1 and 25 MB' });
    }
    if (input.timezone !== undefined) {
      try { new Intl.DateTimeFormat('en-US', { timeZone: input.timezone }); }
      catch { return res.status(400).json({ message: 'Enter a valid IANA timezone' }); }
    }
    if (input.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail)) return res.status(400).json({ message: 'Enter a valid contact email' });
    if (input.companyName !== undefined) input.companyName = String(input.companyName).trim();
    if (input.contactEmail !== undefined) input.contactEmail = String(input.contactEmail).trim().toLowerCase();
    const settings = await AppSettings.findOneAndUpdate(
      { key: 'global' },
      { $set: input, $setOnInsert: { key: 'global' } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json(settings);
  } catch (error) { next(error); }
});

module.exports = router;
