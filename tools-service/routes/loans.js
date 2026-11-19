const express = require('express');
const loansController = require('../controllers/loans');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireLogin, loansController.listLoans);
router.get('/overdue', requireLogin, requireAdmin, loansController.listOverdue);
router.patch('/:id/return', requireLogin, loansController.returnTool);

module.exports = router;
