import { describe, expect, it } from 'vitest';
import { pdfToView, viewSize, viewToPdf } from '../../src/pdf/coords';
import { MARKER_RGB, PEN_RGB } from '../../src/model/types';
import type { PageGeom, Rotation } from '../../src/model/types';

const box = { x: 0, y: 0, width: 595, height: 842 };
const geom = (rotation: Rotation, b = box): PageGeom => ({ rotation, box: b });
const g0 = geom(0), g90 = geom(90), g180 = geom(180), g270 = geom(270);
const gCrop = geom(0, { x: 50, y: 50, width: 495, height: 742 });

describe('coords', () => {
  it('rotation 0 flips y', () => {
    expect(viewToPdf({ x: 72, y: 142 }, g0)).toEqual({ x: 72, y: 700 });
  });
  it('rotation 90 swaps the view size', () => {
    expect(viewSize(g90)).toEqual({ w: 842, h: 595 });
    expect(viewSize(g270)).toEqual({ w: 842, h: 595 });
    expect(viewSize(g0)).toEqual({ w: 595, h: 842 });
    expect(viewSize(g180)).toEqual({ w: 595, h: 842 });
  });
  it('rotation 90', () => {
    expect(viewToPdf({ x: 10, y: 20 }, g90)).toEqual({ x: 20, y: 10 });
  });
  it('rotation 180', () => {
    expect(viewToPdf({ x: 10, y: 20 }, g180)).toEqual({ x: 585, y: 20 });
  });
  it('rotation 270', () => {
    expect(viewToPdf({ x: 10, y: 20 }, g270)).toEqual({ x: 575, y: 832 });
  });
  it('honours a CropBox offset', () => {
    expect(viewToPdf({ x: 0, y: 0 }, gCrop)).toEqual({ x: 50, y: 792 });
  });
  it('round-trips for every rotation and an offset box', () => {
    const p = { x: 123.5, y: 77.25 };
    for (const g of [g0, g90, g180, g270, gCrop, geom(90, gCrop.box), geom(270, gCrop.box), geom(180, gCrop.box)]) {
      expect(pdfToView(viewToPdf(p, g), g)).toEqual(p);
    }
  });
});

describe('palette constants', () => {
  it('converts the hex palette to 0..1 channels', () => {
    expect(PEN_RGB.black).toEqual([0, 0, 0]);
    expect(PEN_RGB.blue).toEqual([0x1f / 255, 0x5f / 255, 0xd1 / 255]);
    expect(MARKER_RGB.yellow).toEqual([1, 0xeb / 255, 0x3b / 255]);
  });
});
