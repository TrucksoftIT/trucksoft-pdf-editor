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

  it('meta fallback drops frame-ancestors, which browsers ignore in <meta>', () => {
    expect(CSP_META).not.toContain('frame-ancestors');
    expect(CSP.startsWith(CSP_META)).toBe(true);
  });
});
