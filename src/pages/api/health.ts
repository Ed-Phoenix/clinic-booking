import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { db } from '../../db/client';

// Runs on every request (a Vercel function), never prerendered at build time.
export const prerender = false;

const headers = { 'Cache-Control': 'no-store' };

/**
 * Health check: confirms the app is up and can reach the database.
 * Returns 200 when both work and 503 when the database does not answer.
 */
export const GET: APIRoute = async () => {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ status: 'ok', database: 'ok' }, { headers });
  } catch (error) {
    console.error('Health check: database unreachable', error);
    return Response.json({ status: 'error', database: 'unreachable' }, { status: 503, headers });
  }
};
