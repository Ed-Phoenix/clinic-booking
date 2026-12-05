import { DATABASE_URL } from 'astro:env/server';
import { createDb } from './create-db';

/*
 * The app's database client. On Vercel every function instance runs this
 * module once and reuses the pool across requests, so a small pool is enough;
 * Neon's pooled connection string handles many instances at once.
 */
export const { db } = createDb(DATABASE_URL);
