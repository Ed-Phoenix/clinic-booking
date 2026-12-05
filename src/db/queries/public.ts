import { and, asc, eq, gt, lt } from 'drizzle-orm';
import { addMinutes } from '../../lib/time';
import { db } from '../client';
import { businessHours, services, timeOff } from '../schema';

/** How far ahead the public page announces closures. */
const CLOSURE_NOTICE_DAYS = 30;

/**
 * Everything the public home page shows, read in parallel: active services,
 * weekly hours and the closures of the coming weeks.
 */
export async function getPublicClinicData(now: Date) {
  const noticeUntil = addMinutes(now, CLOSURE_NOTICE_DAYS * 24 * 60);

  const [serviceRows, shiftRows, closureRows] = await Promise.all([
    db
      .select()
      .from(services)
      .where(eq(services.isActive, true))
      .orderBy(asc(services.sortOrder), asc(services.name)),
    db
      .select({
        weekday: businessHours.weekday,
        opensAt: businessHours.opensAt,
        closesAt: businessHours.closesAt,
      })
      .from(businessHours)
      .orderBy(asc(businessHours.weekday), asc(businessHours.opensAt)),
    db
      .select()
      .from(timeOff)
      .where(and(gt(timeOff.endsAt, now), lt(timeOff.startsAt, noticeUntil)))
      .orderBy(asc(timeOff.startsAt)),
  ]);

  return { services: serviceRows, shifts: shiftRows, closures: closureRows };
}
