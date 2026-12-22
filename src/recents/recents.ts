import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { EditorState } from '../model/types';
import {
  MAX_RECENT_BYTES, clearRecents, expireRecents, getRecent, listRecents, pdfHash, recordOpened, removeRecent, updateRecent, type RecentPdf,
} from './store';

// Recent PDFs are opt-in: office computers can be shared, so nothing is kept unless the person switches
// it on, and switching it off deletes everything kept. Every call here is best effort: a full disk, a
// private window or a broken database is logged and ignored, so editing never fails because of it.

const SETTING = 'pdfedit.recents';

export function recentsOn(): boolean {
  try {
    return localStorage.getItem(SETTING) === '1';
  } catch {
    return false;
  }
}

// One operation at a time, in the order asked: an edit saved right after opening must land after the
// entry is created, and the home page must list only once the last edit before Close is written.
let queue: Promise<unknown> = Promise.resolve();
function run<T>(what: string, op: () => Promise<T>, fallback: T): Promise<T> {
  const next = queue.then(op).catch((e) => {
    console.error(`Recent PDFs: ${what} failed`, e);
    return fallback;
  });
  queue = next;
  return next;
}

// Each write checks the switch when it runs, not when it was asked for, so nothing queued before the
// switch went off can write afterwards.
const ifOn = (op: () => Promise<void>) => () => (recentsOn() ? op() : Promise.resolve());

export async function setRecentsOn(on: boolean): Promise<void> {
  try {
    if (on) localStorage.setItem(SETTING, '1');
    else localStorage.removeItem(SETTING);
  } catch (e) {
    console.error('Recent PDFs: saving the setting failed', e);
  }
  if (!on) await run('clearing', clearRecents, undefined);
}

// The id a PDF would be kept under, or null when it will not be kept (switched off, too big, no crypto).
export async function keepId(bytes: Uint8Array): Promise<string | null> {
  if (!recentsOn() || bytes.byteLength > MAX_RECENT_BYTES) return null;
  try {
    return await pdfHash(bytes);
  } catch (e) {
    console.error('Recent PDFs: hashing failed', e);
    return null;
  }
}

// A PDF opened from a file is now in the editor: keep it, then add its thumbnail once drawn.
export function noteOpened(id: string, fileName: string, bytes: Uint8Array, doc: PDFDocumentProxy): void {
  const pdf = new Blob([bytes], { type: 'application/pdf' });
  void run('recording', ifOn(() => recordOpened({ id, fileName, pdf, byteSize: bytes.byteLength }, Date.now())), undefined);
  void import('./thumbnail')
    .then((m) => m.renderThumb(doc))
    .then((thumb) => thumb && run('adding the thumbnail', ifOn(() => updateRecent(id, { thumb })), undefined))
    // The document may be closed before page 1 is drawn: the tile then shows no picture.
    .catch((e) => console.warn('Recent PDFs: no thumbnail', e));
}

export function saveEdits(id: string, state: EditorState, unsaved: boolean): Promise<void> {
  return run('saving edits', ifOn(() => updateRecent(id, { state, unsaved }, Date.now())), undefined);
}

export const listKept = (): Promise<RecentPdf[]> => run('listing', () => (recentsOn() ? listRecents() : Promise.resolve([])), []);
export const getKept = (id: string): Promise<RecentPdf | undefined> => run('reading', () => getRecent(id), undefined);
export const forget = (id: string): Promise<void> => run('removing', () => removeRecent(id), undefined);
export const forgetAll = (): Promise<void> => run('clearing', clearRecents, undefined);
export const expireOld = (): Promise<void> => run('expiring', ifOn(() => expireRecents(Date.now())), undefined);
