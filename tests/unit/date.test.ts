import { expect, it } from 'vitest';
import { formatDate } from '../../src/lib/date';

it('formats as DD/MM/YYYY with zero padding', () => {
  expect(formatDate(new Date(2026, 0, 5))).toBe('05/01/2026');
  expect(formatDate(new Date(2026, 11, 31))).toBe('31/12/2026');
});
