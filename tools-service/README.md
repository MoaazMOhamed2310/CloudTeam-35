# tools-service (Mayan)

Shared tools, loans with due dates, overdue loans, tool bookings and late fines.

One of the three Community Garden backends. It has its own `package.json`, its own `.env` and its own Vercel project.

## Run it on your laptop

```
cd tools-service
npm install
copy .env.example .env      (then fill in the values)
npm run dev                 -> http://localhost:3001/api/health
```

Test the routes with `requests.http` (VS Code REST Client).

## Database

Run in Neon > SQL Editor: db/schema.sql then db/seed.sql (new database), or db/migration-reservations.sql and then db/migration-fines.sql (existing database).

## Deploy (from your own Vercel account)

```
cd tools-service
npx vercel            (first time: create a new project)
npx vercel --prod
```

Environment variables in Vercel: DATABASE_URL, JWT_SECRET (same as auth-service), CORS_ORIGINS, NODE_ENV=production.

`.vercelignore` keeps `.env` and `node_modules` out of the upload.
