// Shared tools (owner: Mayan)
// GET   /api/tools                      list tools with availability
// POST  /api/tools                      { name, category, condition }   (admin)
// PATCH /api/tools/:id                  { name, category, condition }   (admin)
// POST  /api/tools/:id/checkout         { days }  borrow a tool for 1-14 days (resident)
// POST  /api/tools/:id/report           { note, photo }  report damage, photo goes to S3 (the borrower)
// GET   /api/tools/:id/reservations     upcoming booked dates of a tool
// POST  /api/tools/:id/reservations     { startDate, endDate }  book a tool (resident)
//
// The borrowing rules:
//   1. Someone with an overdue tool or an unpaid fine cannot borrow or book anything.
//   2. A resident can hold at most 2 tools at once and 3 future bookings (stops hoarding).
//   3. A tool cannot be borrowed if someone else has booked it for those days.
//   4. Two bookings of the same tool can never overlap.
const toolService = require('../services/toolService');
const auditService = require('../services/auditService');
const { sendError, checkText, toId } = require('../utils/helpers');
const { isDateText, todayText, addDays, daysBetween } = require('../utils/dates');
const { MAX_PHOTO_BYTES, detectImageType, decodePhoto } = require('../utils/images');
const photoStore = require('../services/photoStore');
const { randomUUID } = require('crypto');

const conditions = new Set(['good', 'fair', 'damaged']);

const MAX_LOANS = 2;
const MAX_RESERVATIONS = 3;
const MAX_LOAN_DAYS = 14;
const MAX_BOOKING_DAYS = 7;
const BOOK_AHEAD_DAYS = 30;

function validateTool(name, category, condition) {
  const textProblem = checkText(name, 'Name', 1, 80) || checkText(category, 'Category', 1, 40);
  if (textProblem) return textProblem;
  if (!conditions.has(condition)) {
    return 'Condition must be good, fair or damaged.';
  }
  return null;
}

// Rule 1: returns { code, message } if the user has a late tool or an unpaid fine
async function blockingProblem(userId) {
  const loans = await toolService.readLoansOfUser(userId);
  const late = loans.find((loan) => loan.overdue);
  if (late) {
    return { code: 'HAS_OVERDUE', message: `Please return ${late.toolName} first. It was due on ${late.dueDate}.` };
  }
  const fines = await toolService.readFinesOfUser(userId);
  const unpaid = fines.filter((fine) => fine.status === 'unpaid');
  if (unpaid.length > 0) {
    const total = unpaid.reduce((sum, fine) => sum + fine.amount, 0);
    return { code: 'UNPAID_FINE', message: `You have an unpaid fine of ${total} EGP. Please pay it to the garden committee first.` };
  }
  return null;
}

async function listTools(req, res, next) {
  try {
    res.status(200).json(await toolService.readTools());
  } catch (error) {
    next(error);
  }
}

async function createTool(req, res, next) {
  try {
    const { name, category, condition } = req.body || {};
    const problem = validateTool(name, category, condition);
    if (problem) {
      return sendError(res, 400, 'VALIDATION_ERROR', problem);
    }

    const tool = await toolService.createTool(name.trim(), category.trim(), condition);
    await auditService.addLog(req.user.id, 'tool.create', `Added ${tool.name}`);
    res.status(201).json(tool);
  } catch (error) {
    next(error);
  }
}

async function updateTool(req, res, next) {
  try {
    const { name, category, condition } = req.body || {};
    const problem = validateTool(name, category, condition);
    if (problem) {
      return sendError(res, 400, 'VALIDATION_ERROR', problem);
    }

    const toolId = toId(req.params.id);
    const existing = toolId ? await toolService.findTool(toolId) : null;
    if (!existing) {
      return sendError(res, 404, 'TOOL_NOT_FOUND', 'Tool not found.');
    }

    const tool = await toolService.updateTool(toolId, name.trim(), category.trim(), condition);
    await auditService.addLog(req.user.id, 'tool.update', `Updated ${tool.name}`);
    res.status(200).json(tool);
  } catch (error) {
    next(error);
  }
}

async function checkoutTool(req, res, next) {
  try {
    const days = req.body?.days === undefined ? 7 : req.body.days;
    if (!Number.isInteger(days) || days < 1 || days > MAX_LOAN_DAYS) {
      return sendError(res, 400, 'VALIDATION_ERROR', `You can borrow a tool for 1 to ${MAX_LOAN_DAYS} days.`);
    }

    const toolId = toId(req.params.id);
    const tool = toolId ? await toolService.findTool(toolId) : null;
    if (!tool) {
      return sendError(res, 404, 'TOOL_NOT_FOUND', 'Tool not found.');
    }
    if (tool.status !== 'available') {
      return sendError(res, 409, 'TOOL_NOT_AVAILABLE', `${tool.name} is not available right now.`);
    }

    // Rule 1 and rule 2
    const blocked = await blockingProblem(req.user.id);
    if (blocked) {
      return sendError(res, 409, blocked.code, blocked.message);
    }
    const myLoans = await toolService.readLoansOfUser(req.user.id);
    if (myLoans.filter((loan) => loan.status === 'on_loan').length >= MAX_LOANS) {
      return sendError(res, 409, 'LOAN_LIMIT', `You can borrow at most ${MAX_LOANS} tools at once.`);
    }

    // Rule 3: someone else booked it for these days
    const today = todayText();
    const dueDate = addDays(today, days);
    const bookings = await toolService.findOverlappingReservations(toolId, today, dueDate);
    const othersBooking = bookings.find((booking) => booking.userId !== req.user.id);
    if (othersBooking) {
      return sendError(res, 409, 'TOOL_RESERVED',
        `${tool.name} is booked from ${othersBooking.startDate}. Choose fewer days or another tool.`);
    }

    const loan = await toolService.createLoan(toolId, req.user.id, dueDate);

    // Collecting your own booking marks it as collected
    for (const booking of bookings) {
      if (booking.startDate <= today) {
        await toolService.setReservationStatus(booking.id, 'collected');
      }
    }

    await auditService.addLog(req.user.id, 'tool.checkout', `Borrowed ${tool.name} until ${dueDate}`);
    res.status(201).json(loan);
  } catch (error) {
    next(error);
  }
}

async function reportDamage(req, res, next) {
  try {
    const { note, photo } = req.body || {};
    const problem = checkText(note, 'Note', 3, 300);
    if (problem) {
      return sendError(res, 400, 'VALIDATION_ERROR', problem);
    }

    // Optional photo: checked before anything is saved
    let photoBuffer = null;
    let image = null;
    if (photo !== undefined && photo !== null && photo !== '') {
      if (!photoStore.isEnabled()) {
        return sendError(res, 400, 'PHOTOS_UNAVAILABLE', 'Photo upload is not available on this server. Send the report without a photo.');
      }
      photoBuffer = decodePhoto(photo);
      if (!photoBuffer || photoBuffer.length === 0) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'The photo could not be read.');
      }
      if (photoBuffer.length > MAX_PHOTO_BYTES) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'The photo must be 1 MB or smaller.');
      }
      image = detectImageType(photoBuffer);
      if (!image) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'The photo must be a JPEG, PNG or WebP image.');
      }
    }

    const toolId = toId(req.params.id);
    const tool = toolId ? await toolService.findTool(toolId) : null;
    if (!tool) {
      return sendError(res, 404, 'TOOL_NOT_FOUND', 'Tool not found.');
    }

    // Only the person who has the tool right now can report it
    const myLoans = await toolService.readLoansOfUser(req.user.id);
    const hasIt = myLoans.some((loan) => loan.toolId === toolId && loan.status === 'on_loan');
    if (!hasIt) {
      return sendError(res, 403, 'FORBIDDEN', 'You can only report a tool you have borrowed.');
    }

    // The server picks the file name, so nothing from the user ends up in the S3 key
    let photoKey = null;
    if (photoBuffer) {
      photoKey = `damage/${toolId}/${randomUUID()}.${image.ext}`;
      await photoStore.savePhoto(photoKey, photoBuffer, image.type);
    }

    const report = await toolService.createDamageReport(toolId, req.user.id, note.trim(), photoKey);
    await toolService.setCondition(toolId, 'damaged');
    await auditService.addLog(req.user.id, 'tool.report',
      `Reported ${tool.name} as damaged${photoKey ? ' (with photo)' : ''}`);

    const { photoKey: hidden, ...publicReport } = report;   // the S3 key stays on the server
    res.status(201).json({ tool: await toolService.findTool(toolId), report: publicReport });
  } catch (error) {
    next(error);
  }
}

async function listToolReservations(req, res, next) {
  try {
    const toolId = toId(req.params.id);
    const tool = toolId ? await toolService.findTool(toolId) : null;
    if (!tool) {
      return sendError(res, 404, 'TOOL_NOT_FOUND', 'Tool not found.');
    }
    res.status(200).json(await toolService.readUpcomingForTool(toolId));
  } catch (error) {
    next(error);
  }
}

async function reserveTool(req, res, next) {
  try {
    const { startDate, endDate } = req.body || {};
    const today = todayText();

    if (!isDateText(startDate) || !isDateText(endDate)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Dates must look like 2026-12-01.');
    }
    if (startDate < today) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'The booking cannot start in the past.');
    }
    if (endDate < startDate) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'The end date must be on or after the start date.');
    }
    if (daysBetween(startDate, endDate) + 1 > MAX_BOOKING_DAYS) {
      return sendError(res, 400, 'VALIDATION_ERROR', `A booking can be at most ${MAX_BOOKING_DAYS} days.`);
    }
    if (daysBetween(today, startDate) > BOOK_AHEAD_DAYS) {
      return sendError(res, 400, 'VALIDATION_ERROR', `You can book up to ${BOOK_AHEAD_DAYS} days ahead.`);
    }

    const toolId = toId(req.params.id);
    const tool = toolId ? await toolService.findTool(toolId) : null;
    if (!tool) {
      return sendError(res, 404, 'TOOL_NOT_FOUND', 'Tool not found.');
    }
    if (tool.condition === 'damaged') {
      return sendError(res, 409, 'TOOL_NOT_AVAILABLE', `${tool.name} is damaged and cannot be booked.`);
    }

    // Rule 1 and rule 2
    const blocked = await blockingProblem(req.user.id);
    if (blocked) {
      return sendError(res, 409, blocked.code, blocked.message);
    }
    const myBookings = await toolService.readReservationsOfUser(req.user.id);
    if (myBookings.filter((r) => r.status === 'active').length >= MAX_RESERVATIONS) {
      return sendError(res, 409, 'RESERVATION_LIMIT', `You can have at most ${MAX_RESERVATIONS} bookings at once.`);
    }

    // Rule 4: no overlap with another booking
    const clashes = await toolService.findOverlappingReservations(toolId, startDate, endDate);
    if (clashes.length > 0) {
      return sendError(res, 409, 'RESERVATION_CONFLICT',
        `${tool.name} is already booked from ${clashes[0].startDate} to ${clashes[0].endDate}.`);
    }

    // The tool is out on loan and will not be back before the booking starts
    const loans = await toolService.readAllLoans();
    const currentLoan = loans.find((loan) => loan.toolId === toolId && loan.status === 'on_loan');
    if (currentLoan && currentLoan.dueDate >= startDate) {
      return sendError(res, 409, 'RESERVATION_CONFLICT',
        `${tool.name} is on loan until ${currentLoan.dueDate}. Choose a later start date.`);
    }

    const reservation = await toolService.createReservation(toolId, req.user.id, startDate, endDate);
    await auditService.addLog(req.user.id, 'tool.reserve', `Booked ${tool.name} from ${startDate} to ${endDate}`);
    res.status(201).json(reservation);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listTools, createTool, updateTool, checkoutTool, reportDamage, listToolReservations, reserveTool
};
