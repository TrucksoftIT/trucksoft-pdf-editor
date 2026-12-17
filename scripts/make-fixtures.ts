import { PDFDocument, StandardFonts, PDFName, PDFNumber, PDFString, PDFHexString, PDFDict, PDFArray, degrees } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';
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

const files: [string, () => Promise<Uint8Array>][] = [
  ['label.pdf', label],
  ['mixed.pdf', mixed],
  ['form.pdf', form],
  ['signed.pdf', signed],
  ['restricted.pdf', restricted],
  ['locked.pdf', locked],
];
for (const [name, make] of files) {
  writeFileSync(`${OUT}/${name}`, await make());
  console.log('wrote', `${OUT}/${name}`);
}
