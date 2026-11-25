// Watering duties data (owner: Mahmoud)
// Only SQL here, nothing about HTTP (Lab 4: routes -> controllers -> services).
// The JOINs add the plot label and the resident's name for the frontend.
const sql = require('../db/neon');

async function readAllDuties() {
  return sql`
    SELECT duties.id, duties.plot_id AS "plotId", plots.label AS "plotLabel",
           duties.assigned_user_id AS "userId", users.name AS "userName",
           to_char(duties.duty_date, 'YYYY-MM-DD') AS "dutyDate",
           duties.status, duties.completed_at AS "completedAt"
    FROM duties
    JOIN plots ON plots.id = duties.plot_id
    JOIN users ON users.id = duties.assigned_user_id
    ORDER BY duties.duty_date, duties.id`;
}

async function readDutiesOfUser(userId) {
  const duties = await readAllDuties();
  return duties.filter((duty) => duty.userId === userId);
}

async function findDuty(id) {
  const duties = await readAllDuties();
  return duties.find((duty) => duty.id === id) || null;
}

// Is there already an open duty for this plot on this day? (skip one duty id when editing)
async function findOpenDuty(plotId, dutyDate, exceptId = 0) {
  const rows = await sql`
    SELECT id FROM duties
    WHERE plot_id = ${plotId} AND duty_date = ${dutyDate} AND status = 'pending' AND id <> ${exceptId}`;
  return rows[0] || null;
}

async function createDuty(plotId, userId, dutyDate) {
  const rows = await sql`
    INSERT INTO duties (plot_id, assigned_user_id, duty_date)
    VALUES (${plotId}, ${userId}, ${dutyDate})
    RETURNING id`;
  return findDuty(rows[0].id);
}

async function updateDuty(id, userId, dutyDate, status) {
  await sql`
    UPDATE duties SET assigned_user_id = ${userId}, duty_date = ${dutyDate}, status = ${status}
    WHERE id = ${id}`;
  return findDuty(id);
}

async function completeDuty(id) {
  await sql`
    UPDATE duties SET status = 'completed', completed_at = now()
    WHERE id = ${id}`;
  return findDuty(id);
}

module.exports = { readAllDuties, readDutiesOfUser, findDuty, findOpenDuty, createDuty, updateDuty, completeDuty };
