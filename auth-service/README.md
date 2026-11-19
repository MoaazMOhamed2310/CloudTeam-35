# auth-service (Moaaz)

Sign in, register, users, plots and plot applications. Owns Cloudflare Turnstile and the internal routes that duties-service calls.

One of the three Community Garden backends. It has its own `package.json`, its own `.env` and its own Vercel project.

## Run it on your laptop

```
cd auth-service
npm install
copy .env.example .env      (then fill in the values)
npm run dev                 -> http://localhost:3000/api/health
```
Make an admin: `npm run create-admin -- admin@garden.test "Garden Admin" "a-long-password"`

Test the routes with `requests.http` (VS Code REST Client).

## Database

Run in Neon > SQL Editor: db/schema.sql then db/seed.sql (new database), or only db/migration-login-limit.sql (existing database).

## Deploy (from your own Vercel account)

```
cd auth-service
npx vercel            (first time: create a new project)
npx vercel --prod
```

Environment variables in Vercel: DATABASE_URL, JWT_SECRET, INTERNAL_API_KEY, TURNSTILE_SECRET_KEY (real key), CORS_ORIGINS, NODE_ENV=production.

`.vercelignore` keeps `.env` and `node_modules` out of the upload.
