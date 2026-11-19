// Service-to-service calls (owner: Moaaz)
// /api/internal/* is only for our other backends (duties-service), never for the browser.
// The caller must send the shared secret in the X-Internal-Key header.
const crypto = require('crypto');
const { sendError } = require('../utils/helpers');

function requireInternalKey(req, res, next) {
  const expected = process.env.INTERNAL_API_KEY || '';
  const given = req.get('X-Internal-Key') || '';

  // timingSafeEqual compares in constant time, so the key cannot be guessed letter by letter
  const ok = expected.length >= 32
    && given.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));

  if (!ok) {
    return sendError(res, 403, 'FORBIDDEN', 'This route is only for other garden services.');
  }
  next();
}

module.exports = requireInternalKey;
