import { createHash, randomBytes } from 'node:crypto';

/*
 * Secret links: the patient gets `/cita/<token>` and the database keeps only
 * the token's SHA-256 hash. A fast hash is enough here (passwords need a slow
 * one like bcrypt) because the token is 256 random bits: there is nothing to
 * guess or brute-force, the hash only stops a database leak from exposing
 * working links.
 */

/** A new random token (URL-safe text) and the hash to store. */
export function createManageToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A token from a URL is only looked up if it has the shape we generate. */
export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}
