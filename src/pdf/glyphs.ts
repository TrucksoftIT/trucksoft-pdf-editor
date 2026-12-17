import fontkit from '@pdf-lib/fontkit';

type Font = { hasGlyphForCodePoint(cp: number): boolean };

// Loaded fonts are cached by byte array identity: the check runs on every keystroke-driven warning.
const cache = new WeakMap<Uint8Array, Font>();
function load(fontBytes: Uint8Array): Font {
  let font = cache.get(fontBytes);
  if (!font) {
    font = (fontkit as unknown as { create(b: Uint8Array): Font }).create(fontBytes as never);
    cache.set(fontBytes, font);
  }
  return font;
}

// Characters the embedded font cannot draw (emoji, rare symbols), unique, in order of appearance.
// for..of iterates by code point so a surrogate pair is one character, not two broken halves.
export function findUnsupportedChars(text: string, fontBytes: Uint8Array): string[] {
  const font = load(fontBytes);
  const out: string[] = [];
  for (const ch of text) {
    // Only the space (drawn by the font) and line breaks (the exporter splits lines on them) are safe
    // to skip. Other whitespace such as a tab has no glyph and would be drawn as a box.
    if (ch === ' ' || ch === '\n' || ch === '\r') continue;
    if (!font.hasGlyphForCodePoint(ch.codePointAt(0)!) && !out.includes(ch)) out.push(ch);
  }
  return out;
}

export function stripUnsupportedChars(text: string, fontBytes: Uint8Array): string {
  const bad = new Set(findUnsupportedChars(text, fontBytes));
  if (bad.size === 0) return text;
  let out = '';
  for (const ch of text) if (!bad.has(ch)) out += ch;
  return out;
}
