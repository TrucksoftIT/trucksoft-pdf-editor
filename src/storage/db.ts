import { openDB, type IDBPDatabase } from 'idb';

// The app's one IndexedDB database, on this device only: nothing in it is ever sent anywhere.
//   v1: "signatures" (the signature library)
//   v2: + "recents" (Recent PDFs, only while the person has switched them on)
const DB_NAME = 'ts-pdf-editor';
const DB_VERSION = 2;
export const SIGNATURES = 'signatures';
export const RECENTS = 'recents';

let dbPromise: Promise<IDBPDatabase> | null = null;

// Forget the cached connection (closing it if it is still open) so the next call opens a fresh one.
function reset(p: Promise<IDBPDatabase> | null = dbPromise): void {
  if (!p || dbPromise !== p) return;
  dbPromise = null;
  p.then((d) => d.close()).catch(() => {});
}

function db(): Promise<IDBPDatabase> {
  if (dbPromise) return dbPromise;
  const p: Promise<IDBPDatabase> = openDB(DB_NAME, DB_VERSION, {
    // Additive only, and by store name rather than old version: an upgrade must never touch the signatures
    // a person already has, and a database left at v1 with no stores still ends up with both.
    upgrade(d) {
      if (!d.objectStoreNames.contains(SIGNATURES)) d.createObjectStore(SIGNATURES, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(RECENTS)) d.createObjectStore(RECENTS, { keyPath: 'id' });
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
export async function withDb<T>(op: (d: IDBPDatabase) => Promise<T>): Promise<T> {
  const p = db();
  try {
    return await op(await p);
  } catch {
    reset(p);
    return op(await db());
  }
}
