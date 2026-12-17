import { afterEach, describe, expect, it, vi } from 'vitest';
import { canShareFiles, collectText, outputName, sharePdf } from '../../src/save/deliver';
import type { Item } from '../../src/model/types';

const box = { x: 0, y: 0, w: 10, h: 10 };
const inkSig: Item = { id: 'a', page: 0, kind: 'ink', rect: box, ink: { paths: [], box: { w: 10, h: 10 } }, color: 'blue', isSignature: true };
const imgSig: Item = { id: 'b', page: 0, kind: 'image', rect: box, mime: 'image/png', bytes: new Uint8Array(), isSignature: true };
const imgNotSig: Item = { ...imgSig, id: 'c', isSignature: false };
const textItem: Item = { id: 'd', page: 0, kind: 'text', x: 0, baselineY: 10, fontSize: 12, color: 'blue', text: 'Ada 😀' };

afterEach(() => vi.unstubAllGlobals());

describe('outputName', () => {
  it('adds -signed when any signature was placed, else -edited', () => {
    expect(outputName('Contract.PDF', [inkSig])).toBe('Contract-signed.pdf');
    expect(outputName('x.pdf', [textItem, imgSig])).toBe('x-signed.pdf');
    expect(outputName('form.pdf', [textItem])).toBe('form-edited.pdf');
    expect(outputName('scan', [])).toBe('scan-edited.pdf');
    expect(outputName('a.b.pdf', [imgNotSig])).toBe('a.b-edited.pdf');
  });
});

describe('collectText', () => {
  it('gathers typed text and text-field values only, not dropdown or checkbox values', () => {
    expect(collectText([textItem, inkSig], { a: 'Name', b: true, depot: 'Kano' }, new Set(['a']))).toEqual(['Ada 😀', 'Name']);
  });
});

describe('sharing', () => {
  it('canShareFiles needs navigator.canShare to accept files', () => {
    vi.stubGlobal('navigator', {});
    expect(canShareFiles()).toBe(false);
    vi.stubGlobal('navigator', { canShare: () => true });
    expect(canShareFiles()).toBe(true);
    vi.stubGlobal('navigator', { canShare: () => false });
    expect(canShareFiles()).toBe(false);
  });

  it('shares a PDF file and treats a cancelled share sheet as no error', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { canShare: () => true, share });
    expect(await sharePdf(new Uint8Array([1]), 'a.pdf')).toBe('shared');
    const f = share.mock.calls[0][0].files[0] as File;
    expect(f.name).toBe('a.pdf');
    expect(f.type).toBe('application/pdf');

    share.mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    expect(await sharePdf(new Uint8Array([1]), 'a.pdf')).toBe('cancelled');

    share.mockRejectedValue(new Error('boom'));
    await expect(sharePdf(new Uint8Array([1]), 'a.pdf')).rejects.toThrow('boom');
  });
});
