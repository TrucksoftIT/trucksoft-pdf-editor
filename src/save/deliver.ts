import type { FieldValue, Item } from '../model/types';

const FONT_URL = '/fonts/NotoSans-Regular.ttf';

export function outputName(original: string, items: Item[]): string {
  const base = original.replace(/\.pdf$/i, '');
  const signed = items.some((i) => (i.kind === 'ink' || i.kind === 'image') && i.isSignature);
  return `${base}${signed ? '-signed' : '-edited'}.pdf`;
}

// Every string the exporter draws with the font: typed text and the values of text fields.
// Dropdown, list and radio values are chosen from the PDF's own options, never drawn with our font.
export function collectText(items: Item[], fields: Record<string, FieldValue>, textFieldNames: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const i of items) if (i.kind === 'text') out.push(i.text);
  for (const [name, v] of Object.entries(fields)) if (typeof v === 'string' && textFieldNames.has(name)) out.push(v);
  return out;
}

// Phones and tablets get a share sheet; computers always download. Desktop Chrome on Windows
// reports canShare({files}) as true, but a computer user expects the file in Downloads.
export function isPhoneLike(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

// Both are started as soon as the editor opens (see SaveBar), not at the first save: a redeploy that
// replaces the hashed files while someone is editing would otherwise leave Save fetching a chunk that
// is gone. Each is fetched once; a failure is forgotten so the next call tries again.
let exportJob: Promise<typeof import('../pdf/export')> | null = null;
export function loadExporter(): Promise<typeof import('../pdf/export')> {
  exportJob ??= import('../pdf/export').catch((e) => {
    exportJob = null;
    throw e;
  });
  return exportJob;
}

let fontJob: Promise<Uint8Array> | null = null;
export function loadFontBytes(): Promise<Uint8Array> {
  fontJob ??= fetch(FONT_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`font ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => new Uint8Array(b))
    .catch((e) => {
      fontJob = null; // a failed load must not poison later attempts
      throw e;
    });
  return fontJob;
}

const pdfFile = (bytes: Uint8Array, name: string) =>
  // Copy into a plain ArrayBuffer-backed view: File's typings reject a possibly-shared buffer.
  new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });

// Asked with the real file where there is one: a browser may share PDFs but not images, or the reverse.
export function canShareFiles(file: File = pdfFile(new Uint8Array(), 'probe.pdf')): boolean {
  try {
    return navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

export async function shareFile(file: File): Promise<'shared' | 'cancelled'> {
  try {
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (e) {
    // Closing the share sheet rejects with AbortError; that is a choice, not a failure.
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    throw e;
  }
}

export const sharePdf = (bytes: Uint8Array, name: string) => shareFile(pdfFile(bytes, name));

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in some browsers; give it time to start.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const downloadPdf = (bytes: Uint8Array, name: string) => downloadBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), name);
