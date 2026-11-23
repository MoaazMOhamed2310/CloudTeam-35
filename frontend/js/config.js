// The addresses of the three backend services. This is the only file that changes between laptop, Floci and cloud (Lab 5).
// Each service has its own backend and its own Vercel deployment:
//   auth-service   (Moaaz)    /auth, /users, /plots, /applications
//   tools-service  (Mayan)    /tools, /loans, /reservations, /fines, /damage-reports
//   duties-service (Mahmoud)  /duties, /audit-logs
const isLocal = ['localhost', '127.0.0.1'].includes(window.location.hostname);

// On the laptop each service runs either with "npm start" (ports 3000-3002) or on Floci
// (API Gateway + Lambda, port 4566). Each owner switches their own service here.
const ON_FLOCI = { auth: true, tools: true, duties: false };
const FLOCI_API = (name) => `http://localhost:4566/restapis/${name}/prod/_user_request_/api`;

const LOCAL_URLS = {
  auth: ON_FLOCI.auth ? FLOCI_API('garden-auth') : 'http://localhost:3000/api',
  tools: ON_FLOCI.tools ? FLOCI_API('garden-tools') : 'http://localhost:3001/api',
  duties: ON_FLOCI.duties ? FLOCI_API('garden-duties') : 'http://localhost:3002/api'
};

const API_URLS = isLocal
  ? LOCAL_URLS
  : {
      auth: 'https://garden-auth.vercel.app/api',
      tools: 'https://cloud-psi-five.vercel.app/api',
      duties: 'https://YOUR-DUTIES-SERVICE.vercel.app/api'
    };

// Which service answers which path
function apiBaseFor(path) {
  if (path.startsWith('/tools') || path.startsWith('/loans') || path.startsWith('/reservations') || path.startsWith('/fines') || path.startsWith('/damage-reports')) {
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
