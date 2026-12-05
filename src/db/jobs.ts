import { lt } from 'drizzle-orm';
import { clinic } from '../config/clinic';
import { reminderEmail } from '../lib/emails';
import { addDays, todayIn, zonedTimeToUtc } from '../lib/time';
import { db } from './client';
import { queueReminders } from './queries/outbox';
import { sessions } from './schema';
import { seedDemoData } from './seed';

/* Scheduled work, run by the nightly cron endpoint (and on demand from the panel). */

/** Queues a reminder for every active appointment of tomorrow (clinic time). */
export async function queueTomorrowReminders(now: Date = new Date()): Promise<number> {
  const { timeZone } = clinic;
  const tomorrow = addDays(todayIn(timeZone, now), 1);
  return queueReminders(
    zonedTimeToUtc(tomorrow, '00:00', timeZone),
    zonedTimeToUtc(addDays(tomorrow, 1), '00:00', timeZone),
    reminderEmail,
  );
}

/**
 * The nightly job of the demo:
 * 1. Put the demo data back to a clean state, relative to today, so the site
 *    always looks fresh whatever visitors did during the day.
 * 2. Remove expired login sessions.
 * 3. Queue tomorrow's reminders.
 */
export async function runNightlyJob(now: Date = new Date()) {
  await seedDemoData(db, now);
  const expired = await db.delete(sessions).where(lt(sessions.expiresAt, now)).returning();
  const reminders = await queueTomorrowReminders(now);
  return { reset: true, expiredSessions: expired.length, reminders };
}
