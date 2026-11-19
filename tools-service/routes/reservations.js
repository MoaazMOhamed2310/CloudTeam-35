const express = require('express');
const reservationsController = require('../controllers/reservations');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

router.get('/', requireLogin, reservationsController.listReservations);
router.patch('/:id/cancel', requireLogin, reservationsController.cancelReservation);

module.exports = router;
