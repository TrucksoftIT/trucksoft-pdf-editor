import type { InkData } from '../model/types';
import { SIGNATURES as STORE, withDb } from '../storage/db';

// Signatures are stored only in this browser's IndexedDB: they are never sent anywhere.
export type SavedSignature = { id: string; name: string; createdAt: number } & (
  | { kind: 'ink'; ink: InkData }
  | { kind: 'image'; png: Uint8Array; w: number; h: number }
);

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
