import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  MAX_AGE_MS, MAX_RECENTS, clearRecents, expireRecents, getRecent, listRecents, pdfHash, recordOpened, removeRecent, updateRecent,
} from '../../src/recents/store';
import type { EditorState } from '../../src/model/types';

const DAY = 24 * 60 * 60 * 1000;
const pdf = (s: string) => new Blob([`%PDF-1.7 ${s}`], { type: 'application/pdf' });
const open = (id: string, at: number, fileName = `${id}.pdf`) => recordOpened({ id, fileName, pdf: pdf(id), byteSize: 10 }, at);

beforeEach(async () => {
  await clearRecents();
});

describe('recent PDFs store', () => {
  it('records an opened PDF with no edits yet, newest first', async () => {
    await open('a', 100);
    await open('b', 300);
    await open('c', 200);
    const all = await listRecents();
    expect(all.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(all[0]).toMatchObject({ fileName: 'b.pdf', unsaved: false, updatedAt: 300, byteSize: 10, thumb: null, state: { items: [], fields: {} } });
    expect(await all[0].pdf.text()).toBe('%PDF-1.7 b');
  });

  it(`keeps at most ${MAX_RECENTS}: a sixth evicts the least recently edited`, async () => {
    for (let i = 1; i <= 5; i++) await open(`p${i}`, i * 10);
    // Editing p1 makes it recent again, so p2 is now the oldest.
    await updateRecent('p1', { state: { items: [], fields: { x: 'y' } }, unsaved: true }, 60);
    await open('p6', 70);
    const ids = (await listRecents()).map((r) => r.id);
    expect(ids).toEqual(['p6', 'p1', 'p5', 'p4', 'p3']);
    expect(await getRecent('p2')).toBeUndefined();
  });

  it('deletes entries last edited more than 30 days ago', async () => {
    const now = 100 * DAY;
    await open('old', now - MAX_AGE_MS - 1);
    await open('edge', now - MAX_AGE_MS + 1);
    await open('new', now - DAY);
    await expireRecents(now);
    expect((await listRecents()).map((r) => r.id)).toEqual(['new', 'edge']);
  });

  it('the same PDF opened again reuses its entry, moves it to the top and keeps its edits until the next change', async () => {
    await open('same', 100, 'first name.pdf');
    await updateRecent('same', { state: { items: [], fields: { a: true } }, unsaved: true }, 150);
    await open('other', 200);
    await open('same', 300, 'renamed.pdf');
    const all = await listRecents();
    expect(all.map((r) => r.id)).toEqual(['same', 'other']);
    expect(all[0]).toMatchObject({ fileName: 'renamed.pdf', updatedAt: 300, unsaved: true, state: { fields: { a: true } } });
  });

  it('hashes the PDF bytes (SHA-256, hex) so the same file always gets the same id', async () => {
    const a = await pdfHash(new TextEncoder().encode('abc'));
    expect(a).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await pdfHash(new TextEncoder().encode('abd'))).not.toBe(a);
  });

  it('keeps every kind of edit, image bytes included, and the thumbnail', async () => {
    const state: EditorState = {
      items: [
        { id: 't', page: 0, kind: 'text', x: 1, baselineY: 2, fontSize: 12, color: 'black', text: 'Ada Obi' },
        { id: 'i', page: 0, kind: 'image', rect: { x: 0, y: 0, w: 5, h: 5 }, mime: 'image/png', bytes: new Uint8Array([1, 2, 3]), isSignature: true },
        { id: 'k', page: 1, kind: 'ink', rect: { x: 0, y: 0, w: 5, h: 5 }, ink: { paths: ['M0 0Z'], box: { w: 1, h: 1 } }, color: 'blue', isSignature: true },
        { id: 's', page: 0, kind: 'stroke', tool: 'marker', points: [{ x: 1, y: 1, pressure: 0.5 }], width: 8, color: 'yellow' },
        { id: 'r', page: 0, kind: 'rect', rect: { x: 0, y: 0, w: 5, h: 5 }, color: null, fill: 'white' },
      ],
      fields: { name: 'Ada', agree: true },
    };
    await open('e', 1);
    await updateRecent('e', { state, unsaved: true, thumb: new Blob(['jpg'], { type: 'image/jpeg' }) }, 2);
    const got = (await getRecent('e'))!;
    expect(got.state.items).toHaveLength(5);
    const img = got.state.items[1];
    expect(img.kind === 'image' && Array.from(img.bytes)).toEqual([1, 2, 3]);
    expect(got.state.fields).toEqual({ name: 'Ada', agree: true });
    expect(await got.thumb!.text()).toBe('jpg');
    expect(got.unsaved).toBe(true);
  });

  it('a thumbnail added later does not count as an edit', async () => {
    await open('t', 100);
    await updateRecent('t', { thumb: new Blob(['x']) });
    expect((await getRecent('t'))!.updatedAt).toBe(100);
  });

  it('updating a PDF that is no longer kept does nothing', async () => {
    await updateRecent('gone', { unsaved: true }, 5);
    expect(await listRecents()).toEqual([]);
  });

  it('removes one, and clears all', async () => {
    await open('a', 1);
    await open('b', 2);
    await open('c', 3);
    await removeRecent('b');
    expect((await listRecents()).map((r) => r.id)).toEqual(['c', 'a']);
    await clearRecents();
    expect(await listRecents()).toEqual([]);
  });
});
