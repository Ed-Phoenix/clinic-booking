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
