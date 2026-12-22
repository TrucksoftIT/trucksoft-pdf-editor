import { SHARE_INBOX_CACHE, SHARE_INBOX_KEY, SHARE_NAME_HEADER } from '../lib/shareInbox';

// Android's "Share to PDF Editor": the service worker (src/sw.ts) received the PDF, put it in the share
// inbox and sent the app to /?shared=1. This takes it out and deletes it straight away, so a person's
// file is held by the worker only until the editor opens it. Every start also deletes whatever an
// earlier, interrupted share left behind, without opening it: only a share that just happened opens.
let taken: Promise<File | null> | null = null;

async function takeSharedFile(): Promise<File | null> {
  const shared = new URLSearchParams(window.location.search).get('shared') === '1';
  // Back to the plain address, so a reload or a bookmark never looks for a share again.
  if (shared) window.history.replaceState(window.history.state, '', '/');
  if (!('caches' in window)) return null;
  try {
    const res = shared ? await caches.match(SHARE_INBOX_KEY, { cacheName: SHARE_INBOX_CACHE }) : undefined;
    // Read into memory before the entry is deleted below.
    const bytes = res ? await res.arrayBuffer() : null;
    const name = res ? decodeURIComponent(res.headers.get(SHARE_NAME_HEADER) ?? 'shared.pdf') : '';
    const type = res?.headers.get('Content-Type') ?? 'application/pdf';
    await caches.delete(SHARE_INBOX_CACHE);
    return bytes && bytes.byteLength > 0 ? new File([bytes], name, { type }) : null;
  } catch (e) {
    console.error('Reading the shared file failed', e);
    await caches.delete(SHARE_INBOX_CACHE).catch(() => {});
    return null;
  }
}

// Once per page load (React's StrictMode runs effects twice in development); the caller opens the file.
export function sharedFile(): Promise<File | null> {
  taken ??= takeSharedFile();
  return taken;
}
