import { describe, expect, it } from 'vitest';
import type { Shift } from '../../src/lib/schedule';
import { availableSlots, bookingRules } from '../../src/lib/slots';
import { zonedTimeToUtc } from '../../src/lib/time';

const timeZone = 'America/Mexico_City'; // UTC-6 all year (no daylight saving since 2022)
const monday = '2026-12-07';
const at = (time: string, date = monday) => zonedTimeToUtc(date, time, timeZone);

const weekdayShifts: Shift[] = [1, 2, 3, 4, 5].flatMap((weekday) => [
  { weekday, opensAt: '09:00:00', closesAt: '14:00:00' },
  { weekday, opensAt: '16:00:00', closesAt: '19:00:00' },
]);

/** Slots for `monday` with sensible defaults; each test overrides what it is about. */
function slots(overrides: Partial<Parameters<typeof availableSlots>[0]> = {}) {
  return availableSlots({
    date: monday,
    durationMinutes: 30,
    shifts: weekdayShifts,
    closures: [],
    busy: [],
    now: at('00:00', '2026-12-01'),
    timeZone,
    ...overrides,
  }).map((slot) => slot.time);
}

describe('availableSlots', () => {
  it('offers every step of both shifts when the day is free', () => {
    const times = slots();
    expect(times[0]).toBe('09:00');
    expect(times).toContain('09:15');
    // 09:00–13:30 is 19 starts, 16:00–18:30 is 11.
    expect(times).toHaveLength(19 + 11);
  });

  it('only offers starts whose whole appointment fits before closing', () => {
    const times = slots({ durationMinutes: 45 });
    expect(times).toContain('13:15');
    expect(times).not.toContain('13:30'); // would end at 14:15, during the break
    expect(times.at(-1)).toBe('18:15');
  });

  it('never spans the lunch break', () => {
    const times = slots({ durationMinutes: 60 });
    expect(times.filter((t) => t > '13:00' && t < '16:00')).toEqual([]);
  });

  it('returns nothing on a day without shifts', () => {
    expect(slots({ date: '2026-12-06' })).toEqual([]); // Sunday
  });

  it('accepts shifts in any order', () => {
    expect(slots({ shifts: [...weekdayShifts].reverse() })).toEqual(slots());
  });

  it(`requires ${bookingRules.minNoticeMinutes} minutes of notice`, () => {
    const times = slots({ now: at('09:10') });
    expect(times[0]).toBe('10:15'); // 10:10 is the earliest start; 10:15 is the next step
  });

  it('skips slots that overlap an appointment but allows touching ones', () => {
    const busy = [{ startsAt: at('10:00'), endsAt: at('10:30') }];
    const times = slots({ busy });
    // Ranges are half-open [start, end): ending at 10:00 or starting at 10:30 is fine.
    expect(times).toContain('09:30');
    expect(times).not.toContain('09:45');
    expect(times).not.toContain('10:00');
    expect(times).not.toContain('10:15');
    expect(times).toContain('10:30');
  });

  it('skips slots inside a closed period', () => {
    const closures = [{ startsAt: at('00:00'), endsAt: at('00:00', '2026-12-08') }];
    expect(slots({ closures })).toEqual([]);
  });

  it('returns UTC instants that match the local wall-clock time', () => {
    const [first] = availableSlots({
      date: monday,
      durationMinutes: 20,
      shifts: weekdayShifts,
      closures: [],
      busy: [],
      now: at('00:00', '2026-12-01'),
      timeZone,
    });
    expect(first?.startsAt.toISOString()).toBe('2026-12-07T15:00:00.000Z');
    expect(first?.endsAt.toISOString()).toBe('2026-12-07T15:20:00.000Z');
  });
});
