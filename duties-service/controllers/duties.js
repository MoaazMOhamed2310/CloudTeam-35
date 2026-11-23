// Watering duties (owner: Mahmoud)
// GET   /api/duties                 own duties (resident) or all (admin), each with today's rain info
// GET   /api/duties/forecast        7-day forecast; ?date=YYYY-MM-DD gives one day       (signed in)
// POST  /api/duties                 { plotId, userId, dutyDate }                          (admin)
// PATCH /api/duties/:id             { userId?, dutyDate?, status?: "cancelled" }          (admin)
// PATCH /api/duties/:id/complete    mark a duty done                     (the assignee or an admin)
//
// The rules (all checked here on the server, never only in the browser):
//   1. Before a duty is created or reassigned, auth-service must confirm the plot exists and the
//      person is a resident. If auth-service is down we answer 503 and nothing is saved.
//   2. A plot has at most one open duty per day (409 DUTY_EXISTS).
//   3. A duty cannot be put in the past, or more than 60 days ahead.
//   4. Only the assignee or an admin can complete a duty. Someone else's duty answers 404, not 403,
//      so ids cannot be used to discover other residents' duties (threat T9).
//   5. A duty can only be completed on or after its day, and only once.
//   6. Rain does not cancel a duty: on a rainy day the duty is shown as optional.
const dutyService = require('../services/dutyService');
const weatherService = require('../services/weatherService');
const auditService = require('../services/auditService');
const authClient = require('../services/authClient');
const { sendError, toId } = require('../utils/helpers');
const { isDateText, todayText, addDays } = require('../utils/dates');

const MAX_DAYS_AHEAD = 60;
const statuses = new Set(['pending', 'completed', 'cancelled']);

// Rule 3. Returns an error message, or null when the date is fine.
function checkDutyDate(dutyDate) {
  if (!isDateText(dutyDate)) {
    return 'Duty date must be a date like 2026-12-01.';
  }
  const today = todayText();
  if (dutyDate < today) {
    return 'Duty date cannot be in the past.';
  }
  if (dutyDate > addDays(today, MAX_DAYS_AHEAD)) {
    return `Duty date can be at most ${MAX_DAYS_AHEAD} days ahead.`;
  }
  return null;
}

// Rule 1 for the person. Returns { status, code, message } when there is a problem, or null.
async function checkResident(userId) {
  const user = await authClient.findUser(userId);
  if (!user) {
    return { status: 400, code: 'USER_NOT_FOUND', message: 'That resident does not exist.' };
  }
  if (user.role !== 'resident') {
    return { status: 400, code: 'NOT_A_RESIDENT', message: 'Duties can only be given to residents.' };
  }
  return null;
}

// Add the rain info to each duty. If Open-Meteo is down the duties still load, with rain = null.
async function addRainInfo(duties) {
  let days = [];
  try {
    days = await weatherService.getForecast();
  } catch (error) {
    console.warn('Forecast not available:', error.message);
  }
  return duties.map((duty) => {
    const day = days.find((d) => d.date === duty.dutyDate);
    const rain = day ? { rainExpected: day.rainExpected, rainChance: day.rainChance, description: day.description } : null;
    return { ...duty, rain, optional: duty.status === 'pending' && Boolean(rain && rain.rainExpected) };
  });
}

async function listDuties(req, res, next) {
  try {
    const { status } = req.query;
    if (status !== undefined && !statuses.has(status)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Status must be pending, completed or cancelled.');
    }

    let duties = req.user.role === 'admin'
      ? await dutyService.readAllDuties()
      : await dutyService.readDutiesOfUser(req.user.id);

    if (status) {
      duties = duties.filter((duty) => duty.status === status);
    }
    res.status(200).json(await addRainInfo(duties));
  } catch (error) {
    next(error);
  }
}

async function getForecast(req, res, next) {
  const { date } = req.query;
  if (date !== undefined && !isDateText(date)) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Date must be a date like 2026-12-01.');
  }

  let days;
  try {
    days = await weatherService.getForecast();
  } catch (error) {
    console.warn('Open-Meteo failed:', error.message);
    return sendError(res, 502, 'WEATHER_UNAVAILABLE', 'The weather service is not available right now. Water as planned.');
  }

  try {
    if (date === undefined) {
      return res.status(200).json(days);
    }
    const day = days.find((d) => d.date === date);
    if (!day) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'The forecast only covers today and the next 6 days.');
    }
    res.status(200).json(day);
  } catch (error) {
    next(error);
  }
}

async function createDuty(req, res, next) {
  try {
    const { plotId, userId, dutyDate } = req.body || {};
    if (!toId(plotId) || !toId(userId)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Choose a plot and a resident.');
    }
    const dateProblem = checkDutyDate(dutyDate);
    if (dateProblem) {
      return sendError(res, 400, 'VALIDATION_ERROR', dateProblem);
    }

    // Rule 2 (checked first: it needs only our own table)
    if (await dutyService.findOpenDuty(Number(plotId), dutyDate)) {
      return sendError(res, 409, 'DUTY_EXISTS', 'This plot already has a watering duty on that day.');
    }

    // Rule 1: ask auth-service
    const plot = await authClient.findPlot(Number(plotId));
    if (!plot) {
      return sendError(res, 400, 'PLOT_NOT_FOUND', 'That plot does not exist.');
    }
    if (plot.status === 'maintenance') {
      return sendError(res, 409, 'PLOT_IN_MAINTENANCE', `Plot ${plot.label} is closed for maintenance.`);
    }
    const userProblem = await checkResident(Number(userId));
    if (userProblem) {
      return sendError(res, userProblem.status, userProblem.code, userProblem.message);
    }

    const duty = await dutyService.createDuty(Number(plotId), Number(userId), dutyDate);
    await auditService.addLog(req.user.id, 'duty.create', `${duty.userName} waters ${duty.plotLabel} on ${duty.dutyDate}`);
    res.status(201).json(duty);
  } catch (error) {
    if (error instanceof authClient.AuthServiceDown) {
      console.warn(error.message);
      return sendError(res, 503, 'AUTH_SERVICE_UNAVAILABLE', 'Cannot check the plot and resident right now. Please try again later.');
    }
    if (error.code === '23505') {   // the unique index caught two requests at the same moment
      return sendError(res, 409, 'DUTY_EXISTS', 'This plot already has a watering duty on that day.');
    }
    next(error);
  }
}

async function updateDuty(req, res, next) {
  try {
    const body = req.body || {};
    const changes = ['userId', 'dutyDate', 'status'].filter((field) => body[field] !== undefined);
    if (changes.length === 0) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Send a new resident, a new date or status "cancelled".');
    }
    if (body.userId !== undefined && !toId(body.userId)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Choose a resident.');
    }
    if (body.status !== undefined && body.status !== 'cancelled') {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Status can only be changed to "cancelled".');
    }
    if (body.dutyDate !== undefined) {
      const dateProblem = checkDutyDate(body.dutyDate);
      if (dateProblem) {
        return sendError(res, 400, 'VALIDATION_ERROR', dateProblem);
      }
    }

    const dutyId = toId(req.params.id);
    const duty = dutyId ? await dutyService.findDuty(dutyId) : null;
    if (!duty) {
      return sendError(res, 404, 'DUTY_NOT_FOUND', 'Duty not found.');
    }
    if (duty.status !== 'pending') {
      return sendError(res, 409, 'DUTY_CLOSED', `This duty is already ${duty.status}.`);
    }

    const newUserId = body.userId !== undefined ? Number(body.userId) : duty.userId;
    const newDate = body.dutyDate !== undefined ? body.dutyDate : duty.dutyDate;
    const newStatus = body.status || 'pending';

    if (newStatus === 'pending' && newDate !== duty.dutyDate
        && await dutyService.findOpenDuty(duty.plotId, newDate, duty.id)) {
      return sendError(res, 409, 'DUTY_EXISTS', 'This plot already has a watering duty on that day.');
    }
    if (newUserId !== duty.userId) {
      const userProblem = await checkResident(newUserId);
      if (userProblem) {
        return sendError(res, userProblem.status, userProblem.code, userProblem.message);
      }
    }

    const updated = await dutyService.updateDuty(duty.id, newUserId, newDate, newStatus);
    const action = newStatus === 'cancelled' ? 'duty.cancel' : 'duty.update';
    await auditService.addLog(req.user.id, action, `${updated.plotLabel} on ${updated.dutyDate}: ${updated.userName} (${updated.status})`);
    res.status(200).json(updated);
  } catch (error) {
    if (error instanceof authClient.AuthServiceDown) {
      console.warn(error.message);
      return sendError(res, 503, 'AUTH_SERVICE_UNAVAILABLE', 'Cannot check the resident right now. Please try again later.');
    }
    if (error.code === '23505') {
      return sendError(res, 409, 'DUTY_EXISTS', 'This plot already has a watering duty on that day.');
    }
    next(error);
  }
}

async function completeDuty(req, res, next) {
  try {
    const dutyId = toId(req.params.id);
    const duty = dutyId ? await dutyService.findDuty(dutyId) : null;

    // Rule 4: someone else's duty answers 404
    if (!duty || (req.user.role !== 'admin' && duty.userId !== req.user.id)) {
      return sendError(res, 404, 'DUTY_NOT_FOUND', 'Duty not found.');
    }
    // Rule 5
    if (duty.status === 'completed') {
      return sendError(res, 409, 'ALREADY_COMPLETED', 'This duty is already done.');
    }
    if (duty.status === 'cancelled') {
      return sendError(res, 409, 'DUTY_CANCELLED', 'This duty was cancelled.');
    }
    if (duty.dutyDate > todayText()) {
      return sendError(res, 409, 'DUTY_NOT_DUE', `This duty is on ${duty.dutyDate}. You can mark it done on that day.`);
    }

    const updated = await dutyService.completeDuty(duty.id);
    // The audit log records who completed each duty
    await auditService.addLog(req.user.id, 'duty.complete', `${updated.plotLabel} watered (duty of ${updated.dutyDate}, ${updated.userName})`);
    res.status(200).json(updated);
  } catch (error) {
    next(error);
  }
}

module.exports = { listDuties, getForecast, createDuty, updateDuty, completeDuty };
