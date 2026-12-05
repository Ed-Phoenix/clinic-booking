import { addDays, isoWeekday, todayIn, zonedTimeToUtc, type IsoDate } from './time';

/*
 * Pure functions about opening hours: no database, no clock. They receive
 * everything they need ("now" included), so they are easy to test.
 */

/** One opening shift, as stored in `business_hours` (`HH:MM:SS` times). */
export interface Shift {
  weekday: number;
  opensAt: string;
  closesAt: string;
}

/** A period when the practice is closed, as stored in `time_off`. */
export interface ClosedPeriod {
  startsAt: Date;
  endsAt: Date;
}

export type OpenStatus =
  | { open: true; closesAt: string }
  | { open: false; nextOpening: { date: IsoDate; time: string } | null };

/** How many days ahead to look for the next opening. */
const LOOKAHEAD_DAYS = 14;

/**
 * Whether the practice is open at `now`, and if not, when it opens next.
 * A shift that overlaps a closed period counts as fully closed: it keeps the
 * rule simple, and partial closures are rare for a small practice.
 */
export function openStatus(
  shifts: Shift[],
  closedPeriods: ClosedPeriod[],
  now: Date,
  timeZone: string,
): OpenStatus {
  const today = todayIn(timeZone, now);

  for (let offset = 0; offset < LOOKAHEAD_DAYS; offset++) {
    const date = addDays(today, offset);
    const dayShifts = shifts
      .filter((shift) => shift.weekday === isoWeekday(date))
      .sort((a, b) => a.opensAt.localeCompare(b.opensAt));

    for (const shift of dayShifts) {
      const opensAt = shift.opensAt.slice(0, 5);
      const closesAt = shift.closesAt.slice(0, 5);
      const start = zonedTimeToUtc(date, opensAt, timeZone);
      const end = zonedTimeToUtc(date, closesAt, timeZone);

      if (end <= now) continue; // this shift is already over
      const isClosed = closedPeriods.some(
        (period) => period.startsAt < end && period.endsAt > start,
      );
      if (isClosed) continue;

      if (start <= now) return { open: true, closesAt };
      return { open: false, nextOpening: { date, time: opensAt } };
    }
  }

  return { open: false, nextOpening: null };
}

/** Groups shifts by ISO weekday: index 1 (Monday) to 7 (Sunday); an empty list means closed. */
export function weeklySchedule(shifts: Shift[]): Shift[][] {
  const week: Shift[][] = Array.from({ length: 8 }, () => []);
  for (const shift of shifts) week[shift.weekday]?.push(shift);
  for (const day of week) day.sort((a, b) => a.opensAt.localeCompare(b.opensAt));
  return week;
}
