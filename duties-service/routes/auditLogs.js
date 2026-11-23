const express = require('express');
const auditLogsController = require('../controllers/auditLogs');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireLogin, requireAdmin, auditLogsController.listLogs);

module.exports = router;
