// Damage reports and their photos (owner: Mayan)
// GET /api/damage-reports             own reports (resident) or all (admin)
// GET /api/damage-reports/:id/photo   { contentType, data }  the reporter or an admin
// The photo is read from the private S3 bucket and sent through the API, so it is
// never public and the same login and ownership checks apply.
const toolService = require('../services/toolService');
const photoStore = require('../services/photoStore');
const { sendError, toId } = require('../utils/helpers');

// Never send the S3 key to the browser
function withoutKey(report) {
  const { photoKey, ...rest } = report;
  return rest;
}

async function listReports(req, res, next) {
  try {
    const reports = await toolService.readAllDamageReports();
    const visible = req.user.role === 'admin'
      ? reports
      : reports.filter((report) => report.userId === req.user.id);
    res.status(200).json(visible.map(withoutKey));
  } catch (error) {
    next(error);
  }
}

async function getPhoto(req, res, next) {
  try {
    const reportId = toId(req.params.id);
    const report = reportId ? await toolService.findDamageReport(reportId) : null;

    // Someone else's report answers 404, so its id does not leak
    if (!report || (req.user.role !== 'admin' && report.userId !== req.user.id)) {
      return sendError(res, 404, 'REPORT_NOT_FOUND', 'Damage report not found.');
    }
    if (!report.photoKey) {
      return sendError(res, 404, 'NO_PHOTO', 'This report has no photo.');
    }
    if (!photoStore.isEnabled()) {
      return sendError(res, 503, 'PHOTOS_UNAVAILABLE', 'Photos are not available on this server.');
    }

    res.status(200).json(await photoStore.readPhoto(report.photoKey));
  } catch (error) {
    // The report is in Neon but the file is not in this S3 bucket (e.g. uploaded on another laptop's Floci)
    if (error.name === 'NoSuchKey' || error.name === 'NotFound') {
      return sendError(res, 404, 'PHOTO_MISSING', 'The photo file is not in storage.');
    }
    next(error);
  }
}

module.exports = { listReports, getPhoto };
