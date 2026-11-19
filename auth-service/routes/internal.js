// Internal routes for other services (owner: Moaaz)
// GET /api/internal/plots/:id   -> { id, label, status }    used by duties-service before creating a duty
// GET /api/internal/users/:id   -> { id, name, role }       used by duties-service before giving a duty
// Protected by X-Internal-Key, not by a user token. They only return the fields the other service needs.
const express = require('express');
const plotService = require('../services/plotService');
const authService = require('../services/authService');
const requireInternalKey = require('../middleware/internalKey');
const { sendError, toId } = require('../utils/helpers');

const router = express.Router();

router.use(requireInternalKey);

router.get('/plots/:id', async (req, res, next) => {
  try {
    const plotId = toId(req.params.id);
    const plot = plotId ? await plotService.findPlot(plotId) : null;
    if (!plot) {
      return sendError(res, 404, 'PLOT_NOT_FOUND', 'Plot not found.');
    }
    res.status(200).json({ id: plot.id, label: plot.label, status: plot.status });
  } catch (error) {
    next(error);
  }
});

router.get('/users/:id', async (req, res, next) => {
  try {
    const userId = toId(req.params.id);
    const user = userId ? await authService.findUserById(userId) : null;
    if (!user) {
      return sendError(res, 404, 'USER_NOT_FOUND', 'User not found.');
    }
    res.status(200).json({ id: user.id, name: user.name, role: user.role });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
