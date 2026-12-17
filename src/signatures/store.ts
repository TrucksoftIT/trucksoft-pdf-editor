import { openDB, type IDBPDatabase } from 'idb';
import type { InkData } from '../model/types';

// Signatures are stored only in this browser's IndexedDB: they are never sent anywhere.
export type SavedSignature = { id: string; name: string; createdAt: number } & (
  | { kind: 'ink'; ink: InkData }
  | { kind: 'image'; png: Uint8Array; w: number; h: number }
);

const DB_NAME = 'ts-pdf-editor';
const STORE = 'signatures';

let dbPromise: Promise<IDBPDatabase> | null = null;

// Forget the cached connection (closing it if it is still open) so the next call opens a fresh one.
function reset(p: Promise<IDBPDatabase> | null = dbPromise): void {
  if (!p || dbPromise !== p) return;
  dbPromise = null;
  p.then((d) => d.close()).catch(() => {});
}

function db(): Promise<IDBPDatabase> {
  if (dbPromise) return dbPromise;
  const p: Promise<IDBPDatabase> = openDB(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore(STORE, { keyPath: 'id' });
    },
    // iOS Safari closes idle IndexedDB connections; every later call on the old handle would fail.
    terminated: () => reset(p),
    // Another tab wants a newer version: step aside, and reopen on the next call.
    blocking: () => reset(p),
  });
  dbPromise = p;
  // A failed open (private mode, blocked) must be retried next time, not cached forever.
  p.catch(() => reset(p));
  return p;
}

// Runs an operation, and once more on a fresh connection if it fails: a connection the browser has
// closed under us (not always announced by `terminated`) throws InvalidStateError on every use.
// Each operation is idempotent, so repeating one that half-succeeded is harmless.
async function withDb<T>(op: (d: IDBPDatabase) => Promise<T>): Promise<T> {
  const p = db();
  try {
    return await op(await p);
  } catch {
    reset(p);
    return op(await db());
  }
}

export async function listSignatures(): Promise<SavedSignature[]> {
  const all = (await withDb((d) => d.getAll(STORE))) as SavedSignature[];
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveSignature(s: SavedSignature): Promise<void> {
  await withDb((d) => d.put(STORE, s));
}

export async function renameSignature(id: string, name: string): Promise<void> {
  await withDb(async (d) => {
    const tx = d.transaction(STORE, 'readwrite');
    const cur = (await tx.store.get(id)) as SavedSignature | undefined;
    if (cur) await tx.store.put({ ...cur, name });
    await tx.done;
  });
}

export async function deleteSignature(id: string): Promise<void> {
  await withDb((d) => d.delete(STORE, id));
}

// Asks the browser not to evict the library under storage pressure. Never throws: many browsers
// (and non-secure contexts) have no navigator.storage at all.
export async function requestPersistence(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.persist !== 'function') return false;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
