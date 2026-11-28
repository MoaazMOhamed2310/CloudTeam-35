# Community Garden Plots (Team 35)

Cloud Computing and Cloud Security (26CSCN29H).

A web app for a community garden. Residents apply for plots, borrow and book shared tools, and do watering duties. The garden committee (admin) assigns plots, manages tools and fines, plans duties and reads the audit log.

The app has one frontend and three backend services. Each student owns one service.

| Service | Owner | Port | What it does | External API | AWS on Floci |
|---|---|---|---|---|---|
| `auth-service` | Moaaz | 3000 | Accounts, sign-in (JWT), plots, plot applications, internal API | Cloudflare Turnstile | Lambda, API Gateway, Secrets Manager, CloudWatch logs |
| `tools-service` | Mayan | 3001 | Tools, loans, bookings, late fines, damage reports with photos | none | Lambda, API Gateway, Secrets Manager, S3 |
| `duties-service` | Mahmoud | 3002 | Watering duties, 7-day forecast, audit log | Open-Meteo | Lambda, API Gateway, Secrets Manager, CloudWatch alarm |

All three services use one Neon Postgres database. Each service writes only to its own tables.

## Try the deployed app

| Part | URL |
|---|---|
| Website | https://cloudteam35.pages.dev |
| auth-service | https://garden-auth.vercel.app/api/health |
| tools-service | https://cloud-psi-five.vercel.app/api/health |
| duties-service | https://garden-duties.vercel.app/api/health |

Register a new account on the website to try the resident side. Admin login details are given to the examiner privately (they are not in this repository).

## Folder structure

```
auth-service/     backend (Moaaz)    - server.js, routes, controllers, services, db/, lambda.js, deploy-floci.ps1
tools-service/    backend (Mayan)    - same layout
duties-service/   backend (Mahmoud)  - same layout
frontend/         static website     - js/config.js chooses which backend to call
floci/            compose.yaml for Floci (local AWS on port 4566)
docs/             services, routes and threats
```

## What you need

- Node.js 20 or newer
- A Postgres database (we use Neon; any Postgres 14+ works)
- For the AWS part: Docker Desktop, AWS CLI v2, Windows PowerShell

## Environment variables

Every service has a `.env.example`. Copy it to `.env` and fill in the values. **Real values are never committed.**

```
cd auth-service
copy .env.example .env
```

| Variable | auth | tools | duties | What to put |
|---|:-:|:-:|:-:|---|
| `PORT` | 3000 | 3001 | 3002 | Local port |
| `NODE_ENV` | x | x | x | `development` locally, `production` when deployed |
| `DATABASE_URL` | x | x | x | Postgres connection string, e.g. `postgresql://USER:PASSWORD@HOST/DB?sslmode=require` |
| `JWT_SECRET` | x | x | x | Long random string. **Must be the same in all three services** |
| `CORS_ORIGINS` | x | x | x | Frontend addresses, comma separated, no trailing slash, e.g. `http://127.0.0.1:5500,http://localhost:8080` |
| `INTERNAL_API_KEY` | x |  | x | Random string, 32+ characters. **Must be the same in auth and duties** |
| `TURNSTILE_SECRET_KEY` | x |  |  | Cloudflare Turnstile secret. For local testing use Cloudflare's test secret `1x0000000000000000000000000000000AA` |
| `PHOTO_BUCKET` |  | x |  | S3 bucket for damage photos, `garden-damage-photos` (only on Floci; leave empty elsewhere) |
| `AUTH_SERVICE_URL` |  |  | x | auth-service address **ending in `/api`**, e.g. `http://localhost:3000/api` |
| `GARDEN_LATITUDE`, `GARDEN_LONGITUDE` |  |  | x | Garden location for the forecast (default Cairo: `30.0444`, `31.2357`) |

Make a random secret with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Run it on one computer

1. **Database.** In a new, empty Postgres database (Neon: SQL Editor) run these files, in this order:
   `auth-service/db/schema.sql`, `auth-service/db/seed.sql` (12 sample plots),
   `tools-service/db/schema.sql`, `tools-service/db/seed.sql` (8 sample tools),
   `duties-service/db/schema.sql`.
   The `migration-*.sql` files are only for upgrading an older database; a new database does not need them.
2. **Start the three services**, each in its own terminal:
   ```
   cd auth-service   && npm install && npm run dev
   cd tools-service  && npm install && npm run dev
   cd duties-service && npm install && npm run dev
   ```
   Check `http://localhost:3000/api/health`, `:3001/api/health`, `:3002/api/health`.
3. **Make an admin** (admins cannot sign up on the website):
   ```
   cd auth-service
   npm run create-admin -- admin@example.com "Admin" "a-strong-password"
   ```
4. **Open the website.** In `frontend/js/config.js` set
   `const ON_FLOCI = { auth: false, tools: false, duties: false };`
   then open `frontend/login.html` with VS Code Live Server (`http://127.0.0.1:5500`).
   Locally the Turnstile test site key is used, so the bot check always passes.

## Run it on Floci (local AWS)

1. Start Docker Desktop, then Floci:
   ```
   cd floci
   docker compose up -d
   ```
2. Point the AWS CLI at Floci (once):
   ```
   aws configure set aws_access_key_id test
   aws configure set aws_secret_access_key test
   aws configure set region us-east-1
   aws configure set endpoint_url http://localhost:4566
   ```
3. Fill in each service's `.env` (above), then deploy **auth first**:
   ```
   cd auth-service   && npm install && npm run deploy:floci
   cd tools-service  && npm install && npm run deploy:floci
   cd duties-service && npm install && npm run deploy:floci
   ```
   Each script stores the secrets in Secrets Manager, creates an IAM role, zips the code without `.env`, creates the Lambda and its API Gateway, and ends with a health check.
4. In `frontend/js/config.js` set `const ON_FLOCI = { auth: true, tools: true, duties: true };` and open the site with Live Server.

Useful commands:

```
aws logs tail /aws/lambda/garden-auth --since 10m
aws cloudwatch describe-alarms --query "MetricAlarms[].[AlarmName,StateValue]" --output table
aws s3 ls s3://garden-damage-photos --recursive
```

Floci dashboard: http://localhost:4566/_floci/ui

## Security notes

- No real secret is in this repository: `.env`, `build/` and `node_modules/` are git-ignored, and `.vercelignore` keeps `.env` out of Vercel uploads.
- On Floci, secrets live in AWS Secrets Manager; on Vercel, in project environment variables.
- The Turnstile **site key** in `frontend/js/config.js` is public by design; the **secret key** is only on the server.
