import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, degrees } from 'pdf-lib';
import { normaliseRotation, openPdf } from '../../src/pdf/open';

const read = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`));

describe('openPdf', () => {
  test('opens a normal PDF', async () => {
    const r = await openPdf(read('label.pdf'));
    expect(r.ok && r.pages.length).toBe(1);
    expect(r.ok && r.wasRestricted).toBe(false);
  });

  test('opens a restricted PDF and returns decrypted bytes', async () => {
    const r = await openPdf(read('restricted.pdf'));
    expect(r.ok && r.wasRestricted).toBe(true);
    await expect(PDFDocument.load(r.ok ? r.bytes : new Uint8Array())).resolves.toBeTruthy();
  });

  test('refuses a password-to-open PDF', async () => {
    expect(await openPdf(read('locked.pdf'))).toEqual({ ok: false, reason: 'needs-password' });
  });

  test('refuses junk', async () => {
    expect(await openPdf(new TextEncoder().encode('hello'))).toEqual({ ok: false, reason: 'not-a-pdf' });
  });

  test('flags an existing digital signature', async () => {
    const r = await openPdf(read('signed.pdf'));
    expect(r.ok && r.hasDigitalSignature).toBe(true);
  });

  test('an empty signature field is not a digital signature', async () => {
    const r = await openPdf(read('form.pdf'));
    expect(r.ok && r.hasDigitalSignature).toBe(false);
  });

  test('does not detach or change the input', async () => {
    const input = read('label.pdf');
    const copy = input.slice();
    await openPdf(input);
    expect(input).toEqual(copy);
  });

  test('reads mixed page geometry', async () => {
    const r = await openPdf(read('mixed.pdf'));
    expect(r.ok && r.pages[3].rotation).toBe(90);
    expect(r.ok && r.pages[4].box).toEqual({ x: 50, y: 50, width: 495, height: 742 });
  });

  test('normalises odd /Rotate values from real files', async () => {
    const doc = await PDFDocument.create();
    for (const a of [-90, 450, 360]) doc.addPage([200, 200]).setRotation(degrees(a));
    const r = await openPdf(await doc.save());
    expect(r.ok && r.pages.map((p) => p.rotation)).toEqual([270, 90, 0]);
  });
});

test('normaliseRotation maps any multiple of 90 into 0/90/180/270', () => {
  expect([0, 90, 180, 270, 360, -90, -180, 450, 720].map(normaliseRotation)).toEqual([0, 90, 180, 270, 0, 270, 180, 90, 0]);
});
