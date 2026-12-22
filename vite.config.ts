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

export default defineConfig({
  plugins: [
    react(),
    standardFonts(),
    cspMeta(),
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
      },
      workbox: {
        // Precache build output only: the app, its lazy chunks, the pdf.js worker, qpdf's wasm, fonts and icons.
        globPatterns: ['**/*.{html,js,mjs,css,wasm,svg,png,ttf,pfb,webmanifest}'],
        // Workbox skips files over 2 MiB by default; the qpdf wasm and the pdf.js worker are 1.3 to 1.4 MB and may grow.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // No runtime caching at all: PDFs, signatures and blob: URLs are never stored by the worker, and
        // /api-style requests do not exist. Everything the worker serves came from the build.
        runtimeCaching: [],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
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
