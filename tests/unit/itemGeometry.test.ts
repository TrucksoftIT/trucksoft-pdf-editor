import { describe, expect, it } from 'vitest';
import type { Item } from '../../src/model/types';
import { itemBounds, movePatch, resizePatch } from '../../src/ui/itemGeometry';

const page = { w: 595, h: 842 };
const tick: Item = { id: 't', page: 0, kind: 'tick', rect: { x: 100, y: 100, w: 16, h: 16 }, color: 'black' };
const img: Item = { id: 'i', page: 0, kind: 'image', rect: { x: 100, y: 100, w: 200, h: 100 }, mime: 'image/png', bytes: new Uint8Array(), isSignature: false };
const text: Item = { id: 'x', page: 0, kind: 'text', x: 50, baselineY: 200, fontSize: 12, color: 'black', text: 'Ada' };

describe('movePatch', () => {
  it('moves a rect item by the delta', () => {
    expect(movePatch(tick, 10, -5, page)).toEqual({ rect: { x: 110, y: 95, w: 16, h: 16 } });
  });
  it('keeps the item on its page', () => {
    expect(movePatch(tick, -500, 5000, page)).toEqual({ rect: { x: 0, y: 826, w: 16, h: 16 } });
  });
  it('moves text by its anchor', () => {
    expect(movePatch(text, 4, 6, page, 30)).toEqual({ x: 54, baselineY: 206 });
  });
});

describe('resizePatch', () => {
  it('drags the se corner of a free rect and keeps the opposite corner', () => {
    expect(resizePatch(tick, 'se', { x: 140, y: 130 })).toEqual({ rect: { x: 100, y: 100, w: 40, h: 30 } });
  });
  it('drags the nw corner towards the origin', () => {
    expect(resizePatch(tick, 'nw', { x: 90, y: 80 })).toEqual({ rect: { x: 90, y: 80, w: 26, h: 36 } });
  });
  it('keeps the aspect ratio of images', () => {
    const r = (resizePatch(img, 'se', { x: 500, y: 150 }) as { rect: { w: number; h: number } }).rect;
    expect(r.w / r.h).toBeCloseTo(2);
    expect(r.w).toBeCloseTo(400);
  });
  it('never collapses below the minimum size', () => {
    const r = (resizePatch(tick, 'se', { x: 100, y: 100 }) as { rect: { w: number; h: number } }).rect;
    expect(r.w).toBe(8);
    expect(r.h).toBe(8);
  });
  it('scales text font size and keeps the baseline proportional', () => {
    const b = itemBounds(text, 30);
    const p = resizePatch(text, 'se', { x: b.x + b.w * 2, y: b.y + b.h * 2 }, 30) as { fontSize: number; x: number; baselineY: number };
    expect(p.fontSize).toBe(24);
    expect(p.x).toBe(50);
    expect(p.baselineY).toBeCloseTo(b.y + (200 - b.y) * 2);
  });
  it('moves a line endpoint', () => {
    const line: Item = { id: 'l', page: 0, kind: 'line', from: { x: 0, y: 0 }, to: { x: 10, y: 10 }, color: 'black' };
    expect(resizePatch(line, 'to', { x: 50, y: 5 })).toEqual({ to: { x: 50, y: 5 } });
  });
});
