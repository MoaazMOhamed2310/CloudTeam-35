// Tools, loans, reservations and fines data (owner: Mayan)
// "Today" is the date in Cairo: (now() AT TIME ZONE 'Africa/Cairo')::date
// A tool's status: 'damaged' if broken, 'on_loan' if someone has it, otherwise 'available'
const sql = require('../db/neon');

// ---------------- Tools ----------------
async function readTools() {
  return sql`
    SELECT tools.id, tools.name, tools.category, tools.condition,
      CASE
        WHEN tools.condition = 'damaged' THEN 'damaged'
        WHEN loans.id IS NOT NULL THEN 'on_loan'
        ELSE 'available'
      END AS status
    FROM tools
    LEFT JOIN loans ON loans.tool_id = tools.id AND loans.status = 'on_loan'
    ORDER BY tools.name`;
}

async function findTool(id) {
  const tools = await readTools();
  return tools.find((tool) => tool.id === id) || null;
}

async function createTool(name, category, condition) {
  const rows = await sql`
    INSERT INTO tools (name, category, condition)
    VALUES (${name}, ${category}, ${condition})
    RETURNING id`;
  return findTool(rows[0].id);
}

async function updateTool(id, name, category, condition) {
  await sql`
    UPDATE tools SET name = ${name}, category = ${category}, condition = ${condition}
    WHERE id = ${id}`;
  return findTool(id);
}

async function setCondition(id, condition) {
  await sql`UPDATE tools SET condition = ${condition} WHERE id = ${id}`;
}

// ---------------- Loans ----------------
// The JOINs add the tool name and the borrower's name for the frontend.
// A loan is overdue when it is still out after its due date.
async function readAllLoans() {
  return sql`
    SELECT loans.id, loans.tool_id AS "toolId", tools.name AS "toolName", tools.category,
           loans.user_id AS "userId", users.name AS "userName", loans.status,
           loans.checkout_date AS "checkoutDate", loans.return_date AS "returnDate",
           to_char(loans.due_date, 'YYYY-MM-DD') AS "dueDate",
           (loans.status = 'on_loan' AND loans.due_date < (now() AT TIME ZONE 'Africa/Cairo')::date) AS overdue,
           CASE WHEN loans.status = 'on_loan'
                THEN GREATEST((now() AT TIME ZONE 'Africa/Cairo')::date - loans.due_date, 0)
                ELSE 0 END AS "daysLate",
           loans.return_condition AS "returnCondition",
           fines.amount AS "fineAmount", fines.status AS "fineStatus"
    FROM loans
    JOIN tools ON tools.id = loans.tool_id
    JOIN users ON users.id = loans.user_id
    LEFT JOIN fines ON fines.loan_id = loans.id
    ORDER BY loans.id DESC`;
}

async function readLoansOfUser(userId) {
  const loans = await readAllLoans();
  return loans.filter((loan) => loan.userId === userId);
}

async function readOverdueLoans() {
  const loans = await readAllLoans();
  return loans.filter((loan) => loan.overdue);
}

async function findLoan(id) {
  const loans = await readAllLoans();
  return loans.find((loan) => loan.id === id) || null;
}

async function createLoan(toolId, userId, dueDate) {
  const rows = await sql`
    INSERT INTO loans (tool_id, user_id, due_date) VALUES (${toolId}, ${userId}, ${dueDate})
    RETURNING id`;
  return findLoan(rows[0].id);
}

async function returnLoan(loanId, condition) {
  await sql`
    UPDATE loans SET status = 'returned', return_date = now(), return_condition = ${condition}
    WHERE id = ${loanId}`;
  return findLoan(loanId);
}

// ---------------- Reservations ----------------
async function readAllReservations() {
  return sql`
    SELECT reservations.id, reservations.tool_id AS "toolId", tools.name AS "toolName",
           reservations.user_id AS "userId", users.name AS "userName",
           to_char(reservations.start_date, 'YYYY-MM-DD') AS "startDate",
           to_char(reservations.end_date, 'YYYY-MM-DD') AS "endDate",
           reservations.status
    FROM reservations
    JOIN tools ON tools.id = reservations.tool_id
    JOIN users ON users.id = reservations.user_id
    ORDER BY reservations.start_date, reservations.id`;
}

async function readReservationsOfUser(userId) {
  const reservations = await readAllReservations();
  return reservations.filter((r) => r.userId === userId);
}

async function findReservation(id) {
  const reservations = await readAllReservations();
  return reservations.find((r) => r.id === id) || null;
}

// Active bookings of a tool that touch the dates [startDate, endDate]
// Two date ranges overlap when each one starts before the other one ends.
async function findOverlappingReservations(toolId, startDate, endDate) {
  return sql`
    SELECT id, user_id AS "userId",
           to_char(start_date, 'YYYY-MM-DD') AS "startDate",
           to_char(end_date, 'YYYY-MM-DD') AS "endDate"
    FROM reservations
    WHERE tool_id = ${toolId} AND status = 'active'
      AND start_date <= ${endDate} AND end_date >= ${startDate}`;
}

// Upcoming bookings of one tool (dates only, so residents do not see who booked it)
async function readUpcomingForTool(toolId) {
  return sql`
    SELECT to_char(start_date, 'YYYY-MM-DD') AS "startDate",
           to_char(end_date, 'YYYY-MM-DD') AS "endDate"
    FROM reservations
    WHERE tool_id = ${toolId} AND status = 'active' AND end_date >= (now() AT TIME ZONE 'Africa/Cairo')::date
    ORDER BY start_date`;
}

async function createReservation(toolId, userId, startDate, endDate) {
  const rows = await sql`
    INSERT INTO reservations (tool_id, user_id, start_date, end_date)
    VALUES (${toolId}, ${userId}, ${startDate}, ${endDate})
    RETURNING id`;
  return findReservation(rows[0].id);
}

async function setReservationStatus(id, status) {
  await sql`UPDATE reservations SET status = ${status} WHERE id = ${id}`;
  return findReservation(id);
}

// ---------------- Fines ----------------
async function readAllFines() {
  return sql`
    SELECT fines.id, fines.loan_id AS "loanId", tools.name AS "toolName",
           fines.user_id AS "userId", users.name AS "userName",
           fines.days_late AS "daysLate", fines.amount, fines.status, fines.note,
           fines.created_at AS "createdAt", fines.settled_at AS "settledAt"
    FROM fines
    JOIN loans ON loans.id = fines.loan_id
    JOIN tools ON tools.id = loans.tool_id
    JOIN users ON users.id = fines.user_id
    ORDER BY fines.id DESC`;
}

async function readFinesOfUser(userId) {
  const fines = await readAllFines();
  return fines.filter((fine) => fine.userId === userId);
}

async function findFine(id) {
  const fines = await readAllFines();
  return fines.find((fine) => fine.id === id) || null;
}

async function createFine(loanId, userId, daysLate, amount) {
  const rows = await sql`
    INSERT INTO fines (loan_id, user_id, days_late, amount)
    VALUES (${loanId}, ${userId}, ${daysLate}, ${amount})
    RETURNING id`;
  return findFine(rows[0].id);
}

async function settleFine(id, status, note) {
  await sql`UPDATE fines SET status = ${status}, note = ${note}, settled_at = now() WHERE id = ${id}`;
  return findFine(id);
}

// ---------------- Damage reports ----------------
async function readAllDamageReports() {
  return sql`
    SELECT damage_reports.id, damage_reports.tool_id AS "toolId", tools.name AS "toolName",
           damage_reports.user_id AS "userId", users.name AS "userName",
           damage_reports.note, (damage_reports.photo_key IS NOT NULL) AS "hasPhoto",
           damage_reports.photo_key AS "photoKey", damage_reports.created_at AS "createdAt"
    FROM damage_reports
    JOIN tools ON tools.id = damage_reports.tool_id
    JOIN users ON users.id = damage_reports.user_id
    ORDER BY damage_reports.id DESC`;
}

async function findDamageReport(id) {
  const reports = await readAllDamageReports();
  return reports.find((report) => report.id === id) || null;
}

async function createDamageReport(toolId, userId, note, photoKey) {
  const rows = await sql`
    INSERT INTO damage_reports (tool_id, user_id, note, photo_key)
    VALUES (${toolId}, ${userId}, ${note}, ${photoKey})
    RETURNING id`;
  return findDamageReport(rows[0].id);
}

module.exports = {
  readTools, findTool, createTool, updateTool, setCondition,
  readAllLoans, readLoansOfUser, readOverdueLoans, findLoan, createLoan, returnLoan,
  readAllReservations, readReservationsOfUser, findReservation,
  findOverlappingReservations, readUpcomingForTool, createReservation, setReservationStatus,
  readAllFines, readFinesOfUser, findFine, createFine, settleFine,
  readAllDamageReports, findDamageReport, createDamageReport
};
