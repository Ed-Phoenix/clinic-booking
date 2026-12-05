import { describe, expect, it } from 'vitest';
import { nextStatuses, statusesThatCanBecome } from '../../src/lib/appointment-status';
import { formatDuration, formatLongDate, formatPrice, maskEmail } from '../../src/lib/format';
import { hashPassword, verifyPassword } from '../../src/lib/passwords';
import { openStatus } from '../../src/lib/schedule';
import { createManageToken, hashToken, isWellFormedToken } from '../../src/lib/tokens';
import { zonedTimeToUtc } from '../../src/lib/time';

describe('appointment lifecycle', () => {
  const startsAt = new Date('2026-12-07T15:00:00Z');
  const before = new Date('2026-12-07T14:00:00Z');
  const after = new Date('2026-12-07T16:00:00Z');

  it('allows confirming or cancelling before the appointment', () => {
    expect(nextStatuses('pending', startsAt, before)).toEqual(['confirmed', 'cancelled']);
    expect(nextStatuses('confirmed', startsAt, before)).toEqual(['cancelled']);
  });

  it('allows recording the outcome only after it starts', () => {
    expect(nextStatuses('confirmed', startsAt, after)).toEqual(['completed', 'no_show']);
    expect(nextStatuses('pending', startsAt, after)).toEqual([]);
  });

  it('never changes a final status', () => {
    for (const status of ['cancelled', 'completed', 'no_show'] as const) {
      expect(nextStatuses(status, startsAt, before)).toEqual([]);
      expect(nextStatuses(status, startsAt, after)).toEqual([]);
    }
  });

  it('knows which statuses can lead to each one', () => {
    expect(statusesThatCanBecome('cancelled')).toEqual(['pending', 'confirmed']);
    expect(statusesThatCanBecome('completed')).toEqual(['confirmed']);
  });
});

describe('opening status', () => {
  const tz = 'America/Mexico_City';
  const shifts = [{ weekday: 1, opensAt: '09:00:00', closesAt: '14:00:00' }];

  it('is open during a shift', () => {
    expect(openStatus(shifts, [], zonedTimeToUtc('2026-12-07', '10:00', tz), tz)).toEqual({
      open: true,
      closesAt: '14:00',
    });
  });

  it('points to the next opening when closed', () => {
    expect(openStatus(shifts, [], zonedTimeToUtc('2026-12-07', '15:00', tz), tz)).toEqual({
      open: false,
      nextOpening: { date: '2026-12-14', time: '09:00' },
    });
  });
});

describe('manage links', () => {
  it('creates URL-safe tokens and stores only their hash', () => {
    const { token, hash } = createManageToken();
    expect(isWellFormedToken(token)).toBe(true);
    expect(hash).toBe(hashToken(token));
    expect(hash).not.toContain(token);
    expect(createManageToken().token).not.toBe(token);
  });

  it('rejects malformed tokens before touching the database', () => {
    expect(isWellFormedToken('short')).toBe(false);
    expect(isWellFormedToken(`${'a'.repeat(42)}/`)).toBe(false);
  });
});

describe('passwords', () => {
  it('verifies the right password and rejects others', async () => {
    const stored = await hashPassword('correct horse');
    expect(stored).not.toContain('correct horse');
    expect(await verifyPassword('correct horse', stored)).toBe(true);
    expect(await verifyPassword('wrong horse', stored)).toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });
});

describe('formatting', () => {
  it('formats money from cents', () => {
    expect(formatPrice(50_000)).toBe('$500');
    expect(formatPrice(35_050)).toBe('$350.50');
  });

  it('formats durations', () => {
    expect(formatDuration(30)).toBe('30 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(90)).toBe('1 h 30 min');
  });

  it('writes dates without a comma', () => {
    expect(formatLongDate('2026-12-17')).toBe('jueves 17 de diciembre');
  });

  it('masks emails', () => {
    expect(maskEmail('ana.torres@example.com')).toBe('a•••@example.com');
  });
});
