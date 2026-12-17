import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Bundled worker, served from our own origin: nothing is fetched from a CDN.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export * from 'pdfjs-dist';
