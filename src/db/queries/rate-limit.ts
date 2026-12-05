import { sql } from 'drizzle-orm';
import { db } from '../client';

/**
 * Counts one more request for `key` and returns the total so far. A single
 * INSERT … ON CONFLICT DO UPDATE is atomic, so two requests at the same
 * instant both count: there is no read-then-write gap to slip through.
 */
export async function countHit(key: string, expiresAt: Date): Promise<number> {
  const result = await db.execute<{ hits: number }>(sql`
    insert into rate_limits (key, hits, expires_at)
    values (${key}, 1, ${expiresAt})
    on conflict (key) do update set hits = rate_limits.hits + 1
    returning hits
  `);
  return Number(result.rows[0]?.hits ?? 0);
}
