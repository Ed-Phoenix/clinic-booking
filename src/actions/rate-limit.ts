import { createHash } from 'node:crypto';
import { ActionError, type ActionAPIContext } from 'astro:actions';
import { countHit } from '../db/queries/rate-limit';

/*
 * Rate limiting with fixed windows: each client gets a budget of attempts per
 * action and per window (e.g. 10 logins every 15 minutes); past it, the
 * action answers 429 until the next window starts. Attempts count whether
 * they succeed or not, which is what stops someone guessing passwords or
 * filling the agenda with fake appointments.
 */

const limits = {
  login: { max: 10, windowMinutes: 15 },
  book: { max: 10, windowMinutes: 60 },
  cancel: { max: 20, windowMinutes: 60 },
} as const;

export type LimitedAction = keyof typeof limits;

/** The client's IP. On Vercel it comes from `x-forwarded-for`, which Vercel's edge sets. */
function clientIp(context: ActionAPIContext): string {
  try {
    return context.clientAddress;
  } catch {
    return 'unknown'; // no address available (should not happen behind Vercel)
  }
}

export async function enforceRateLimit(
  context: ActionAPIContext,
  action: LimitedAction,
  now: Date = new Date(),
): Promise<void> {
  const { max, windowMinutes } = limits[action];
  const windowMs = windowMinutes * 60_000;
  const window = Math.floor(now.getTime() / windowMs);
  // Stored hashed, not as the IP itself. Rows expire with their window and
  // are wiped by the nightly reset.
  const ip = createHash('sha256').update(clientIp(context)).digest('hex').slice(0, 32);

  const hits = await countHit(`${action}:${ip}:${window}`, new Date((window + 1) * windowMs));
  if (hits > max) {
    throw new ActionError({
      code: 'TOO_MANY_REQUESTS',
      message: 'Demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.',
    });
  }
}
