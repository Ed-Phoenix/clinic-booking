import { describe, expect, it } from 'vitest';
import { addDays, dateIn, isoWeekday, timeIn, todayIn, zonedTimeToUtc } from '../../src/lib/time';

describe('time helpers', () => {
  it('converts Mexico City wall-clock time to UTC', () => {
    expect(zonedTimeToUtc('2026-12-07', '09:00', 'America/Mexico_City').toISOString()).toBe(
      '2026-12-07T15:00:00.000Z',
    );
  });

  it('follows daylight saving time in zones that still use it', () => {
    // New York switches to UTC-4 on 8 March 2026.
    expect(zonedTimeToUtc('2026-03-07', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-03-07T14:00:00.000Z',
    );
    expect(zonedTimeToUtc('2026-03-09', '09:00', 'America/New_York').toISOString()).toBe(
      '2026-03-09T13:00:00.000Z',
    );
  });

  it('gives the local date, not the UTC one, late at night', () => {
    const lateSunday = new Date('2026-12-07T03:30:00Z'); // Sunday 21:30 in Mexico City
    expect(todayIn('America/Mexico_City', lateSunday)).toBe('2026-12-06');
    expect(dateIn(lateSunday, 'America/Mexico_City')).toBe('2026-12-06');
    expect(timeIn(lateSunday, 'America/Mexico_City')).toBe('21:30');
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('numbers weekdays the ISO way', () => {
    expect(isoWeekday('2026-12-07')).toBe(1); // Monday
    expect(isoWeekday('2026-12-13')).toBe(7); // Sunday
  });
});
