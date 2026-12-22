import 'fake-indexeddb/auto';
import { it, expect, vi } from 'vitest';
import { openDB } from 'idb';

it('a version 1 database with saved signatures upgrades to version 2 and keeps them', async () => {
  // What every copy of the app before Recent PDFs left behind: version 1 with only "signatures".
  const v1 = await openDB('ts-pdf-editor', 1, { upgrade: (d) => void d.createObjectStore('signatures', { keyPath: 'id' }) });
  await v1.put('signatures', { id: 'sig1', name: 'Work', createdAt: 5, kind: 'ink', ink: { paths: ['M0 0Z'], box: { w: 2, h: 1 } } });
  v1.close();

  vi.resetModules();
  const signatures = await import('../../src/signatures/store');
  const recents = await import('../../src/recents/store');
  expect((await signatures.listSignatures()).map((s) => s.name)).toEqual(['Work']);
  expect(await recents.listRecents()).toEqual([]);
  await recents.recordOpened({ id: 'h', fileName: 'a.pdf', pdf: new Blob(['%PDF']), byteSize: 4 }, 1);
  expect((await recents.listRecents()).map((r) => r.id)).toEqual(['h']);

  const after = await openDB('ts-pdf-editor');
  expect(after.version).toBe(2);
  expect([...after.objectStoreNames].sort()).toEqual(['recents', 'signatures']);
  after.close();
});

it('a version 1 database with no stores at all (an empty one some tool created) still gets both', async () => {
  await new Promise((r) => {
    const req = indexedDB.deleteDatabase('ts-pdf-editor');
    req.onsuccess = req.onerror = r;
  });
  (await openDB('ts-pdf-editor', 1)).close();
  vi.resetModules();
  const signatures = await import('../../src/signatures/store');
  const recents = await import('../../src/recents/store');
  expect(await signatures.listSignatures()).toEqual([]);
  expect(await recents.listRecents()).toEqual([]);
});
