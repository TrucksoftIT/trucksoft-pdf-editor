import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { deleteSignature, listSignatures, renameSignature, requestPersistence, saveSignature, type SavedSignature } from '../../src/signatures/store';

const ink = { paths: ['M0 0L1 1Z'], box: { w: 10, h: 5 } };
const mk = (id: string, createdAt: number): SavedSignature => ({ id, name: `Sig ${id}`, createdAt, kind: 'ink', ink });

beforeEach(async () => {
  for (const s of await listSignatures()) await deleteSignature(s.id);
});

describe('signature store', () => {
  it('saves and lists, newest first', async () => {
    await saveSignature(mk('a', 100));
    await saveSignature(mk('c', 300));
    await saveSignature(mk('b', 200));
    expect((await listSignatures()).map((s) => s.id)).toEqual(['c', 'b', 'a']);
  });

  it('keeps image signatures byte for byte', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    await saveSignature({ id: 'img', name: 'Photo', createdAt: 1, kind: 'image', png, w: 20, h: 10 });
    const [s] = await listSignatures();
    expect(s.kind === 'image' && Array.from(s.png)).toEqual(Array.from(png));
  });

  it('renames and persists the new name', async () => {
    await saveSignature(mk('a', 1));
    await renameSignature('a', 'Work');
    expect((await listSignatures())[0].name).toBe('Work');
  });

  it('renaming a missing id does nothing', async () => {
    await renameSignature('nope', 'x');
    expect(await listSignatures()).toEqual([]);
  });

  it('deletes', async () => {
    await saveSignature(mk('a', 1));
    await deleteSignature('a');
    expect(await listSignatures()).toEqual([]);
  });

  it('requestPersistence is false, not an error, when storage is unsupported', async () => {
    expect(await requestPersistence()).toBe(false);
  });
});
