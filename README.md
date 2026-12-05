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
docker compose up -d   # local PostgreSQL
npm run dev            # http://localhost:4321
```

`GET /api/health` returns `200` when the app can reach the database and `503` when it cannot.

## Deployment

Every push to `main` deploys to production on **Vercel** (Hobby). Pages are static; endpoints that need the database run as Vercel functions.

The database is **Neon** (free tier, `iad1`, next to Vercel's default function region), connected through Vercel's Storage integration with the variable prefix `DATABASE`. That creates `DATABASE_URL` (pooled connection, used by the app) and `DATABASE_URL_UNPOOLED` (direct connection, for migrations) in Production and Preview. Environment variables apply to new deployments only: after changing one, redeploy.

## Scripts

| Command                | What it does                                  |
| ---------------------- | --------------------------------------------- |
| `npm run dev`          | Dev server with hot reload                    |
| `npm run build`        | Production build for Vercel                   |
| `npm run check`        | Type-checks `.astro` and `.ts` files          |
| `npm run format`       | Formats every file with Prettier              |
| `npm run format:check` | Fails if a file is not formatted (used in CI) |
