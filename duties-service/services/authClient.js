// Calls to auth-service (owner: Mahmoud)
// Plots and users belong to auth-service (Moaaz). Before giving someone a duty we ask it:
//   GET /api/internal/plots/:id   -> { id, label, status }
//   GET /api/internal/users/:id   -> { id, name, role }
// The call carries the shared secret in X-Internal-Key. A user's login token is NOT enough there.
// 5 second timeout. If auth-service is down, the caller answers 503 (only creating/reassigning stops).

const TIMEOUT_MS = 5000;

class AuthServiceDown extends Error {}

async function lookup(path) {
  const base = process.env.AUTH_SERVICE_URL || 'http://localhost:3000/api';
  let response;
  try {
    response = await fetch(`${base}/internal/${path}`, {
      headers: { 'X-Internal-Key': process.env.INTERNAL_API_KEY || '' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (error) {
    throw new AuthServiceDown(`auth-service did not answer: ${error.message}`);
  }

  if (response.status === 404) {
    return null;   // the plot or user does not exist
  }
  if (!response.ok) {
    // 403 here usually means INTERNAL_API_KEY is different in the two services
    throw new AuthServiceDown(`auth-service answered ${response.status}`);
  }
  return response.json();
}

function findPlot(plotId) {
  return lookup(`plots/${plotId}`);
}

function findUser(userId) {
  return lookup(`users/${userId}`);
}

module.exports = { findPlot, findUser, AuthServiceDown };
