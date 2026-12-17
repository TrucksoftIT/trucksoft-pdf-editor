import { fileURLToPath } from 'node:url';

// Vitest runs in Node, where the browser build of pdf.js and its bundled worker
// URL don't apply. The legacy build runs in Node with its in-process fake worker.
export * from 'pdfjs-dist/legacy/build/pdf.mjs';

// Pointing at the real font folder keeps pdf.js from warning about
// non-embedded standard fonts (the fixtures use Helvetica).
export const standardFontDataUrl = fileURLToPath(new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url));
