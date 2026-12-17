import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CSP, CSP_META } from '../../deploy/csp';

describe('Content-Security-Policy', () => {
  it('is the exact header in the Caddy snippet IT deploys', () => {
    const snippet = readFileSync('deploy/Caddyfile.snippet', 'utf8');
    expect(snippet).toContain(`Content-Security-Policy "${CSP}"`);
  });

  it('allows nothing but our own origin for scripts, connections and fonts', () => {
    expect(CSP).toMatch(/default-src 'self';/);
    expect(CSP).toMatch(/connect-src 'self';/);
    expect(CSP).toMatch(/font-src 'self';/);
    expect(CSP).not.toMatch(/https?:|(?<!wasm-)unsafe-eval|\*/);
  });

  it('a missing /assets file is a 404, not index.html, and the shell is always revalidated', () => {
    const snippet = readFileSync('deploy/Caddyfile.snippet', 'utf8');
    // A block runs to its closing brace on a line of its own ({path} has braces too).
    const block = (head: string) => snippet.match(new RegExp(`\\t${head} \\{\\r?\\n([\\s\\S]*?)\\r?\\n\\t\\}`))?.[1] ?? '';
    const assets = block('handle /assets/\\*');
    expect(assets).toContain('file_server');
    expect(assets).toContain('immutable');
    expect(assets).not.toContain('try_files');
    const fallback = block('handle');
    expect(fallback).toContain('try_files {path} /index.html');
    expect(fallback).toContain('Cache-Control "no-cache"');
    // Exactly one SPA fallback, and it is the catch-all block above.
    expect(snippet.match(/try_files/g)).toHaveLength(1);
  });

  it('the service worker and manifest are revalidated, never answered with index.html', () => {
    const snippet = readFileSync('deploy/Caddyfile.snippet', 'utf8');
    const pwa = snippet.match(/\thandle @pwa \{\r?\n([\s\S]*?)\r?\n\t\}/)?.[1] ?? '';
    expect(snippet).toMatch(/@pwa path [^\r\n]*\/sw\.js[^\r\n]*\/manifest\.webmanifest/);
    expect(pwa).toContain('Cache-Control "no-cache"');
    expect(pwa).toContain('file_server');
    expect(pwa).not.toContain('try_files');
    expect(snippet).toMatch(/header @manifest Content-Type "application\/manifest\+json"/);
  });

  it('meta fallback drops frame-ancestors, which browsers ignore in <meta>', () => {
    expect(CSP_META).not.toContain('frame-ancestors');
    expect(CSP.startsWith(CSP_META)).toBe(true);
  });
});
