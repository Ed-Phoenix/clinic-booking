/*
 * Conversions between UTC instants (what the database stores) and calendar
 * dates and clock times in a given time zone (what people read).
 * Uses the built-in Intl API, so it needs no date library.
 */

/** A calendar date as `YYYY-MM-DD`. */
export type IsoDate = string;

/** Today's date in the given time zone, e.g. `2026-12-05`. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  // The `en-CA` locale formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

/** The calendar date of an instant in the given time zone. */
export function dateIn(instant: Date, timeZone: string): IsoDate {
  return todayIn(timeZone, instant);
}

/** The wall-clock time of an instant in the given time zone, `HH:MM`. */
export function timeIn(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instant);
}

/** Adds (or subtracts) whole days to a calendar date. */
export function addDays(date: IsoDate, days: number): IsoDate {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** ISO weekday of a calendar date: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: IsoDate): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** How many minutes the time zone is ahead of UTC at a given instant (Mexico City: -360). */
function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value);
  const wallClockAsUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return (wallClockAsUtc - at.getTime()) / 60_000;
}

/**
 * The UTC instant of a wall-clock time in a time zone.
 * `zonedTimeToUtc('2026-12-07', '09:00', 'America/Mexico_City')` -> 2026-12-07T15:00:00Z.
 */
export function zonedTimeToUtc(date: IsoDate, time: string, timeZone: string): Date {
  const asIfUtc = new Date(`${date}T${time}:00Z`);
  return new Date(asIfUtc.getTime() - offsetMinutes(asIfUtc, timeZone) * 60_000);
}

/** Adds minutes to an instant. */
export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}
