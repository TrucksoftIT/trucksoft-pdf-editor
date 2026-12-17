// Vitest runs in Node, where the browser build of pdf.js and its bundled worker
// URL don't apply. The legacy build runs in Node with its in-process fake worker.
export * from 'pdfjs-dist/legacy/build/pdf.mjs';
