import { MARKER_RGB, MARKER_WIDTHS, PEN_RGB, PEN_WIDTHS, type MarkerColor, type PenColor } from '../model/types';

export type PenStyle = { color: PenColor; width: number };
export type MarkerStyle = { color: MarkerColor; width: number };

export const DEFAULT_PEN: PenStyle = { color: 'blue', width: 2 };
export const DEFAULT_MARKER: MarkerStyle = { color: 'yellow', width: 14 };

const PEN_KEY = 'pdfedit.pen';
const MARKER_KEY = 'pdfedit.marker';

// Storage may be blocked (private mode) or hold junk from an older build; fall back to the
// defaults field by field rather than fail or draw with an unknown colour.
function load<C extends string>(key: string, palette: Record<C, unknown>, widths: number[], fallback: { color: C; width: number }) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    return {
      // hasOwn, not `in`: a stored "toString" or "constructor" must not count as a colour.
      color: v && typeof v.color === 'string' && Object.hasOwn(palette, v.color) ? (v.color as C) : fallback.color,
      width: v && widths.includes(v.width) ? (v.width as number) : fallback.width,
    };
  } catch {
    return fallback;
  }
}

function save(key: string, style: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(style));
  } catch {
    // Not remembering the last choice is better than failing to draw.
  }
}

export const loadPen = (): PenStyle => load(PEN_KEY, PEN_RGB, PEN_WIDTHS, DEFAULT_PEN);
export const loadMarker = (): MarkerStyle => load(MARKER_KEY, MARKER_RGB, MARKER_WIDTHS, DEFAULT_MARKER);
export const savePen = (s: PenStyle) => save(PEN_KEY, s);
export const saveMarker = (s: MarkerStyle) => save(MARKER_KEY, s);
