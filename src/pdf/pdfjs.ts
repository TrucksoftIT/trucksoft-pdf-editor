// Legacy build on purpose: the modern pdfjs-dist 4.10 build uses newer JS APIs
// (e.g. Promise.withResolvers, Safari 17.4+) that older iPhones lack, and the
// legacy build polyfills them. Office phones are not all on the latest iOS, and
// the only cost is a slightly larger bundle.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

// Bundled worker, served from our own origin: nothing is fetched from a CDN.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// Same-origin copies of pdfjs-dist/standard_fonts (see vite.config.ts), so PDFs
// that name Helvetica etc. without embedding it render with real glyphs and
// without a CDN. Absolute because the worker, not the page, fetches them.
export const standardFontDataUrl = new URL(`${import.meta.env.BASE_URL}standard_fonts/`, location.href).href;

export * from 'pdfjs-dist/legacy/build/pdf.mjs';
