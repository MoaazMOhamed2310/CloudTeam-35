const express = require('express');
const damageReportsController = require('../controllers/damageReports');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireLogin, damageReportsController.listReports);
router.get('/:id/photo', requireLogin, damageReportsController.getPhoto);

module.exports = router;
