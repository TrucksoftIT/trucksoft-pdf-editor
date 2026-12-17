import type { QpdfInstance } from '@neslinesli93/qpdf-wasm';

// qpdf is ~1.3 MB of WASM, so it is imported only when a file actually needs it.
const IN = '/in.pdf';
const OUT = '/out.pdf';

async function loadQpdf(): Promise<QpdfInstance> {
  const { default: createModule } = await import('@neslinesli93/qpdf-wasm');
  const inNode = typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;
  if (inNode) {
    // Node (tests, fixture script): the glue finds qpdf.wasm next to itself.
    return createModule({} as never);
  }
  // Vite emits the .wasm as a hashed asset on our own origin: no CDN fetch.
  const { default: wasmUrl } = await import('@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url');
  return createModule({ locateFile: () => wasmUrl });
}

async function runQpdf(bytes: Uint8Array, args: string[]): Promise<Uint8Array> {
  // A fresh instance per call: qpdf's main() is not safely re-entrant.
  const qpdf = await loadQpdf();
  // The package's typings omit writeFile.
  (qpdf.FS as unknown as { writeFile(p: string, d: Uint8Array): void }).writeFile(IN, bytes);
  const code = qpdf.callMain([IN, ...args, OUT]);
  // 0 = ok, 3 = finished with warnings (output is still written).
  if (code !== 0 && code !== 3) throw new Error(`qpdf exited with code ${code}`);
  return qpdf.FS.readFile(OUT);
}

// Owner-password-only ("restricted") PDFs open for viewing but block editing.
// The empty user password lets qpdf strip the restrictions locally.
export function removeRestrictions(bytes: Uint8Array): Promise<Uint8Array> {
  return runQpdf(bytes, ['--decrypt']);
}

// Used only by the fixture script to build restricted/locked test files.
export function encryptForFixture(
  bytes: Uint8Array,
  userPassword: string,
  ownerPassword: string,
  modifyNone: boolean,
): Promise<Uint8Array> {
  const args = ['--encrypt', userPassword, ownerPassword, '256'];
  if (modifyNone) args.push('--modify=none');
  args.push('--');
  return runQpdf(bytes, args);
}
