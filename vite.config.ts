/// <reference types="vitest" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
  plugins: [react(), standardFonts(), cspMeta()],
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
