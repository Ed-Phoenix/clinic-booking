import type { ClosedPeriod, Shift } from './schedule';
import { addMinutes, isoWeekday, zonedTimeToUtc, type IsoDate } from './time';

/*
 * Free time slots for one service on one day. A pure function: the caller
 * passes the hours, closures, existing appointments and "now", so the same
 * rules run when the page lists the slots and again when the booking is
 * submitted (the browser's choice is never trusted).
 */

/** Booking rules of the practice. */
export const bookingRules = {
  /** Candidate start times are this many minutes apart: 9:00, 9:15, 9:30... */
  stepMinutes: 15,
  /** A slot must start at least this long after now. */
  minNoticeMinutes: 60,
  /** How many days ahead patients can book, today included. */
  windowDays: 21,
} as const;

/** A time range that is already taken. */
export interface BusyPeriod {
  startsAt: Date;
  endsAt: Date;
}

export interface Slot {
  /** Wall-clock time in the clinic's zone, `HH:MM`. */
  time: string;
  startsAt: Date;
  endsAt: Date;
}

/** Two half-open ranges [a, b) and [c, d) overlap when a < d and c < b. */
function overlaps(start: Date, end: Date, other: { startsAt: Date; endsAt: Date }): boolean {
  return start < other.endsAt && other.startsAt < end;
}

/** `09:00:00` -> minutes since midnight. */
function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Minutes since midnight -> `HH:MM`. */
function toClock(minutes: number): string {
  const hours = String(Math.floor(minutes / 60)).padStart(2, '0');
  return `${hours}:${String(minutes % 60).padStart(2, '0')}`;
}

export function availableSlots(input: {
  date: IsoDate;
  durationMinutes: number;
  shifts: Shift[];
  closures: ClosedPeriod[];
  busy: BusyPeriod[];
  now: Date;
  timeZone: string;
}): Slot[] {
  const { date, durationMinutes, shifts, closures, busy, now, timeZone } = input;
  const earliestStart = addMinutes(now, bookingRules.minNoticeMinutes);
  const slots: Slot[] = [];

  const dayShifts = shifts
    .filter((shift) => shift.weekday === isoWeekday(date))
    .sort((a, b) => a.opensAt.localeCompare(b.opensAt));

  for (const shift of dayShifts) {
    const closesAt = toMinutes(shift.closesAt);
    // The whole appointment must fit before the shift closes.
    for (
      let start = toMinutes(shift.opensAt);
      start + durationMinutes <= closesAt;
      start += bookingRules.stepMinutes
    ) {
      const time = toClock(start);
      const startsAt = zonedTimeToUtc(date, time, timeZone);
      const endsAt = addMinutes(startsAt, durationMinutes);

      if (startsAt < earliestStart) continue;
      if (closures.some((closure) => overlaps(startsAt, endsAt, closure))) continue;
      if (busy.some((taken) => overlaps(startsAt, endsAt, taken))) continue;

      slots.push({ time, startsAt, endsAt });
    }
  }

  return slots;
}
