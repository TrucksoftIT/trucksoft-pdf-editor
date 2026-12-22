import { describe, expect, it } from 'vitest';
import { formatDate, formatEdited } from '../../src/lib/date';

it('formats as DD/MM/YYYY with zero padding', () => {
  expect(formatDate(new Date(2026, 0, 5))).toBe('05/01/2026');
  expect(formatDate(new Date(2026, 11, 31))).toBe('31/12/2026');
});

describe('formatEdited (local time, 24 hour, en-GB)', () => {
  const now = new Date(2026, 11, 22, 10, 0).getTime();
  const at = (...a: [number, number, number, number?, number?]) => new Date(...(a as [number, number, number, number, number])).getTime();

  it('says today with the time', () => {
    expect(formatEdited(at(2026, 11, 22, 0, 5), now)).toBe('Edited today, 00:05');
    expect(formatEdited(at(2026, 11, 22, 9, 59), now)).toBe('Edited today, 09:59');
  });

  it('says yesterday with the time, by calendar day not 24 hours', () => {
    expect(formatEdited(at(2026, 11, 21, 23, 59), now)).toBe('Edited yesterday, 23:59');
    expect(formatEdited(at(2026, 11, 21, 9, 10), now)).toBe('Edited yesterday, 09:10');
  });

  it('gives the day and short month for older edits', () => {
    expect(formatEdited(at(2026, 11, 20, 18, 0), now)).toBe('Edited 20 Dec');
    expect(formatEdited(at(2026, 10, 30, 8, 0), now)).toBe('Edited 30 Nov');
  });

  it('adds the year when it is not this year', () => {
    const jan = new Date(2027, 0, 3, 12, 0).getTime();
    expect(formatEdited(at(2026, 11, 12, 12, 0), jan)).toBe('Edited 12 Dec 2026');
    // Yesterday across New Year is still yesterday.
    expect(formatEdited(at(2026, 11, 31, 14, 32), new Date(2027, 0, 1, 9, 0).getTime())).toBe('Edited yesterday, 14:32');
  });

  it('a clock set back (an edit "in the future") reads as today, not a date', () => {
    expect(formatEdited(at(2026, 11, 22, 11, 0), now)).toBe('Edited today, 11:00');
  });
});
