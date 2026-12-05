import { timingSafeEqual } from 'node:crypto';
import type { APIRoute } from 'astro';
import { CRON_SECRET } from 'astro:env/server';
import { runNightlyJob } from '../../../db/jobs';

export const prerender = false;

/** Compares secrets in constant time, so response timing reveals nothing. */
function sameSecret(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Called by Vercel Cron once a day (see vercel.json). Vercel adds
 * `Authorization: Bearer <CRON_SECRET>`; anything else is refused, so nobody
 * can reset the demo by visiting this URL. Fails closed: without a configured
 * secret it never runs.
 */
export const GET: APIRoute = async ({ request, url }) => {
  const headers = { 'Cache-Control': 'no-store' };
  const auth = request.headers.get('authorization') ?? '';
  if (!CRON_SECRET || !sameSecret(auth, `Bearer ${CRON_SECRET}`)) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers });
  }

  // Development only: `?now=2026-12-06T09:00:00Z` simulates another night.
  // `import.meta.env.DEV` is false in production builds, so this is compiled out.
  const simulated = import.meta.env.DEV ? url.searchParams.get('now') : null;
  const result = await runNightlyJob(simulated ? new Date(simulated) : new Date());
  console.log('Nightly job done', result);
  return Response.json(result, { headers });
};
