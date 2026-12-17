import { useCallback, useState, type Dispatch, type RefObject } from 'react';
import type { Action } from '../model/history';
import type { Item, PageGeom, ViewRect } from '../model/types';
import { newId } from '../lib/id';
import { viewSize } from '../pdf/coords';
import type { FormField } from '../pdf/forms';
import type { SavedSignature } from '../signatures/store';
import { fitInto, pickCurrentPage, placeCentred } from './placement';

const SIGNATURE_WIDTH = 160; // pt
const IMAGE_MAX_PAGE_FRACTION = 0.5;
const MAX_IMAGE_SIDE = 2000; // px; keeps phone photos from bloating the saved PDF

type Mime = 'image/png' | 'image/jpeg';

// Camera and some file managers leave `type` empty, so fall back to the file's own header.
function sniffMime(file: File, head: Uint8Array): Mime | null {
  if (file.type === 'image/png' || file.type === 'image/jpeg') return file.type;
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'image/png';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  return null;
}

interface Opts {
  scrollerRef: RefObject<HTMLElement | null>;
  pages: PageGeom[];
  zoomFor: (page: number) => number;
  dispatch: Dispatch<Action>;
  // The new item is selected and the tool goes back to Select, as for every other placement.
  onPlaced: (id: string) => void;
}

export function usePlacement({ scrollerRef, pages, zoomFor, dispatch, onPlaced }: Opts) {
  const [notice, setNotice] = useState<string | null>(null);

  // Where the user is looking: the page covering most of the scroller, and the middle of its visible part.
  const target = useCallback(() => {
    const el = scrollerRef.current;
    const found = el
      ? pickCurrentPage(
          el.getBoundingClientRect(),
          Array.from(el.querySelectorAll<HTMLElement>('[data-page]')).map((p) => {
            const index = Number(p.dataset.page);
            return { index, box: p.getBoundingClientRect(), zoom: zoomFor(index) };
          }),
        )
      : null;
    if (found) return found;
    const s = viewSize(pages[0]);
    return { page: 0, centre: { x: s.w / 2, y: s.h / 2 } };
  }, [scrollerRef, pages, zoomFor]);

  const add = (item: Item) => {
    dispatch({ type: 'add', item });
    onPlaced(item.id);
  };

  // `field`: fit into that signature field's rect on its own page instead of the visible area.
  const placeSignature = (sig: SavedSignature, field?: FormField) => {
    const aspect = sig.kind === 'ink' ? sig.ink.box.w / sig.ink.box.h : sig.w / sig.h;
    let page: number;
    let rect: ViewRect;
    if (field) {
      page = field.page;
      rect = fitInto(field.rect, aspect);
    } else {
      const t = target();
      page = t.page;
      rect = placeCentred(t.centre, SIGNATURE_WIDTH, SIGNATURE_WIDTH / aspect, viewSize(pages[page]));
    }
    if (sig.kind === 'ink') add({ id: newId(), page, kind: 'ink', rect, ink: sig.ink, color: 'black', isSignature: true });
    else add({ id: newId(), page, kind: 'image', rect, mime: 'image/png', bytes: sig.png, isSignature: true });
  };

  const placeImageFile = async (file: File) => {
    setNotice(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mime = sniffMime(file, bytes);
      if (!mime) {
        setNotice('Choose a PNG or JPG image.');
        return;
      }
      // Decoding also proves the file is a real image before it can reach the exporter.
      let out = bytes;
      let width: number;
      let height: number;
      if (mime === 'image/jpeg') {
        // pdf-lib embeds the raw JPEG and ignores EXIF orientation, while the browser shows it
        // upright. Re-drawing applies the rotation to the pixels so export matches the screen.
        const bmp = await createImageBitmap(new Blob([bytes], { type: mime }), { imageOrientation: 'from-image' });
        const k = Math.min(1, MAX_IMAGE_SIDE / Math.max(bmp.width, bmp.height));
        width = Math.max(1, Math.round(bmp.width * k));
        height = Math.max(1, Math.round(bmp.height * k));
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        c.getContext('2d')!.drawImage(bmp, 0, 0, width, height);
        bmp.close();
        const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.92));
        if (!blob) throw new Error('encode failed');
        out = new Uint8Array(await blob.arrayBuffer());
      } else {
        const bmp = await createImageBitmap(new Blob([bytes], { type: mime }));
        width = bmp.width;
        height = bmp.height;
        bmp.close();
      }
      const t = target();
      const page = viewSize(pages[t.page]);
      const w = Math.min(width, page.w * IMAGE_MAX_PAGE_FRACTION);
      const rect = placeCentred(t.centre, w, (w * height) / width, page);
      add({ id: newId(), page: t.page, kind: 'image', rect, mime, bytes: out, isSignature: false });
    } catch {
      setNotice("That image couldn't be read. Try a PNG or JPG.");
    }
  };

  return { placeSignature, placeImageFile, notice, clearNotice: () => setNotice(null) };
}
