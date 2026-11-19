// Date helpers for loans and reservations (owner: Mayan)
// Dates travel as text "2026-12-01", which also sorts correctly as text.

function isDateText(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(new Date(value + 'T00:00:00Z').getTime());
}

// The garden is in Cairo, so "today" and due dates use Cairo time, not the server's (UTC)
const cairoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

function todayText() {
  return cairoDate.format(new Date());   // "2026-12-01"
}

function addDays(dateText, days) {
  const date = new Date(dateText + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Number of days from the first date to the second (same day = 0)
function daysBetween(fromText, toText) {
  return Math.round((new Date(toText + 'T00:00:00Z') - new Date(fromText + 'T00:00:00Z')) / 86400000);
}

module.exports = { isDateText, todayText, addDays, daysBetween };
