# duties-service (Mahmoud)

Watering duties, the 7-day Open-Meteo forecast and the audit log.

One of the three Community Garden backends. It has its own `package.json`, its own `.env` and its own Vercel project.

## Run it on your laptop

```
cd duties-service
npm install
copy .env.example .env      (then fill in the values)
npm run dev                 -> http://localhost:3002/api/health
```

auth-service must run as well (port 3000): sign-in happens there, and this service asks it whether a plot and a resident exist before creating a duty.

Test the routes with `requests.http` (VS Code REST Client).

## Database

Run in Neon > SQL Editor: `db/schema.sql` (after auth-service's schema). It is safe to run again.

## How it talks to the other services

| Call | Why | Protection | If it fails |
|---|---|---|---|
| Browser → `GET/POST/PATCH /api/duties` | normal use | JWT checked here with the shared `JWT_SECRET` | – |
| duties-service → auth-service `/api/internal/plots/:id`, `/api/internal/users/:id` | check the plot and the resident before a duty is created or reassigned | `X-Internal-Key` (same `INTERNAL_API_KEY` in both services), 5 s timeout | creating / reassigning answers 503; listing and completing still work |
| duties-service → Open-Meteo | rain forecast (rainy day = watering optional) | no key needed, 5 s timeout, 30 min cache | duties still load without rain info; `/forecast` answers 502 |

## Deploy (from your own Vercel account)

```
cd duties-service
npx vercel            (first time: create a new project)
npx vercel --prod
```

Environment variables in Vercel: DATABASE_URL, JWT_SECRET (same as auth-service), INTERNAL_API_KEY (same as auth-service), AUTH_SERVICE_URL=https://garden-auth.vercel.app/api, CORS_ORIGINS, NODE_ENV=production.

Then put the Vercel address in `frontend/js/config.js` and `frontend/_headers` (replace `YOUR-DUTIES-SERVICE`).

`.vercelignore` keeps `.env` and `node_modules` out of the upload.
