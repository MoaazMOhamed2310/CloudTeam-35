// The addresses of the three backend services. This is the only file that changes between laptop and cloud (Lab 5).
// Each service has its own backend and its own Vercel deployment:
//   auth-service   (Moaaz)    /auth, /users, /plots, /applications
//   tools-service  (Mayan)    /tools, /loans, /reservations, /fines
//   duties-service (Mahmoud)  /duties, /audit-logs
const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);

const API_URLS = isLocal
  ? {
      auth: 'http://localhost:3000/api',
      tools: 'http://localhost:3001/api',
      duties: 'http://localhost:3002/api'
    }
  : {
      auth: 'https://YOUR-AUTH-SERVICE.vercel.app/api',
      tools: 'https://cloud-psi-five.vercel.app/api',
      duties: 'https://YOUR-DUTIES-SERVICE.vercel.app/api'
    };

// Which service answers which path
function apiBaseFor(path) {
  if (path.startsWith('/tools') || path.startsWith('/loans') || path.startsWith('/reservations') || path.startsWith('/fines')) {
    return API_URLS.tools;
  }
  if (path.startsWith('/duties') || path.startsWith('/audit-logs')) {
    return API_URLS.duties;
  }
  return API_URLS.auth;
}

// Turnstile site key (public). Locally we use Cloudflare's test key.
const TURNSTILE_SITE_KEY = isLocal
  ? '1x00000000000000000000AA'
  : '0x4AAAAAAGB7FIKOy_LX5MtM';
