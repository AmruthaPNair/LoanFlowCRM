function dateParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  return Object.fromEntries(parts.map(part => [part.type, part.value]));
}

function zonedMidnight(year, month, day, timeZone) {
  const normalized = new Date(Date.UTC(year, month - 1, day));
  return getZonedDateTime(
    `${String(normalized.getUTCFullYear()).padStart(4, '0')}-${String(normalized.getUTCMonth() + 1).padStart(2, '0')}-${String(normalized.getUTCDate()).padStart(2, '0')}`,
    '00:00',
    timeZone
  );
}

function getZonedDateTime(dateValue, time = '00:00', timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata') {
  const dateMatch = String(dateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const timeMatch = String(time || '').match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!dateMatch || !timeMatch) throw Object.assign(new Error('Invalid local date or time'), { status: 400 });
  const [, yearText, monthText, dayText] = dateMatch;
  const [, hourText, minuteText, secondText = '00'] = timeMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const validDate = new Date(Date.UTC(year, month - 1, day));
  if (validDate.getUTCFullYear() !== year || validDate.getUTCMonth() !== month - 1 || validDate.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) {
    throw Object.assign(new Error('Invalid local date or time'), { status: 400 });
  }
  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let candidate = desiredUtc;
  for (let i = 0; i < 4; i++) {
    const parts = dateParts(new Date(candidate), timeZone);
    const representedUtc = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second)
    );
    candidate = desiredUtc - (representedUtc - candidate);
  }
  return new Date(candidate);
}

function getDayRange(date = new Date(), timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata') {
  const parts = dateParts(date, timeZone);
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    start: zonedMidnight(year, month, day, timeZone),
    end: zonedMidnight(year, month, day + 1, timeZone)
  };
}

function getZonedDateRange(from, to, timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata') {
  const bounds = {};
  if (from) bounds.start = getZonedDateTime(from, '00:00', timeZone);
  if (to) {
    getZonedDateTime(to, '00:00', timeZone);
    const match = String(to).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) throw Object.assign(new Error('Invalid date range'), { status: 400 });
    const [, year, month, day] = match.map(Number);
    const nextDay = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
    bounds.end = getZonedDateTime(nextDay, '00:00', timeZone);
  }
  if (bounds.start && bounds.end && bounds.start >= bounds.end) {
    throw Object.assign(new Error('The from date must be on or before the to date'), { status: 400 });
  }
  return bounds;
}

module.exports = { getDayRange, getZonedDateTime, getZonedDateRange };
