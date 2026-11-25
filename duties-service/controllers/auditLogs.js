// Audit log (owner: Mahmoud)
// GET /api/audit-logs            newest 300 rows                      (admin)
// GET /api/audit-logs?action=    only actions that start with it, e.g. "duty" or "login"
const auditService = require('../services/auditService');
const { sendError } = require('../utils/helpers');

async function listLogs(req, res, next) {
  try {
    const { action } = req.query;
    if (action !== undefined && !/^[a-z][a-z.]{0,29}$/.test(action)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Action filter must be lowercase letters and dots, like "duty" or "login.failed".');
    }
    res.status(200).json(await auditService.readLogs(action));
  } catch (error) {
    next(error);
  }
}

module.exports = { listLogs };
