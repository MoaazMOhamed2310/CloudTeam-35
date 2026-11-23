// Date helpers for duties (owner: Mahmoud)
// Dates travel as text "2026-12-01", which also sorts correctly as text.

function isDateText(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(new Date(value + 'T00:00:00Z').getTime())
    && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;   // rejects 2026-02-31
}

// The garden is in Cairo, so "today" uses Cairo time, not the server's (UTC)
const cairoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

function todayText() {
  return cairoDate.format(new Date());   // "2026-12-01"
}

function addDays(dateText, days) {
  const date = new Date(dateText + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

module.exports = { isDateText, todayText, addDays };
