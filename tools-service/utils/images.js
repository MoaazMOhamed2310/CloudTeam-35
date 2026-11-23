// Check a damage photo (owner: Mayan)
// The type is decided from the first bytes of the file itself ("magic bytes"),
// never from the file name or the type the browser says, so a script renamed
// to photo.jpg is refused.
const MAX_PHOTO_BYTES = 1024 * 1024;   // 1 MB

function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { type: 'image/jpeg', ext: 'jpg' };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { type: 'image/png', ext: 'png' };
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { type: 'image/webp', ext: 'webp' };
  }
  return null;
}

// "data:image/png;base64,AAAA" or just "AAAA" -> Buffer, or null if it is not base64
function decodePhoto(text) {
  if (typeof text !== 'string' || text.length === 0) return null;
  const base64 = text.includes(',') ? text.slice(text.indexOf(',') + 1) : text;
  if (!/^[A-Za-z0-9+/=\s]+$/.test(base64)) return null;
  return Buffer.from(base64, 'base64');
}

module.exports = { MAX_PHOTO_BYTES, detectImageType, decodePhoto };
