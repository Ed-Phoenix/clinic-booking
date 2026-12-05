import { DATABASE_URL } from 'astro:env/server';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

/*
 * One connection pool per server instance. On Vercel every function instance
 * runs this module once and reuses the pool across requests, so a small `max`
 * is enough; Neon's pooled connection string handles many instances at once.
 */
const pool = new Pool({ connectionString: DATABASE_URL, max: 5 });

/** Typed query builder over the pool. Tables are added in `schema.ts`. */
export const db = drizzle({ client: pool });
