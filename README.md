# Clinic Booking

Online appointment booking for a **fictitious medical practice**, built as a demo of the kind of system a small business can use: a public page where patients book a visit, and a panel where the practice manages its schedule.

> **Status:** in development. All names and data are made up.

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

## Data model

| Table            | What it holds                                                                 |
| ---------------- | ----------------------------------------------------------------------------- |
| `services`       | What the practice offers, with duration and price (whole cents, never floats) |
| `business_hours` | Weekly opening hours in local time; a day can have several shifts             |
| `time_off`       | Holidays and other closed periods                                             |
| `patients`       | Name, email and optional phone only: no clinical data is collected            |
| `appointments`   | Patient, service, start and end (UTC) and status (`pending` … `no_show`)      |

The rules live in the database, not only in the code: CHECK constraints reject invalid values, and an **exclusion constraint** ([`drizzle/0001_appointments_no_overlap.sql`](drizzle/0001_appointments_no_overlap.sql)) makes it impossible for two pending or confirmed appointments to overlap, even when two patients book the same slot at the same instant.

All times are stored as UTC instants (`timestamptz`) and shown in the clinic's time zone, `America/Mexico_City`.

`GET /api/health` returns `200` when the app can reach the database and `503` when it cannot.

## Deployment

Every push to `main` deploys to production on **Vercel** (Hobby). Pages are static; endpoints that need the database run as Vercel functions.

The database is **Neon** (free tier, `iad1`, next to Vercel's default function region), connected through Vercel's Storage integration with the variable prefix `DATABASE`. That creates `DATABASE_URL` (pooled connection, used by the app) and `DATABASE_URL_UNPOOLED` (direct connection, for migrations) in Production and Preview. Environment variables apply to new deployments only: after changing one, redeploy.

## Emails and the nightly job

Every email (confirmation, reminder, cancellation, change of time) is written to the `outbox_emails` table **in the same transaction** as the change that caused it (transactional outbox). In this demo nothing is actually sent: the staff panel shows the outbox as a simulated inbox, with private links masked. A real deployment would add a worker that hands pending rows to an email provider and sets `sent_at`.

Vercel Cron calls `GET /api/cron/nightly` once a day at 03:00 Mexico City time (`vercel.json`). It resets the demo data, removes expired sessions and queues tomorrow's reminders (at most one per appointment, enforced by a partial unique index). The endpoint only runs with `Authorization: Bearer <CRON_SECRET>`, which Vercel sends when the `CRON_SECRET` environment variable is set; without it, it refuses every request.

## Reports

`/panel/reportes` summarizes the last 4 or 8 weeks: appointments attended, estimated revenue, no-show and cancellation rates, appointments per week and the most requested services. PostgreSQL does the counting (`GROUP BY` with `FILTER` clauses, weeks cut with `date_trunc` in the clinic's time zone), so the page receives a few summary rows, not every appointment. The charts are plain HTML and CSS rendered on the server, with no chart library, and each one has a table view.

Revenue is an estimate: appointments do not store the price they were booked at, so it uses each service's current price. A real system would copy the price onto the appointment when it is booked.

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
| `npm run format`       | Formats every file with Prettier                                                               |
| `npm run format:check` | Fails if a file is not formatted (used in CI)                                                  |
