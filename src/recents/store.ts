import type { IDBPDatabase } from 'idb';
import type { EditorState } from '../model/types';
import { RECENTS as STORE, withDb } from '../storage/db';

// Recent PDFs, kept only in this browser's IndexedDB and only while the person has switched them on.
// Nothing here is ever sent anywhere.
export type RecentPdf = {
  // SHA-256 of the PDF's bytes as it was opened, so opening the same file again finds its entry.
  id: string;
  fileName: string;
  // The file exactly as it was opened (before any edits), to reopen through the normal open path.
  pdf: Blob;
  // The edits as the person left them. Every item kind is plain data (image bytes are a Uint8Array),
  // so it is stored as is by structured clone.
  state: EditorState;
  // Edited since the last download or share ("Not saved yet").
  unsaved: boolean;
  // Page 1, small, for the tile; null until it is drawn (or if drawing it failed).
  thumb: Blob | null;
  // Last opened or edited: newest first, and what the 5-entry limit and 30-day expiry go by.
  updatedAt: number;
  byteSize: number;
};

export const MAX_RECENTS = 5;
export const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
// Bigger files are not kept: the editor works as normal, there is just no tile for them.
export const MAX_RECENT_BYTES = 50 * 1024 * 1024;

const EMPTY: EditorState = { items: [], fields: {} };

export async function pdfHash(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const newestFirst = (a: RecentPdf, b: RecentPdf) => b.updatedAt - a.updatedAt;

export async function listRecents(): Promise<RecentPdf[]> {
  const all = (await withDb((d) => d.getAll(STORE))) as RecentPdf[];
  return all.sort(newestFirst);
}

export async function getRecent(id: string): Promise<RecentPdf | undefined> {
  return (await withDb((d) => d.get(STORE, id))) as RecentPdf | undefined;
}

// Writes `entry`, then drops the least recently edited ones beyond MAX_RECENTS, all in one transaction.
async function putAndTrim(d: IDBPDatabase, make: (cur: RecentPdf | undefined) => RecentPdf | null, id: string): Promise<void> {
  const tx = d.transaction(STORE, 'readwrite');
  const cur = (await tx.store.get(id)) as RecentPdf | undefined;
  const next = make(cur);
  if (next) {
    await tx.store.put(next);
    const all = ((await tx.store.getAll()) as RecentPdf[]).sort(newestFirst);
    for (const old of all.slice(MAX_RECENTS)) await tx.store.delete(old.id);
  }
  await tx.done;
}

// A PDF was opened from a file (picker, drop, Open with, Share). The same file opened again moves to the
// top but keeps its stored edits: they are replaced only once the person edits this fresh copy.
export async function recordOpened(o: { id: string; fileName: string; pdf: Blob; byteSize: number }, now: number): Promise<void> {
  await withDb((d) =>
    putAndTrim(
      d,
      (cur) => ({
        id: o.id,
        fileName: o.fileName,
        pdf: o.pdf,
        byteSize: o.byteSize,
        state: cur?.state ?? EMPTY,
        unsaved: cur?.unsaved ?? false,
        thumb: cur?.thumb ?? null,
        updatedAt: now,
      }),
      o.id,
    ),
  );
}

// Changes a kept PDF. `editedAt` moves it to the top; leave it out for changes that are not edits (the
// thumbnail). A PDF that is no longer kept (removed, cleared, evicted) is left alone, never re-created.
export async function updateRecent(id: string, patch: Partial<Pick<RecentPdf, 'state' | 'unsaved' | 'thumb'>>, editedAt?: number): Promise<void> {
  await withDb((d) => putAndTrim(d, (cur) => (cur ? { ...cur, ...patch, updatedAt: editedAt ?? cur.updatedAt } : null), id));
}

export async function removeRecent(id: string): Promise<void> {
  await withDb((d) => d.delete(STORE, id));
}

export async function clearRecents(): Promise<void> {
  await withDb((d) => d.clear(STORE));
}

export async function expireRecents(now: number): Promise<void> {
  await withDb(async (d) => {
    const tx = d.transaction(STORE, 'readwrite');
    for (const r of (await tx.store.getAll()) as RecentPdf[]) if (now - r.updatedAt > MAX_AGE_MS) await tx.store.delete(r.id);
    await tx.done;
  });
}
