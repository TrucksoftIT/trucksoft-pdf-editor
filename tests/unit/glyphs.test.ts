import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { findUnsupportedChars } from '../../src/pdf/glyphs';

const font = new Uint8Array(readFileSync('public/fonts/NotoSans-Regular.ttf'));

test('reports characters the font cannot draw, once each', () => {
  expect(findUnsupportedChars('Ọlá ₦500 😀 😀', font)).toEqual(['😀']);
});
test('surrogate pairs are one character; spaces and newlines are never reported', () => {
  expect(findUnsupportedChars('a 😀\n😀🙂', font)).toEqual(['😀', '🙂']);
  expect(findUnsupportedChars(' \r\n ', font)).toEqual([]);
});
test('whitespace the font has no glyph for (tab, ideographic space) is reported and stripped, not drawn as a box', async () => {
  const { stripUnsupportedChars } = await import('../../src/pdf/glyphs');
  expect(findUnsupportedChars('a\tb\u3000c', font)).toEqual(['\t', '\u3000']);
  expect(stripUnsupportedChars('a\tb\u3000c\nd', font)).toBe('abc\nd');
  // No-break space has a glyph and is kept.
  expect(findUnsupportedChars('a\u00a0b', font)).toEqual([]);
});
