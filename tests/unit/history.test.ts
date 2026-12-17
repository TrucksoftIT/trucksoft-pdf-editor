import { describe, it, expect } from 'vitest';
import { HISTORY_LIMIT, historyReducer, initialHistory, type History } from '../../src/model/history';
import type { Item } from '../../src/model/types';

const text = (id: string, t = 'hello'): Item => ({
  id, page: 0, kind: 'text', x: 10, baselineY: 20, fontSize: 12, color: 'blue', text: t,
});
const box = (id: string): Item => ({
  id, page: 0, kind: 'rect', rect: { x: 0, y: 0, w: 5, h: 5 }, color: 'red',
});

describe('history', () => {
  it('a box takes a fill colour (even one made before fills existed), and Undo takes it away', () => {
    let h = historyReducer(initialHistory(), { type: 'add', item: box('b') });
    h = historyReducer(h, { type: 'update', id: 'b', patch: { fill: 'green' } as Partial<Item> });
    expect(h.present.items[0]).toMatchObject({ kind: 'rect', fill: 'green', color: 'red' });
    h = historyReducer(h, { type: 'update', id: 'b', patch: { fill: null } as Partial<Item> });
    expect(h.present.items[0]).toMatchObject({ fill: null });
    h = historyReducer(h, { type: 'undo' });
    expect(h.present.items[0]).toMatchObject({ fill: 'green' });
    h = historyReducer(h, { type: 'undo' });
    expect(h.present.items[0]).not.toHaveProperty('fill');
    // Only boxes have a fill: a tick ignores the key.
    h = historyReducer(h, { type: 'add', item: { id: 't', page: 0, kind: 'tick', rect: { x: 0, y: 0, w: 5, h: 5 }, color: 'red' } });
    h = historyReducer(h, { type: 'update', id: 't', patch: { fill: 'green' } as Partial<Item> });
    expect(h.present.items[1]).not.toHaveProperty('fill');
  });

  it('a box outline can be none or white, and each change is one undo step', () => {
    let h = historyReducer(initialHistory(), { type: 'add', item: box('b') });
    h = historyReducer(h, { type: 'update', id: 'b', patch: { color: null } as Partial<Item> });
    expect(h.present.items[0]).toMatchObject({ color: null });
    h = historyReducer(h, { type: 'update', id: 'b', patch: { color: 'white', fill: 'white' } as Partial<Item> });
    expect(h.present.items[0]).toMatchObject({ color: 'white', fill: 'white' });
    h = historyReducer(h, { type: 'undo' });
    expect(h.present.items[0]).toMatchObject({ color: null });
    h = historyReducer(h, { type: 'undo' });
    expect(h.present.items[0]).toMatchObject({ color: 'red' });
  });

  it('add -> undo -> redo round trip', () => {
    const h0 = initialHistory();
    const h1 = historyReducer(h0, { type: 'add', item: text('a') });
    expect(h1.present.items).toHaveLength(1);
    const h2 = historyReducer(h1, { type: 'undo' });
    expect(h2.present.items).toHaveLength(0);
    expect(h2.future).toHaveLength(1);
    const h3 = historyReducer(h2, { type: 'redo' });
    expect(h3.present.items.map((i) => i.id)).toEqual(['a']);
  });

  it('a new edit after undo clears future', () => {
    let h = historyReducer(initialHistory(), { type: 'add', item: text('a') });
    h = historyReducer(h, { type: 'undo' });
    expect(h.future).toHaveLength(1);
    h = historyReducer(h, { type: 'add', item: text('b') });
    expect(h.future).toHaveLength(0);
    h = historyReducer(historyReducer(h, { type: 'add', item: text('c') }), { type: 'undo' });
    h = historyReducer(h, { type: 'update', id: 'b', patch: { x: 99 } });
    expect(h.future).toHaveLength(0);
  });

  it('adding a blank text item is a no-op returning the same history', () => {
    const h = initialHistory();
    expect(historyReducer(h, { type: 'add', item: text('a', '   ') })).toBe(h);
    expect(historyReducer(h, { type: 'add', item: text('a', '') })).toBe(h);
  });

  it('update that blanks a text item removes it as one undo step', () => {
    const h1 = historyReducer(initialHistory(), { type: 'add', item: text('a', 'Ada') });
    const h2 = historyReducer(h1, { type: 'update', id: 'a', patch: { text: '  ' } as Partial<Item> });
    expect(h2.present.items).toHaveLength(0);
    const h3 = historyReducer(h2, { type: 'undo' });
    expect(h3.present.items).toHaveLength(1);
    expect((h3.present.items[0] as Extract<Item, { kind: 'text' }>).text).toBe('Ada');
  });

  it('update changes the item and ignores a differing kind', () => {
    const h1 = historyReducer(initialHistory(), { type: 'add', item: text('a') });
    const h2 = historyReducer(h1, { type: 'update', id: 'a', patch: { x: 50, kind: 'tick' } as unknown as Partial<Item> });
    const it = h2.present.items[0];
    expect(it.kind).toBe('text');
    expect((it as Extract<Item, { kind: 'text' }>).x).toBe(50);
  });

  it('does not mutate the previous present or its items', () => {
    const h1 = historyReducer(initialHistory(), { type: 'add', item: text('a') });
    const before = h1.present;
    const beforeItem = before.items[0];
    const h2 = historyReducer(h1, { type: 'update', id: 'a', patch: { x: 77 } as Partial<Item> });
    expect(h2.present).not.toBe(before);
    expect(before.items).toHaveLength(1);
    expect(before.items[0]).toBe(beforeItem);
    expect((beforeItem as Extract<Item, { kind: 'text' }>).x).toBe(10);
    expect(h2.past[h2.past.length - 1]).toBe(before);
  });

  it('caps past at HISTORY_LIMIT, dropping the oldest', () => {
    let h = initialHistory();
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = historyReducer(h, { type: 'add', item: box('b' + i) });
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0].items).toHaveLength(20);
  });

  it('reset empties everything', () => {
    let h = historyReducer(initialHistory(), { type: 'add', item: text('a') });
    h = historyReducer(h, { type: 'setField', name: 'f', value: 'x' });
    h = historyReducer(h, { type: 'undo' });
    h = historyReducer(h, { type: 'reset' });
    expect(h).toEqual(initialHistory());
  });

  it('removeMany of three ids is one undo step; [] is a no-op', () => {
    let h: History = initialHistory();
    for (const id of ['a', 'b', 'c', 'd']) h = historyReducer(h, { type: 'add', item: box(id) });
    expect(historyReducer(h, { type: 'removeMany', ids: [] })).toBe(h);
    const h2 = historyReducer(h, { type: 'removeMany', ids: ['a', 'b', 'c'] });
    expect(h2.present.items.map((i) => i.id)).toEqual(['d']);
    expect(historyReducer(h2, { type: 'undo' }).present.items).toHaveLength(4);
  });

  it('returns the same history for unknown ids and empty undo/redo', () => {
    const h = historyReducer(initialHistory(), { type: 'add', item: box('a') });
    expect(historyReducer(h, { type: 'update', id: 'zz', patch: {} })).toBe(h);
    expect(historyReducer(h, { type: 'remove', id: 'zz' })).toBe(h);
    expect(historyReducer(h, { type: 'redo' })).toBe(h);
    const i = initialHistory();
    expect(historyReducer(i, { type: 'undo' })).toBe(i);
  });

  it('remove is undoable', () => {
    const h1 = historyReducer(initialHistory(), { type: 'add', item: box('a') });
    const h2 = historyReducer(h1, { type: 'remove', id: 'a' });
    expect(h2.present.items).toHaveLength(0);
    expect(historyReducer(h2, { type: 'undo' }).present.items).toHaveLength(1);
  });

  it('setField records history, and an unchanged value returns the same history', () => {
    const h1 = historyReducer(initialHistory(), { type: 'setField', name: 'f', value: 'x' });
    expect(h1.present.fields).toEqual({ f: 'x' });
    expect(historyReducer(h1, { type: 'setField', name: 'f', value: 'x' })).toBe(h1);
    const h2 = historyReducer(h1, { type: 'setField', name: 'f', value: true });
    expect(historyReducer(h2, { type: 'undo' }).present.fields).toEqual({ f: 'x' });
  });

  it('drops patch keys the item does not own and never changes tool', () => {
    let h = historyReducer(initialHistory(), { type: 'add', item: text('t') });
    h = historyReducer(h, { type: 'add', item: box('r') });
    const stroke: Item = { id: 's', page: 0, kind: 'stroke', tool: 'pen', points: [], width: 2, color: 'blue' };
    h = historyReducer(h, { type: 'add', item: stroke });
    const rect = { x: 1, y: 1, w: 1, h: 1 };
    h = historyReducer(h, { type: 'update', id: 't', patch: { rect } as Partial<Item> });
    h = historyReducer(h, { type: 'update', id: 'r', patch: { text: '  ' } as Partial<Item> });
    h = historyReducer(h, { type: 'update', id: 's', patch: { tool: 'marker' } as Partial<Item> });
    const by = (id: string) => h.present.items.find((i) => i.id === id)!;
    expect(by('t')).not.toHaveProperty('rect');
    expect(by('r')).toBeDefined();
    expect(by('r')).not.toHaveProperty('text');
    expect((by('s') as Extract<Item, { kind: 'stroke' }>).tool).toBe('pen');
  });

  it('ignores undefined patch values', () => {
    const h1 = historyReducer(initialHistory(), { type: 'add', item: text('a', 'Ada') });
    const h2 = historyReducer(h1, { type: 'update', id: 'a', patch: { text: undefined } as Partial<Item> });
    expect((h2.present.items[0] as Extract<Item, { kind: 'text' }>).text).toBe('Ada');
  });
});
