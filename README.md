# Clinic Booking

Online appointment booking for a **fictitious medical practice**, built as a demo of the kind of system a small business can use: a public page where patients book a visit, and a panel where the practice manages its schedule.

**Live demo:** https://clinic-booking-theta-three.vercel.app. The staff panel's demo account is shown on its login page. Every name and piece of data is made up, and the demo resets every night.

![The clinic's public page: "Tu consulta médica, agendada en un minuto", with today's opening status and a button to see free times](docs/screenshots/home.png)

## What it does

**For patients**

- Pick a service, a day and a free time, and book with a name and an email. No account needed.
- Get a confirmation with a private link to check or cancel the appointment.

**For the practice**

- Agenda by day or week. Confirm appointments, mark them attended or missed, and reschedule.
- Patients with their visit history.
- Services, prices, opening hours and closed days, all editable.
- Reports: appointments per week, most requested services, no-show and cancellation rates, estimated revenue.
- Confirmation, cancellation and day-before reminder emails (shown in a simulated inbox).

| Booking (desktop)                                                                               | Booking (phone)                                                                           |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ![Day and time picker with the appointment summary beside it](docs/screenshots/booking.png)     | ![The same picker on a phone, days in a sideways row](docs/screenshots/booking-phone.png) |
| ![Confirmation page with the appointment details and status](docs/screenshots/confirmation.png) | ![Staff agenda for a week, appointments colored by status](docs/screenshots/agenda.png)   |
| ![Reports page with summary figures and two charts](docs/screenshots/reports.png)               | ![Simulated inbox with a confirmation email opened](docs/screenshots/inbox.png)           |

## Stack

- [Astro](https://astro.build) with server endpoints, deployed as Vercel functions
- [Tailwind CSS](https://tailwindcss.com)
- PostgreSQL with [Drizzle ORM](https://orm.drizzle.team): [Neon](https://neon.tech) in production, Docker locally

## Run it locally

Requirements: Node.js 22.23.4 or newer, and Docker.

```sh
npm install
cp .env.example .env
docker compose up -d   # local PostgreSQL on port 5433
npm run db:migrate     # create the tables
npm run db:seed        # fill them with demo data
npm run dev            # http://localhost:4321
```

For the end-to-end tests, install the browser once with `npx playwright install chromium`.

## Data model

| Table            | What it holds                                                                 |
| ---------------- | ----------------------------------------------------------------------------- |
| `services`       | What the practice offers, with duration and price (whole cents, never floats) |
| `business_hours` | Weekly opening hours in local time; a day can have several shifts             |
| `time_off`       | Holidays and other closed periods                                             |
| `patients`       | Name, email and optional phone only: no clinical data is collected            |
| `appointments`   | Patient, service, start and end (UTC) and status (`pending` … `no_show`)      |
| `staff_users`    | Panel accounts, with scrypt password hashes                                   |
| `sessions`       | Logged-in sessions, stored as hashes of the cookie's token                    |
| `outbox_emails`  | Every email the system decided to send (see below)                            |
| `rate_limits`    | Request counters per client and time window (see Security)                    |

The rules live in the database, not only in the code: CHECK constraints reject invalid values, and an **exclusion constraint** ([`drizzle/0001_appointments_no_overlap.sql`](drizzle/0001_appointments_no_overlap.sql)) makes it impossible for two pending or confirmed appointments to overlap, even when two patients book the same slot at the same instant.

All times are stored as UTC instants (`timestamptz`) and shown in the clinic's time zone, `America/Mexico_City`.

`GET /api/health` returns `200` when the app can reach the database and `503` when it cannot.

## Deployment

Every push to `main` deploys to production on **Vercel** (Hobby). Pages render on the server as Vercel functions; the public home page is cached by Vercel's CDN for a minute, while booking and panel pages are never cached. On production deploys the build applies pending migrations first.

The database is **Neon** (free tier, `iad1`, next to Vercel's default function region), connected through Vercel's Storage integration with the variable prefix `DATABASE`. That creates `DATABASE_URL` (pooled connection, used by the app) and `DATABASE_URL_UNPOOLED` (direct connection, for migrations) in Production and Preview. Environment variables apply to new deployments only: after changing one, redeploy.

## Emails and the nightly job

Every email (confirmation, reminder, cancellation, change of time) is written to the `outbox_emails` table **in the same transaction** as the change that caused it (transactional outbox). In this demo nothing is actually sent: the staff panel shows the outbox as a simulated inbox, with private links masked. A real deployment would add a worker that hands pending rows to an email provider and sets `sent_at`.

Vercel Cron calls `GET /api/cron/nightly` once a day at 03:00 Mexico City time (`vercel.json`). It resets the demo data, removes expired sessions and queues tomorrow's reminders (at most one per appointment, enforced by a partial unique index). The endpoint only runs with `Authorization: Bearer <CRON_SECRET>`, which Vercel sends when the `CRON_SECRET` environment variable is set; without it, it refuses every request.

## Reports

`/panel/reportes` summarizes the last 4 or 8 weeks: appointments attended, estimated revenue, no-show and cancellation rates, appointments per week and the most requested services. PostgreSQL does the counting (`GROUP BY` with `FILTER` clauses, weeks cut with `date_trunc` in the clinic's time zone), so the page receives a few summary rows, not every appointment. The charts are plain HTML and CSS rendered on the server, with no chart library, and each one has a table view.

Revenue is an estimate: appointments do not store the price they were booked at, so it uses each service's current price. A real system would copy the price onto the appointment when it is booked.

## Security

- **Double bookings are impossible**, enforced by the database (see the data model). Slots are recomputed on the server when a booking arrives; the browser's choice is never trusted.
- **Private appointment links** carry a 256-bit random token; the database stores only its SHA-256, and the page sends no `Referer`.
- **Staff passwords** are hashed with scrypt; sessions are random tokens in an `HttpOnly`, `SameSite=Lax`, `Secure` cookie, stored hashed. Every panel action checks the session again, not only the middleware.
- **CSRF**: Astro rejects form posts from other origins.
- **Rate limiting**: login (10 attempts per 15 minutes), booking (10 per hour) and cancellation (20 per hour) per client. The counters live in PostgreSQL (`rate_limits`), because Vercel runs many short-lived instances and a counter in memory would be neither shared nor kept. One atomic `INSERT … ON CONFLICT DO UPDATE` per request, so simultaneous requests cannot slip past. Only a hash of the IP is stored.

## Tests

- **Unit tests** (Vitest, `npm test`): free-slot calculation (opening hours, breaks, minimum notice, half-open overlaps, closed days), time zone conversions, the appointment lifecycle, tokens, passwords and formatting.
- **End-to-end tests** (Playwright, `npm run test:e2e`): a patient books and cancels; the server validates the form even with browser checks turned off; two patients race for the same slot and only one gets it; a booking reaches the clinic inbox; the panel requires a login; the booking page never scrolls sideways on a phone.
- **Accessibility**: every public and panel page is checked with axe-core against WCAG 2.1 A and AA in the end-to-end run.

CI runs formatting, type checks, unit tests and the build on every push, and the end-to-end tests against a PostgreSQL service container.

Lighthouse on the production site (mobile): 99–100 performance, 100 accessibility and 100 best practices. SEO scores lower on purpose: the demo is marked `noindex` so a fictitious clinic never shows up in search results.

## Scripts

| Command                | What it does                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run dev`          | Dev server with hot reload                                                                     |
| `npm run build`        | Production build; on Vercel production it first applies migrations and seeds an empty database |
| `npm run db:generate`  | Writes a SQL migration from changes in `src/db/schema.ts`                                      |
| `npm run db:migrate`   | Applies pending migrations                                                                     |
| `npm run db:seed`      | Replaces all data with the demo data                                                           |
| `npm run db:studio`    | Opens Drizzle Studio to browse the database                                                    |
| `npm run check`        | Type-checks `.astro` and `.ts` files                                                           |
| `npm test`             | Runs the unit tests                                                                            |
| `npm run test:e2e`     | Reseeds the database and runs the Playwright tests (starts the dev server if needed)           |
| `npm run screenshots`  | Retakes the README screenshots from a running dev server                                       |
| `npm run format`       | Formats every file with Prettier                                                               |
| `npm run format:check` | Fails if a file is not formatted (used in CI)                                                  |
