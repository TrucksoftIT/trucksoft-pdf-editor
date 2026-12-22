/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VitePWA } from 'vite-plugin-pwa';
import { CSP, CSP_META } from './deploy/csp';

// Serves and ships pdf.js's standard fonts from our own origin (no CDN). They
// are not imported anywhere, so they need copying by hand.
function standardFonts(): Plugin {
  const dir = fileURLToPath(new URL('./node_modules/pdfjs-dist/standard_fonts/', import.meta.url));
  return {
    name: 'standard-fonts',
    configureServer(server) {
      server.middlewares.use('/standard_fonts/', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '').split('?')[0].replace(/^\//, ''));
        if (!name || name.includes('/') || name.includes('..')) return next();
        try {
          res.end(readFileSync(join(dir, name)));
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const name of readdirSync(dir)) {
        this.emitFile({ type: 'asset', fileName: `standard_fonts/${name}`, source: readFileSync(join(dir, name)) });
      }
    },
  };
}

// The meta fallback is build-only: the dev server's React refresh preamble is an inline script.
function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_META }, injectTo: 'head-prepend' }],
  };
}

// e2e only (vite preview, never in dist/): a request for /sw.js carrying the e2e-next-sw cookie gets the
// built worker plus a few bytes, the way a deploy changes it. The browser's own update check for a worker
// cannot be routed by Playwright, so this is how tests/e2e/pwa.spec.ts checks the "new version" flow.
function e2eNextServiceWorker(): Plugin {
  return {
    name: 'e2e-next-sw',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.url ?? '').split('?')[0] !== '/sw.js' || !/(?:^|;\s*)e2e-next-sw=1(?:;|$)/.test(req.headers.cookie ?? '')) return next();
        const sw = readFileSync(join(server.config.root, server.config.build.outDir, 'sw.js'), 'utf8');
        res.setHeader('Content-Type', 'text/javascript');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Content-Security-Policy', CSP);
        res.end(`${sw}\nself.addEventListener('message', (e) => { if (e.data === 'which') e.source.postMessage('next'); });\n`);
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    standardFonts(),
    cspMeta(),
    e2eNextServiceWorker(),
    VitePWA({
      // 'prompt': a new version waits until the person taps Reload, so edits are never lost to it.
      registerType: 'prompt',
      // The app registers it itself (src/ui/PwaStatus.tsx); no extra registerSW.js to serve or cache.
      injectRegister: false,
      manifest: {
        name: 'TruckSoft PDF Editor',
        short_name: 'PDF Editor',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#1170B8',
        background_color: '#eceef1',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Installed on a computer (Chrome, Edge), the app is offered under "Open with" for PDFs; the file
        // arrives through window.launchQueue (src/ui/launchQueue.ts) and never leaves the device.
        file_handlers: [{ action: '/', accept: { 'application/pdf': ['.pdf'] } }],
        // Each opened PDF gets its own window, so it can never replace a document with unsaved edits.
        launch_handler: { client_mode: 'navigate-new' },
        // Installed on Android, the app is listed in the Share sheet for PDFs. Chrome POSTs the file to
        // /share-target, where the service worker (src/sw.ts) hands it to the page; it never leaves the phone.
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'file', accept: ['application/pdf', '.pdf'] }] },
        },
      },
      // Our own worker (src/sw.ts) instead of a generated one: Android's share target is a POST navigation,
      // which only hand-written code can answer. The build bundles workbox into it (no CDN, no import)
      // and injects the precache list.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        // Precache build output only: the app, its lazy chunks, the pdf.js worker, qpdf's wasm, fonts and icons.
        globPatterns: ['**/*.{html,js,mjs,css,wasm,svg,png,ttf,pfb,webmanifest}'],
        // Workbox skips files over 2 MiB by default; the qpdf wasm and the pdf.js worker are 1.3 to 1.4 MB and may grow.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // One classic script, as before: it registers as a classic worker, which every browser runs.
        rollupFormat: 'iife',
      },
      // The dev preview must not be controlled by a worker.
      devOptions: { enabled: false },
    }),
  ],
  // The e2e suite runs against this, so a CSP violation anywhere in the app fails a test.
  preview: { headers: { 'Content-Security-Policy': CSP } },
  test: {
    environment: 'node',
    // open.ts imports the browser pdf.js entry; tests swap in the Node build.
    alias: [{ find: /^\.\/pdfjs$/, replacement: fileURLToPath(new URL('./tests/support/pdfjs-node.ts', import.meta.url)) }],
    include: ['tests/unit/**/*.test.ts'],
    passWithNoTests: true,
  },
});
