import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { createManageToken, hashToken } from '../../lib/tokens';
import { db } from '../client';
import { sessions, staffUsers } from '../schema';

/** How long a login lasts. */
export const SESSION_HOURS = 8;
export const SESSION_COOKIE = 'pulso_session';

export async function findStaffByEmail(email: string) {
  const [user] = await db
    .select()
    .from(staffUsers)
    .where(eq(sql`lower(${staffUsers.email})`, email.toLowerCase()));
  return user;
}

/** Starts a session and returns the token for the cookie (only its hash is stored). */
export async function createSession(
  userId: number,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const { token, hash } = createManageToken();
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 60 * 60 * 1000);
  // Housekeeping on every login: expired sessions are useless rows.
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.insert(sessions).values({ id: hash, userId, expiresAt });
  return { token, expiresAt };
}

/** The staff user behind a cookie token, or null if unknown or expired. */
export async function findUserBySessionToken(token: string, now: Date) {
  const [row] = await db
    .select({ id: staffUsers.id, fullName: staffUsers.fullName, email: staffUsers.email })
    .from(sessions)
    .innerJoin(staffUsers, eq(staffUsers.id, sessions.userId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, now)));
  return row ?? null;
}

export async function deleteSession(token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}
