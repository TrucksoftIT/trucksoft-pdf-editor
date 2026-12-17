import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { findUnsupportedChars } from '../../src/pdf/glyphs';

const font = new Uint8Array(readFileSync('public/fonts/NotoSans-Regular.ttf'));

test('reports characters the font cannot draw, once each', () => {
  expect(findUnsupportedChars('Ọlá ₦500 😀 😀', font)).toEqual(['😀']);
});
test('surrogate pairs are one character; spaces and newlines are never reported', () => {
  expect(findUnsupportedChars('a 😀\n\t😀🙂', font)).toEqual(['😀', '🙂']);
  expect(findUnsupportedChars(' \n ', font)).toEqual([]);
});
