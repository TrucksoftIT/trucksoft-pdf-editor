import { describe, it, expect } from 'vitest';
import { fitInto, pickCurrentPage, placeCentred, type ScreenBox } from '../../src/ui/placement';

const box = (left: number, top: number, w: number, h: number): ScreenBox => ({ left, top, right: left + w, bottom: top + h });

describe('pickCurrentPage', () => {
  const scroller = box(0, 100, 400, 600);
  it('picks the page with the most visible area and the centre of its visible part', () => {
    const pages = [
      { index: 0, box: box(0, -300, 400, 500), zoom: 1 }, // visible 100..200 -> 100 tall
      { index: 1, box: box(0, 212, 400, 500), zoom: 1 }, // visible 212..700 -> 488 tall
    ];
    const r = pickCurrentPage(scroller, pages)!;
    expect(r.page).toBe(1);
    expect(r.centre.x).toBeCloseTo(200);
    expect(r.centre.y).toBeCloseTo((700 - 212) / 2);
  });
  it('converts to view points with the page zoom', () => {
    const r = pickCurrentPage(scroller, [{ index: 0, box: box(0, 100, 800, 1000), zoom: 2 }])!;
    expect(r.centre).toEqual({ x: 100, y: 150 }); // visible 400x600 px centred at (200,300) px / 2
  });
  it('returns null when no page is visible', () => {
    expect(pickCurrentPage(scroller, [{ index: 0, box: box(0, 900, 400, 500), zoom: 1 }])).toBeNull();
  });
});

describe('fitInto', () => {
  it('keeps aspect and centres in the box', () => {
    expect(fitInto({ x: 10, y: 10, w: 200, h: 100 }, 2)).toEqual({ x: 10, y: 10, w: 200, h: 100 });
    expect(fitInto({ x: 0, y: 0, w: 100, h: 100 }, 4)).toEqual({ x: 0, y: 37.5, w: 100, h: 25 });
    expect(fitInto({ x: 0, y: 0, w: 100, h: 100 }, 0.5)).toEqual({ x: 25, y: 0, w: 50, h: 100 });
  });
});

describe('placeCentred', () => {
  const page = { w: 595, h: 842 };
  it('centres on the point', () => {
    expect(placeCentred({ x: 300, y: 400 }, 160, 80, page)).toEqual({ x: 220, y: 360, w: 160, h: 80 });
  });
  it('clamps inside the page', () => {
    expect(placeCentred({ x: 10, y: 10 }, 160, 80, page)).toEqual({ x: 0, y: 0, w: 160, h: 80 });
    expect(placeCentred({ x: 590, y: 840 }, 160, 80, page)).toEqual({ x: 435, y: 762, w: 160, h: 80 });
  });
  it('shrinks an item larger than the page, keeping aspect', () => {
    const r = placeCentred({ x: 50, y: 50 }, 1190, 200, page);
    expect(r.w).toBeCloseTo(595);
    expect(r.h).toBeCloseTo(100);
    expect(r.x).toBe(0);
  });
});
