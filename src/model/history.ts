import type { EditorState, FieldValue, Item } from './types';

export type Action =
  | { type: 'add'; item: Item } | { type: 'update'; id: string; patch: Partial<Item> } | { type: 'remove'; id: string }
  | { type: 'removeMany'; ids: string[] } // one undo step; an empty list is a no-op (no history entry)
  | { type: 'setField'; name: string; value: FieldValue } | { type: 'undo' } | { type: 'redo' } | { type: 'reset' };
export type History = { past: EditorState[]; present: EditorState; future: EditorState[] };

export const HISTORY_LIMIT = 100;

export function initialHistory(): History {
  return { past: [], present: { items: [], fields: {} }, future: [] };
}

// Every state is treated as immutable, so past entries can share items with
// the present without copying.
function commit(h: History, next: EditorState): History {
  const past = [...h.past, h.present];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { past, present: next, future: [] };
}

function isBlankText(item: Item): boolean {
  return item.kind === 'text' && item.text.trim() === '';
}

export function historyReducer(h: History, a: Action): History {
  switch (a.type) {
    case 'add':
      // A text box tapped open and left empty must leave nothing behind (no item, no undo step).
      if (isBlankText(a.item)) return h;
      return commit(h, { ...h.present, items: [...h.present.items, a.item] });
    case 'update': {
      const old = h.present.items.find((i) => i.id === a.id);
      if (!old) return h;
      // Only keys the item already owns may change: a cross-kind patch (e.g. `rect` on text) or a
      // `tool` switch would otherwise yield an item whose fields no longer match its kind.
      // undefined values are skipped so a stray `{ text: undefined }` can't blank or crash an item.
      const updated: Record<string, unknown> = { ...old };
      for (const [k, v] of Object.entries(a.patch)) {
        if (v === undefined || k === 'id' || k === 'kind' || k === 'tool') continue;
        // A box's fill is optional, so a box drawn without one must still accept it.
        if (Object.prototype.hasOwnProperty.call(old, k) || (k === 'fill' && old.kind === 'rect')) updated[k] = v;
      }
      const items = isBlankText(updated as Item)
        ? h.present.items.filter((i) => i.id !== a.id)
        : h.present.items.map((i) => (i.id === a.id ? (updated as Item) : i));
      return commit(h, { ...h.present, items });
    }
    case 'remove':
      return historyReducer(h, { type: 'removeMany', ids: [a.id] });
    case 'removeMany': {
      const gone = new Set(a.ids);
      if (!h.present.items.some((i) => gone.has(i.id))) return h;
      return commit(h, { ...h.present, items: h.present.items.filter((i) => !gone.has(i.id)) });
    }
    case 'setField':
      if (h.present.fields[a.name] === a.value) return h;
      return commit(h, { ...h.present, fields: { ...h.present.fields, [a.name]: a.value } });
    case 'undo': {
      if (h.past.length === 0) return h;
      return {
        past: h.past.slice(0, -1),
        present: h.past[h.past.length - 1],
        future: [h.present, ...h.future],
      };
    }
    case 'redo': {
      if (h.future.length === 0) return h;
      return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
    }
    case 'reset':
      return initialHistory();
  }
}
