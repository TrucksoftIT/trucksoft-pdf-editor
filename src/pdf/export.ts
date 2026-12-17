import { BlendMode, PDFDocument, PDFFont, PDFImage, PDFPage, degrees, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { MARKER_OPACITY, MARKER_RGB, PEN_RGB } from '../model/types';
import type { FieldValue, Item, PageGeom, Point } from '../model/types';
import { viewToPdf } from './coords';
import { stripUnsupportedChars } from './glyphs';
import { applyFields } from './forms';
import { strokeOutlinePath } from '../draw/strokes';

export type ExportInput = {
  bytes: Uint8Array;
  pages: PageGeom[];
  items: Item[];
  fields: Record<string, FieldValue>;
  fontBytes: Uint8Array;
};

export { findUnsupportedChars } from './glyphs';

// Every drawn item is anchored at a view point converted to PDF space and rotated by the page's
// /Rotate. For /Rotate 90 view +x is PDF +y, and a counter-clockwise rotation by 90 turns local +x
// to PDF +y, so content reads upright in the viewer. pdf-lib applies `rotate` before the y-flip it
// uses for SVG paths, so SVG y-down stays view y-down on rotated pages.
export type Placement = { x: number; y: number; rotate: number };

export function placementAt(viewPoint: Point, geom: PageGeom): Placement {
  const p = viewToPdf(viewPoint, geom);
  return { x: p.x, y: p.y, rotate: geom.rotation };
}

const LINE_HEIGHT = 1.2;

function drawItem(page: PDFPage, geom: PageGeom, item: Item, font: PDFFont, fontBytes: Uint8Array, images: Map<Item, PDFImage>) {
  const at = (pt: Point) => placementAt(pt, geom);
  const rot = degrees(geom.rotation);
  switch (item.kind) {
    case 'text': {
      const [r, g, b] = PEN_RGB[item.color];
      // Newlines have no glyph in the font; draw each line ourselves rather than crash or show boxes.
      const lines = stripUnsupportedChars(item.text, fontBytes).split(/\r\n|\r|\n/);
      lines.forEach((line, i) => {
        if (!line) return;
        const a = at({ x: item.x, y: item.baselineY + i * item.fontSize * LINE_HEIGHT });
        page.drawText(line, { x: a.x, y: a.y, size: item.fontSize, font, color: rgb(r, g, b), rotate: rot });
      });
      return;
    }
    case 'image': {
      // Images are anchored at the rect's view bottom-left, which is where drawImage's origin sits.
      const a = at({ x: item.rect.x, y: item.rect.y + item.rect.h });
      const img = images.get(item)!;
      page.drawImage(img, { x: a.x, y: a.y, width: item.rect.w, height: item.rect.h, rotate: rot });
      return;
    }
    case 'ink': {
      const a = at({ x: item.rect.x, y: item.rect.y });
      const [r, g, b] = PEN_RGB[item.color];
      for (const d of item.ink.paths) {
        page.drawSvgPath(d, { x: a.x, y: a.y, scale: item.rect.w / item.ink.box.w, rotate: rot, color: rgb(r, g, b) });
      }
      return;
    }
    case 'tick':
    case 'cross':
    case 'rect': {
      // Vector paths in rect-local view coordinates (y down), never font glyphs.
      const { w, h } = item.rect;
      const a = at({ x: item.rect.x, y: item.rect.y });
      const [r, g, b] = PEN_RGB[item.color];
      const d =
        item.kind === 'tick' ? `M${0.15 * w} ${0.55 * h} L${0.4 * w} ${0.85 * h} L${0.85 * w} ${0.15 * h}`
        : item.kind === 'cross' ? `M${0.15 * w} ${0.15 * h} L${0.85 * w} ${0.85 * h} M${0.85 * w} ${0.15 * h} L${0.15 * w} ${0.85 * h}`
        : `M0 0 L${w} 0 L${w} ${h} L0 ${h} Z`;
      page.drawSvgPath(d, {
        x: a.x, y: a.y, rotate: rot, borderColor: rgb(r, g, b),
        borderWidth: item.kind === 'rect' ? 1.5 : 0.12 * item.rect.h,
        borderLineCap: 1, // round
      });
      return;
    }
    case 'line': {
      const [r, g, b] = PEN_RGB[item.color];
      const s = at(item.from);
      const e = at(item.to);
      page.drawLine({ start: { x: s.x, y: s.y }, end: { x: e.x, y: e.y }, thickness: 1.5, color: rgb(r, g, b) });
      return;
    }
    case 'stroke': {
      const d = strokeOutlinePath(item.points, item.width, item.tool);
      if (!d) return;
      // Path coordinates are view points, so anchor at the view origin with scale 1.
      const a = at({ x: 0, y: 0 });
      if (item.tool === 'pen') {
        const [r, g, b] = PEN_RGB[item.color];
        page.drawSvgPath(d, { x: a.x, y: a.y, rotate: rot, color: rgb(r, g, b) });
      } else {
        const [r, g, b] = MARKER_RGB[item.color];
        page.drawSvgPath(d, { x: a.x, y: a.y, rotate: rot, color: rgb(r, g, b), opacity: MARKER_OPACITY, blendMode: BlendMode.Multiply });
      }
      return;
    }
  }
}

export async function exportPdf(input: ExportInput): Promise<Uint8Array> {
  // PDFDocument.load copies what it needs; the caller's bytes are never mutated.
  const pdf = await PDFDocument.load(input.bytes, { ignoreEncryption: false });
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(input.fontBytes, { subset: true });
  // Fill and flatten before drawing items so added content sits on top of the flattened values.
  applyFields(pdf, input.fields, font);

  const images = new Map<Item, PDFImage>();
  for (const item of input.items) {
    if (item.kind === 'image') images.set(item, await (item.mime === 'image/png' ? pdf.embedPng(item.bytes) : pdf.embedJpg(item.bytes)));
  }
  const pdfPages = pdf.getPages();
  for (const item of input.items) {
    const page = pdfPages[item.page];
    const geom = input.pages[item.page];
    if (!page || !geom) continue;
    drawItem(page, geom, item, font, input.fontBytes, images);
  }
  return pdf.save();
}
