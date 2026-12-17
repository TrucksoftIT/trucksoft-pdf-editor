import { PDFDocument, StandardFonts, PDFName, PDFNumber, PDFString, PDFHexString, PDFDict, PDFArray, degrees } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { encryptForFixture } from '../src/pdf/decrypt';

const OUT = 'tests/fixtures';
mkdirSync(OUT, { recursive: true });

const A4: [number, number] = [595, 842];
const LETTER: [number, number] = [612, 792];

async function label() {
  const doc = await PDFDocument.create();
  const font = await doc.embedStandardFont(StandardFonts.Helvetica);
  const page = doc.addPage(A4);
  page.drawText('Full name:', { x: 72, y: 700, size: 12, font });
  page.drawText('Date:', { x: 72, y: 670, size: 12, font });
  return doc.save();
}

// ZapfDingbats is a non-embedded standard font with no system substitute, so pdf.js must fetch its
// glyph data from our own /standard_fonts/ (the privacy e2e proves that path stays same-origin).
async function dingbats() {
  const doc = await PDFDocument.create();
  const font = await doc.embedStandardFont(StandardFonts.ZapfDingbats);
  const page = doc.addPage(A4);
  page.drawText('\u2714 \u2718', { x: 72, y: 700, size: 24, font });
  return doc.save();
}

async function mixed() {
  const doc = await PDFDocument.create();
  const font = await doc.embedStandardFont(StandardFonts.Helvetica);
  const sizes: [number, number][] = [A4, LETTER, [842, 595], A4, A4];
  sizes.forEach(([w, h], i) => {
    const p = doc.addPage([w, h]);
    // The /Rotate 90 page (index 3) needs its text turned 90 degrees in page space so it reads
    // upright once the page is rotated; that is the case textLines must report as horizontal.
    p.drawText(`Page ${i + 1}`, { x: 72, y: h - 100, size: 18, font, rotate: degrees(i === 3 ? 90 : 0) });
  });
  doc.getPage(3).setRotation(degrees(90));
  const cb = doc.getPage(4);
  cb.node.set(PDFName.of('CropBox'), doc.context.obj([50, 50, 545, 792].map((n) => PDFNumber.of(n))));
  return doc.save();
}

async function form() {
  const doc = await PDFDocument.create();
  const font = await doc.embedStandardFont(StandardFonts.Helvetica);
  const page = doc.addPage(A4);
  const f = doc.getForm();
  const labels = ['Full name', 'Agree', 'Depot', 'Manager signature', 'Witness'];
  labels.forEach((t, i) => page.drawText(t + ':', { x: 72, y: 760 - i * 60, size: 12, font }));

  const fullName = f.createTextField('fullName');
  fullName.addToPage(page, { x: 200, y: 750, width: 200, height: 22 });
  const agree = f.createCheckBox('agree');
  agree.addToPage(page, { x: 200, y: 690, width: 18, height: 18 });
  const depot = f.createDropdown('depot');
  depot.addOptions(['Lagos', 'Port Harcourt', 'Kano']);
  depot.addToPage(page, { x: 200, y: 630, width: 200, height: 22 });
  const witness = f.createTextField('witness');
  witness.addToPage(page, { x: 200, y: 510, width: 200, height: 22 });

  // pdf-lib has no signature-field API: build an empty /Sig widget by hand.
  const ctx = doc.context;
  const sig = ctx.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    T: PDFString.of('managerSig'),
    F: 4,
    Rect: [200, 570, 400, 600],
    P: page.ref,
  });
  const sigRef = ctx.register(sig);
  page.node.addAnnot(sigRef);
  f.acroForm.addField(sigRef);
  return doc.save();
}

// Fills the /Sig field with a signature dictionary. No real cryptography: the
// app only needs to see that the field carries a value.
async function signed() {
  const doc = await PDFDocument.load(await form());
  const ctx = doc.context;
  const fields = doc.catalog.lookup(PDFName.of('AcroForm'), PDFDict).lookup(PDFName.of('Fields'), PDFArray);
  for (let i = 0; i < fields.size(); i++) {
    const f = fields.lookup(i, PDFDict);
    if (f.get(PDFName.of('FT')) === PDFName.of('Sig')) {
      f.set(
        PDFName.of('V'),
        ctx.register(
          ctx.obj({
            Type: 'Sig',
            Filter: 'Adobe.PPKLite',
            SubFilter: 'adbe.pkcs7.detached',
            ByteRange: [0, 0, 0, 0],
            Contents: PDFHexString.of('00'.repeat(32)),
          }),
        ),
      );
    }
  }
  return doc.save();
}

// Owner password "owner", empty user password, no modification allowed.
const restricted = async () => encryptForFixture(await label(), '', 'owner', true);
// Needs the password "user" just to open.
const locked = async () => encryptForFixture(await label(), 'user', 'owner', false);

// A phone photo of a signature: grey paper (luminance ~200, with a soft shading gradient so it is
// not a flat colour) and a dark scribble. Corners must be paper so clean-up leaves them transparent.
async function sigPhoto() {
  const W = 800, H = 400;
  const data = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = 204 - Math.round((x / W) * 8) + Math.round((y / H) * 4);
      const i = (y * W + x) * 4;
      data[i] = v; data[i + 1] = v; data[i + 2] = v - 2; data[i + 3] = 255;
    }
  }
  const dot = (cx: number, cy: number, r: number) => {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) {
          const i = (y * W + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 35;
        }
      }
    }
  };
  // A looping wave across the middle, then an underline.
  for (let t = 0; t <= 1; t += 0.0005) {
    dot(150 + t * 500, 190 + Math.sin(t * 22) * 55 * Math.sin(t * Math.PI), 5);
  }
  for (let x = 130; x <= 680; x += 1) dot(x, 280 + (x - 130) * 0.02, 3);
  return jpeg.encode({ data, width: W, height: H }, 90).data;
}

// 200x100 pixels stored landscape with EXIF Orientation=6 (rotate 90 CW): shows upright as 100x200.
async function rotatedPhoto() {
  const W = 200, H = 100;
  const data = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    data[i] = x < W / 2 ? 200 : 40; data[i + 1] = 90; data[i + 2] = 60; data[i + 3] = 255;
  }
  const j = jpeg.encode({ data, width: W, height: H }, 90).data;
  // APP1 "Exif" segment: big-endian TIFF, one IFD entry (tag 0x0112 Orientation, SHORT, value 6).
  const app1 = Buffer.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  return Buffer.concat([j.subarray(0, 2), app1, j.subarray(2)]);
}

const files: [string, () => Promise<Uint8Array>][] = [
  ['label.pdf', label],
  ['mixed.pdf', mixed],
  ['dingbats.pdf', dingbats],
  ['form.pdf', form],
  ['signed.pdf', signed],
  ['restricted.pdf', restricted],
  ['locked.pdf', locked],
  ['sig-photo.jpg', sigPhoto],
  ['photo-rotated.jpg', rotatedPhoto],
];
for (const [name, make] of files) {
  writeFileSync(`${OUT}/${name}`, await make());
  console.log('wrote', `${OUT}/${name}`);
}
