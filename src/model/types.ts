export type Rotation = 0 | 90 | 180 | 270;
export type Point = { x: number; y: number };
export type ViewRect = { x: number; y: number; w: number; h: number }; // view points, top-left origin
// box = CropBox in PDF user space (the visible page area, which may be offset from the origin)
export type PageGeom = { rotation: Rotation; box: { x: number; y: number; width: number; height: number } };
export type PenColor = 'black' | 'darkBlue' | 'blue' | 'red' | 'green' | 'orange' | 'purple' | 'grey';
// Boxes (only) may also be white, e.g. to blank out something on the page.
export type BoxColor = PenColor | 'white';
export type MarkerColor = 'yellow' | 'green' | 'pink' | 'lightBlue' | 'orange';
export type StrokePoint = { x: number; y: number; pressure: number }; // view points
export type InkData = { paths: string[]; box: { w: number; h: number } };

export type Item =
  | { id: string; page: number; kind: 'text'; x: number; baselineY: number; fontSize: number; color: PenColor; text: string }
  | { id: string; page: number; kind: 'ink'; rect: ViewRect; ink: InkData; color: PenColor; isSignature: true }
  | { id: string; page: number; kind: 'image'; rect: ViewRect; mime: 'image/png' | 'image/jpeg'; bytes: Uint8Array; isSignature: boolean }
  | { id: string; page: number; kind: 'tick' | 'cross'; rect: ViewRect; color: PenColor }
  // `color` is the outline (null = none); fill absent or null = an empty box (outline only), as boxes
  // were before fills existed. The editor keeps at least one of the two set.
  | { id: string; page: number; kind: 'rect'; rect: ViewRect; color: BoxColor | null; fill?: BoxColor | null }
  | { id: string; page: number; kind: 'line'; from: Point; to: Point; color: PenColor }
  | { id: string; page: number; kind: 'stroke'; tool: 'pen'; points: StrokePoint[]; width: number; color: PenColor }
  | { id: string; page: number; kind: 'stroke'; tool: 'marker'; points: StrokePoint[]; width: number; color: MarkerColor };

export type FieldValue = string | boolean;
export type EditorState = { items: Item[]; fields: Record<string, FieldValue> };

const rgb = (hex: number): [number, number, number] => [
  ((hex >> 16) & 0xff) / 255,
  ((hex >> 8) & 0xff) / 255,
  (hex & 0xff) / 255,
];

export const PEN_RGB: Record<PenColor, [number, number, number]> = {
  black: rgb(0x000000),
  darkBlue: rgb(0x1b2a6b),
  blue: rgb(0x1f5fd1),
  red: rgb(0xd32f2f),
  green: rgb(0x2e7d32),
  orange: rgb(0xef6c00),
  purple: rgb(0x6a1b9a),
  grey: rgb(0x616161),
};

export const BOX_RGB: Record<BoxColor, [number, number, number]> = { ...PEN_RGB, white: [1, 1, 1] };

export const MARKER_RGB: Record<MarkerColor, [number, number, number]> = {
  yellow: rgb(0xffeb3b),
  green: rgb(0x76ff03),
  pink: rgb(0xff4fa3),
  lightBlue: rgb(0x4fc3f7),
  orange: rgb(0xffa726),
};

export const PEN_WIDTHS = [1, 2, 3, 5, 8];
export const MARKER_WIDTHS = [8, 14, 20];
export const MARKER_OPACITY = 0.35;
export const TEXT_SIZES = [8, 10, 11, 12, 14, 16, 18, 24];

// Extra lines of a multi-line text item sit this many font sizes apart; shared so the editor and
// the exporter agree on layout.
export const LINE_HEIGHT = 1.2;
