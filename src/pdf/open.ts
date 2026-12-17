import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import * as pdfjs from './pdfjs';
import type { PageGeom, Rotation } from '../model/types';

export type OpenResult =
  | { ok: true; bytes: Uint8Array; doc: PDFDocumentProxy; pages: PageGeom[]; hasDigitalSignature: boolean; wasRestricted: boolean }
  | { ok: false; reason: 'needs-password' | 'not-a-pdf' };

// Real files carry /Rotate values like 360, -90 or 450.
export function normaliseRotation(angle: number): Rotation {
  const a = (((angle % 360) + 360) % 360);
  return (Math.round(a / 90) % 4 * 90) as Rotation;
}

type PdfJsOutcome = { doc: PDFDocumentProxy } | { fail: 'needs-password' | 'not-a-pdf' };

async function loadWithPdfJs(bytes: Uint8Array): Promise<PdfJsOutcome> {
  try {
    // pdf.js transfers (detaches) the buffer it is given; hand it a copy so
    // `bytes` stays intact for pdf-lib and for every later export.
    const doc = await pdfjs.getDocument({ data: bytes.slice(), standardFontDataUrl: pdfjs.standardFontDataUrl,
      // Recovery warnings on damaged files are noise for users and tests; real failures still reject.
      verbosity: pdfjs.VerbosityLevel.ERRORS }).promise;
    return { doc };
  } catch (e) {
    const name = (e as { name?: string }).name;
    if (name === 'PasswordException') return { fail: 'needs-password' };
    if (name === 'InvalidPDFException' || name === 'MissingPDFException') return { fail: 'not-a-pdf' };
    throw e;
  }
}

function fieldHasSignature(field: PDFDict, seen: Set<PDFDict>): boolean {
  if (seen.has(field)) return false;
  seen.add(field);
  // /FT may be inherited from a parent field, so check the field itself and walk kids.
  const ft = field.lookupMaybe(PDFName.of('FT'), PDFName);
  if (ft?.asString() === '/Sig' && field.has(PDFName.of('V'))) return true;
  const kids = field.lookupMaybe(PDFName.of('Kids'), PDFArray);
  if (!kids) return false;
  for (let i = 0; i < kids.size(); i++) {
    const kid = kids.lookupMaybe(i, PDFDict);
    if (kid && fieldHasSignature(kid, seen)) return true;
  }
  return false;
}

function detectSignature(pdf: PDFDocument): boolean {
  const acro = pdf.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const fields = acro?.lookupMaybe(PDFName.of('Fields'), PDFArray);
  if (!fields) return false;
  const seen = new Set<PDFDict>();
  for (let i = 0; i < fields.size(); i++) {
    const f = fields.lookupMaybe(i, PDFDict);
    if (f && fieldHasSignature(f, seen)) return true;
  }
  return false;
}

export async function openPdf(input: Uint8Array): Promise<OpenResult> {
  let bytes = input;
  const first = await loadWithPdfJs(bytes);
  if ('fail' in first) return { ok: false, reason: first.fail };
  let doc = first.doc;
  let wasRestricted = false;

  let pdf: PDFDocument;
  try {
    // pdf-lib's EncryptedPDFError fails `instanceof` (ES5 Error subclass), so
    // load past it and read `isEncrypted` instead of catching the error.
    pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    await doc.destroy();
    return { ok: false, reason: 'not-a-pdf' };
  }
  if (pdf.isEncrypted) {
    // pdf.js opened it without a password, so only owner restrictions apply.
    // pdf-lib cannot edit encrypted files; strip the encryption locally.
    await doc.destroy();
    wasRestricted = true;
    bytes = await (await import('./decrypt')).removeRestrictions(input);
    const again = await loadWithPdfJs(bytes);
    if ('fail' in again) return { ok: false, reason: again.fail };
    doc = again.doc;
    pdf = await PDFDocument.load(bytes);
  }

  const pages: PageGeom[] = pdf.getPages().map((p) => {
    const b = p.getCropBox();
    return { rotation: normaliseRotation(p.getRotation().angle), box: { x: b.x, y: b.y, width: b.width, height: b.height } };
  });

  return { ok: true, bytes, doc, pages, hasDigitalSignature: detectSignature(pdf), wasRestricted };
}
