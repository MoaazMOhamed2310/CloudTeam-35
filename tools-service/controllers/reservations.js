// Tool bookings (owner: Mayan)
// GET   /api/reservations              own bookings (resident) or all (admin)
// PATCH /api/reservations/:id/cancel   the person who booked it or an admin
// (Making a booking is POST /api/tools/:id/reservations, in controllers/tools.js)
const toolService = require('../services/toolService');
const auditService = require('../services/auditService');
const { sendError, toId } = require('../utils/helpers');

async function listReservations(req, res, next) {
  try {
    if (req.user.role === 'admin') {
      return res.status(200).json(await toolService.readAllReservations());
    }
    res.status(200).json(await toolService.readReservationsOfUser(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function cancelReservation(req, res, next) {
  try {
    const reservationId = toId(req.params.id);
    const reservation = reservationId ? await toolService.findReservation(reservationId) : null;

    // Someone else's booking answers 404, so its id does not leak
    if (!reservation || (req.user.role !== 'admin' && reservation.userId !== req.user.id)) {
      return sendError(res, 404, 'RESERVATION_NOT_FOUND', 'Booking not found.');
    }
    if (reservation.status !== 'active') {
      return sendError(res, 409, 'NOT_ACTIVE', `This booking is already ${reservation.status}.`);
    }

    const updated = await toolService.setReservationStatus(reservationId, 'cancelled');
    await auditService.addLog(req.user.id, 'reservation.cancel',
      `Cancelled booking of ${reservation.toolName} (${reservation.startDate} to ${reservation.endDate})`);
    res.status(200).json(updated);
  } catch (error) {
    next(error);
  }
}

module.exports = { listReservations, cancelReservation };
