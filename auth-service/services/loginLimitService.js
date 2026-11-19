// Login rate limit (owner: Moaaz)
// Failed sign-ins are saved in the database, not in memory, because Vercel can run
// several copies of the backend at once and memory is not shared between them.
const sql = require('../db/neon');

const MAX_PER_EMAIL = 5;    // wrong passwords for one account
const MAX_PER_IP = 20;      // wrong passwords from one address (many accounts)
const WINDOW_MINUTES = 15;

async function isBlocked(email, ip) {
  const rows = await sql`
    SELECT
      COUNT(*) FILTER (WHERE email = ${email}) AS "emailCount",
      COUNT(*) FILTER (WHERE ip = ${ip})       AS "ipCount"
    FROM login_attempts
    WHERE created_at > now() - make_interval(mins => ${WINDOW_MINUTES})`;
  const counts = rows[0];
  return Number(counts.emailCount) >= MAX_PER_EMAIL || Number(counts.ipCount) >= MAX_PER_IP;
}

async function addFailure(email, ip) {
  await sql`INSERT INTO login_attempts (email, ip) VALUES (${email}, ${ip})`;
}

// A correct password clears that account's failures
async function clearFailures(email) {
  await sql`DELETE FROM login_attempts WHERE email = ${email}`;
}

module.exports = { isBlocked, addFailure, clearFailures, WINDOW_MINUTES };
