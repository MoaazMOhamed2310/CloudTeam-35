# Community Garden Plots: services, routes and threats

This file answers the Phase 1 feedback. Copy the tables into the report.

## 1. Three services, three deployments

Each member owns one backend. Each backend has its own folder, `package.json`, `.env` and its own Vercel project, deployed from that member's account.

| Service | Owner | Folder | Tables it owns | External API | Local port |
|---|---|---|---|---|---|
| auth-service | Moaaz | `auth-service/` | users, plots, applications, login_attempts | Cloudflare Turnstile | 3000 |
| tools-service | Mayan | `tools-service/` | tools, loans, reservations, fines | none | 3001 |
| duties-service | Mahmoud | `duties-service/` | duties, audit_logs | Open-Meteo | 3002 |

The frontend is one static site on Cloudflare Pages. `frontend/js/config.js` holds the three API addresses, and `apiBaseFor()` sends each request to the service that owns that path.

The three services share one Neon database, and each service writes only to its own tables. The one exception is `audit_logs`: every service may add rows (INSERT only), and only duties-service reads it.

```
                    Browser  (Cloudflare Pages: HTML, CSS, JS)
           ┌──────────────────┼──────────────────┐
           │ JWT              │ JWT              │ JWT
           ▼                  ▼                  ▼
   ┌───────────────┐  ┌───────────────┐  ┌────────────────┐
   │ auth-service  │  │ tools-service │  │ duties-service │
   │ Moaaz         │  │ Mayan         │  │ Mahmoud        │
   └──┬─────────┬──┘  └───────┬───────┘  └──┬──────────┬──┘
      │         ▲             │             │          │
      │         └─────────────┼─────────────┘          │
      │    X-Internal-Key: "does this plot / user exist?"
      ▼                       ▼                        ▼
 Cloudflare Turnstile    Neon Postgres (Frankfurt)     Open-Meteo
```

## 2. Calls between the services

| From | To | Why | How it is protected | If the other side is down |
|---|---|---|---|---|
| Browser | auth-service `POST /api/auth/login` | Get a login token (JWT, 2 h) | bcrypt, rate limit, generic error message | Nobody can sign in. Users who are already signed in keep working until their token expires. |
| Browser | tools-service, duties-service | Normal use | Each service checks the JWT itself with the shared `JWT_SECRET` (HS256 only). No call to auth-service is needed. | Only that part of the site stops. The dashboards show the rest and a warning (`loadListOrEmpty`). |
| duties-service | auth-service `GET /api/internal/plots/:id` | Check that the plot exists before creating a duty | `X-Internal-Key` header, compared in constant time; 5 s timeout; returns only id, label, status | Creating a duty answers 503. Listing and completing duties still work. |
| duties-service | auth-service `GET /api/internal/users/:id` | Check that the person is a resident before giving a duty | Same as above; returns only id, name, role (no email, no hash) | Same as above |
| auth-service | Cloudflare Turnstile `siteverify` | Bot check on register and on plot applications | Secret key only on the server; 5 s timeout | Register and apply answer 403 (fail closed) |
| duties-service | Open-Meteo forecast | Mark rainy watering days as optional | 5 s timeout, no key needed | Duties still load without rain info; the forecast route answers 502 |

## 3. Every function and its route

| Function | Method and route | Service | Who can use it |
|---|---|---|---|
| Register a resident account | `POST /api/auth/register` | auth | anyone + Turnstile |
| Sign in | `POST /api/auth/login` | auth | anyone (rate limited) |
| List residents (for duties) | `GET /api/users?role=resident` | auth | admin |
| List / filter plots | `GET /api/plots?status=` | auth | signed in |
| Change a plot's status | `PATCH /api/plots/:id/status` | auth | admin |
| List applications | `GET /api/applications` | auth | resident (own) / admin (all) |
| Apply for a plot | `POST /api/applications` | auth | resident + Turnstile |
| Approve and assign a plot | `PATCH /api/applications/:id/assign` | auth | admin |
| Reject an application | `PATCH /api/applications/:id/reject` | auth | admin |
| Withdraw own application | `PATCH /api/applications/:id/withdraw` | auth | resident (own) |
| Plot lookup for other services | `GET /api/internal/plots/:id` | auth | services only (X-Internal-Key) |
| User lookup for other services | `GET /api/internal/users/:id` | auth | services only (X-Internal-Key) |
| List tools with availability | `GET /api/tools` | tools | signed in |
| Add a tool | `POST /api/tools` | tools | admin |
| Edit a tool | `PATCH /api/tools/:id` | tools | admin |
| Borrow a tool (1-14 days) | `POST /api/tools/:id/checkout` | tools | resident |
| Report a borrowed tool as damaged | `POST /api/tools/:id/report` | tools | resident (borrower) |
| See booked dates of a tool | `GET /api/tools/:id/reservations` | tools | signed in |
| Book a tool for later | `POST /api/tools/:id/reservations` | tools | resident |
| List bookings | `GET /api/reservations` | tools | resident (own) / admin (all) |
| Cancel a booking | `PATCH /api/reservations/:id/cancel` | tools | owner / admin |
| List loans (due date, overdue, fine so far) | `GET /api/loans` | tools | resident (own) / admin (all) |
| List overdue loans | `GET /api/loans/overdue` | tools | admin |
| Return a tool (late return creates a fine) | `PATCH /api/loans/:id/return` | tools | borrower / admin |
| List fines and the fine rules | `GET /api/fines` | tools | resident (own) / admin (all) |
| Mark a fine as paid | `PATCH /api/fines/:id/pay` | tools | admin |
| Waive a fine with a reason | `PATCH /api/fines/:id/waive` | tools | admin |
| List watering duties (+ rain) | `GET /api/duties` | duties | resident (own) / admin (all) |
| 7-day forecast | `GET /api/duties/forecast?date=` | duties | signed in |
| Create a duty | `POST /api/duties` | duties | admin |
| Reassign or cancel a duty | `PATCH /api/duties/:id` | duties | admin |
| Mark a duty done | `PATCH /api/duties/:id/complete` | duties | assignee / admin |
| Read the audit log | `GET /api/audit-logs` | duties | admin |
| Health check (each service) | `GET /api/health` | all | anyone |

## 4. The new tools functions (Mayan)

Borrowing now has real rules, all checked on the server:

1. Every loan has a due date (1-14 days, default 7). After that date it is **overdue**.
2. A resident with an overdue tool cannot borrow or book anything until it is returned (`409 HAS_OVERDUE`).
3. A resident can hold at most 2 tools (`409 LOAN_LIMIT`) and 3 future bookings (`409 RESERVATION_LIMIT`).
4. **Bookings**: up to 7 days long, up to 30 days ahead. Two active bookings of one tool can never overlap (`409 RESERVATION_CONFLICT`). The check is: `start_date <= newEnd AND end_date >= newStart`.
5. A tool cannot be borrowed over someone else's booking (`409 TOOL_RESERVED`). Borrowing your own booking marks it `collected`.
6. A tool that is on loan cannot be booked to start before its due date.
7. Admins see overdue loans and all bookings, and can cancel a booking.
8. **Late fines**: every day late costs 10 EGP, up to 300 EGP per loan. While a tool is still out, the fine so far is shown and grows each day. When it comes back late, an **unpaid** fine is saved (one per loan, enforced by a UNIQUE key).
9. A resident with an **unpaid fine** cannot borrow or book (`409 UNPAID_FINE`) until an admin marks it **paid**. An admin can also **waive** a fine, but must give a reason. Every fine, payment and waiver goes to the audit log.
10. **Countdown timer**: the dashboard, My loans and the admin overdue table show a live timer to the end of the due day ("2d 05h 12m 30s left"). It turns orange in the last 24 hours and red with "Overdue by …" after that. Dates use Cairo time, so the timer and the server agree.

## 5. Threats specific to this app

The general threats (SQL injection, XSS, stolen secrets, and so on) stay in the report. These are specific to Community Garden Plots:

| # | Threat | Where | Control in the code |
|---|---|---|---|
| T1 | **Bots create fake resident accounts** to flood plot applications | `POST /api/auth/register` | **Cloudflare Turnstile**, verified on the server (`middleware/turnstile.js`); the token works once; the secret is only in Vercel |
| T2 | **A bot or script sends hundreds of plot applications** | `POST /api/applications` | **Turnstile** on every application + one active application per season (409) |
| T3 | **Password guessing on the admin account** | `POST /api/auth/login` | **Rate limit**: 5 failures per email or 20 per IP in 15 min → 429, stored in the database so it works across Vercel instances; same error for wrong email and wrong password; `login.blocked` in the audit log |
| T4 | **A resident reads or withdraws another resident's application** (IDOR) | `/api/applications/:id/withdraw` | Ownership check; someone else's record answers 404, not 403, so ids don't leak |
| T5 | **A resident makes himself admin** | register / token | Role is never read from the request; the token is signed (HS256 only, `alg: none` rejected); role checks on every admin route |
| T6 | **One resident hoards the shared tools** | checkout / reservations | Max 2 loans, max 3 bookings, 7-day bookings, overdue users blocked |
| T6b | **Residents keep tools late** and ignore the rules | loans / fines | Daily fine (capped), unpaid fine blocks borrowing and booking; only an admin can mark paid or waive, and a waiver needs a reason that is logged |
| T6c | **A resident clears their own fine** | `PATCH /api/fines/:id/pay` | Admin only (403 for residents); a fine can be settled once (409) |
| T7 | **Double booking**, or borrowing a tool someone else booked | reservations / checkout | Overlap check on the server for every booking and checkout |
| T8 | **Someone else reports a tool as damaged** to take it out of use | `POST /api/tools/:id/report` | Only the current borrower can report (403) |
| T9 | **A resident completes another resident's watering duty** | `PATCH /api/duties/:id/complete` | Only the assignee or an admin; others get 404 |
| T10 | **A user calls the internal service routes** to read users | `/api/internal/*` | Needs `X-Internal-Key` (32+ chars, constant-time compare); a user token is not enough; returns minimal fields |
| T11 | **One service goes down and takes the whole site with it** | all | Separate deployments; tokens are checked locally; the dashboards load each service separately; duties answer 503 only for creation |
| T12 | **Open-Meteo is slow or returns nothing** | duties | 5 s timeout; duties still load; forecast route answers 502 |
| T13 | **Secrets leak through a deployment** (this happened once with `.env`) | Vercel CLI | `.vercelignore` in every service; secrets only in Vercel environment variables; the affected deployment was deleted |

## 6. Who leads which external API

| External API | Used by | Lead |
|---|---|---|
| Cloudflare Turnstile | auth-service | Moaaz |
| Open-Meteo | duties-service | Mahmoud |
