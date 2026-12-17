/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    // open.ts imports the browser pdf.js entry; tests swap in the Node build.
    alias: [{ find: /^\.\/pdfjs$/, replacement: fileURLToPath(new URL('./tests/support/pdfjs-node.ts', import.meta.url)) }],
    include: ['tests/unit/**/*.test.ts'],
    passWithNoTests: true,
  },
});
