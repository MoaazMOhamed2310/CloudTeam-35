// Late-return fines (owner: Mayan)
// Every day a tool is late costs FINE_PER_DAY, up to MAX_FINE for one loan.
const FINE_PER_DAY = 10;   // EGP
const MAX_FINE = 300;      // EGP
const CURRENCY = 'EGP';

function fineFor(daysLate) {
  if (daysLate <= 0) return 0;
  return Math.min(daysLate * FINE_PER_DAY, MAX_FINE);
}

module.exports = { FINE_PER_DAY, MAX_FINE, CURRENCY, fineFor };
