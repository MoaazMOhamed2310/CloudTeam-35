// Late-return fines (owner: Mayan)
// GET   /api/fines              own fines (resident) or all (admin)
// PATCH /api/fines/:id/pay      the resident paid the committee           (admin)
// PATCH /api/fines/:id/waive    { reason }  cancel the fine with a reason  (admin)
// Fines are created by PATCH /api/loans/:id/return when a tool comes back late.
const toolService = require('../services/toolService');
const auditService = require('../services/auditService');
const { sendError, checkText, toId } = require('../utils/helpers');
const { FINE_PER_DAY, MAX_FINE, CURRENCY } = require('../utils/fines');

async function listFines(req, res, next) {
  try {
    const fines = req.user.role === 'admin'
      ? await toolService.readAllFines()
      : await toolService.readFinesOfUser(req.user.id);
    res.status(200).json({ rules: { perDay: FINE_PER_DAY, max: MAX_FINE, currency: CURRENCY }, fines });
  } catch (error) {
    next(error);
  }
}

// Shared by pay and waive: the fine must exist and still be unpaid
async function findUnpaidFine(req, res) {
  const fineId = toId(req.params.id);
  const fine = fineId ? await toolService.findFine(fineId) : null;
  if (!fine) {
    sendError(res, 404, 'FINE_NOT_FOUND', 'Fine not found.');
    return null;
  }
  if (fine.status !== 'unpaid') {
    sendError(res, 409, 'NOT_UNPAID', `This fine is already ${fine.status}.`);
    return null;
  }
  return fine;
}

async function payFine(req, res, next) {
  try {
    const fine = await findUnpaidFine(req, res);
    if (!fine) return;

    const updated = await toolService.settleFine(fine.id, 'paid', `Paid to ${req.user.name}`);
    await auditService.addLog(req.user.id, 'fine.pay', `${fine.userName} paid ${fine.amount} EGP (${fine.toolName})`);
    res.status(200).json(updated);
  } catch (error) {
    next(error);
  }
}

async function waiveFine(req, res, next) {
  try {
    const reason = req.body?.reason;
    const problem = checkText(reason, 'Reason', 3, 200);
    if (problem) {
      return sendError(res, 400, 'VALIDATION_ERROR', problem);
    }

    const fine = await findUnpaidFine(req, res);
    if (!fine) return;

    const updated = await toolService.settleFine(fine.id, 'waived', reason.trim());
    await auditService.addLog(req.user.id, 'fine.waive', `Waived ${fine.amount} EGP for ${fine.userName}: ${reason.trim()}`);
    res.status(200).json(updated);
  } catch (error) {
    next(error);
  }
}

module.exports = { listFines, payFine, waiveFine };
