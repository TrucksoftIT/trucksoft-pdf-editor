// Shared between the service worker (src/sw.ts), which puts a PDF shared from another Android app
// here, and the page (src/ui/sharedFile.ts), which takes it out and deletes it on start.
export const SHARE_TARGET_PATH = '/share-target';
export const SHARE_INBOX_CACHE = 'share-inbox';
// The one key in that cache. It is never requested over the network; it only names the entry.
export const SHARE_INBOX_KEY = '/share-inbox/file';
// The file's name travels as a header on the stored response, URI-encoded so any name fits in one.
export const SHARE_NAME_HEADER = 'X-Shared-File-Name';
