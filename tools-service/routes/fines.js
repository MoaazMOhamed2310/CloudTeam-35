const express = require('express');
const finesController = require('../controllers/fines');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireLogin, finesController.listFines);
router.patch('/:id/pay', requireLogin, requireAdmin, finesController.payFine);
router.patch('/:id/waive', requireLogin, requireAdmin, finesController.waiveFine);

module.exports = router;
