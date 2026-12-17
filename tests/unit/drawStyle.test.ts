import { afterEach, expect, test } from 'vitest';
import { DEFAULT_PEN, loadPen } from '../../src/ui/drawStyle';

const g = globalThis as { localStorage?: unknown };
const withStored = (value: string) => {
  g.localStorage = { getItem: () => value, setItem: () => {} };
};
afterEach(() => {
  delete g.localStorage;
});

test('a stored colour named after an Object.prototype member falls back to the default', () => {
  withStored(JSON.stringify({ color: 'toString', width: 3 }));
  expect(loadPen()).toEqual({ color: DEFAULT_PEN.color, width: 3 });
});

test('a stored palette colour is kept', () => {
  withStored(JSON.stringify({ color: 'red', width: 5 }));
  expect(loadPen()).toEqual({ color: 'red', width: 5 });
});
