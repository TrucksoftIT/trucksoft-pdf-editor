import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { OpenResult } from '../pdf/open';
import { viewSize } from '../pdf/coords';
import { historyReducer, initialHistory } from '../model/history';
import type { BoxColor, EditorState, Item, MarkerColor, PenColor, Point } from '../model/types';
import type { FormField } from '../pdf/forms';
import type { TextLine } from '../pdf/textLines';
import { PageView } from './PageView';
import { usePinchZoom } from './usePinchZoom';
import { TOOL_KEYS, Toolbar, type Tool } from './Toolbar';
import { ItemLayer, type Snap } from './ItemLayer';
import { FieldLayer } from './FieldLayer';
import { SignatureSheet } from './SignatureSheet';
import { SaveBar } from './SaveBar';
import { DiscardDialog } from './DiscardDialog';
import { usePlacement } from './usePlacement';
import { loadMarker, loadPen, saveMarker, savePen, type MarkerStyle, type PenStyle } from './drawStyle';
import { anchorAt, contentY, type Anchor } from './zoomAnchor';
import { Brand } from './BrandMark';
import { IconButton } from './IconButton';
import { useRecentSync } from '../recents/useRecentSync';

type Opened = Extract<OpenResult, { ok: true }>;

// The Box tool's last outline and fill, kept for this browser session (across PDFs, not across reloads).
let lastBoxOutline: BoxColor | null = 'black';
let lastBoxFill: BoxColor | null = null;
const BOX_NEEDS_COLOUR = 'A box needs an outline or a fill.';

const MIN_ABS = 0.5;
const MAX_ABS = 4;
const STEP = 1.25;
const GUTTER = 16;
const PAD_TOP = 12;
const PAGE_GAP = 12; // .pages gap in styles.css

interface Props {
  open: Opened;
  fileName: string;
  onClose: () => void;
  // Reopened from a Recent tile: the edits to start from, and whether they were never saved.
  initial?: { state: EditorState; unsaved: boolean };
  // The Recent PDFs entry this session keeps up to date; null when it is not being kept.
  recentId?: string | null;
}

// Delete, Backspace and Ctrl+Z belong to the browser while a text control has focus.
const inTextControl = (t: EventTarget | null) => t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]') !== null;

export function Editor({ open, fileName, onClose, initial, recentId = null }: Props) {
  // Restored edits are the present with no undo history behind them.
  const [hist, dispatch] = useReducer(historyReducer, undefined, () =>
    initial ? { ...initialHistory(), present: initial.state } : initialHistory(),
  );
  const { items, fields } = hist.present;
  // The state last opened or saved. States are immutable, so an identity check is the unsaved test.
  // Restored edits that were never saved start against a state of their own, so they count as unsaved.
  const [savedState, setSavedState] = useState(() => (initial?.unsaved ? initialHistory().present : hist.present));
  const dirty = hist.present !== savedState;
  const recent = useRecentSync(recentId, hist.present, dirty);
  const [tool, setTool] = useState<Tool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [color, setColor] = useState<PenColor>('black');
  const [boxFill, setBoxFillState] = useState<BoxColor | null>(() => lastBoxFill);
  const [boxOutline, setBoxOutlineState] = useState<BoxColor | null>(() => lastBoxOutline);
  const [boxNote, setBoxNote] = useState<string | null>(null);
  const setBoxFill = (f: BoxColor | null) => {
    lastBoxFill = f;
    setBoxFillState(f);
  };
  const setBoxOutline = (c: BoxColor | null) => {
    lastBoxOutline = c;
    setBoxOutlineState(c);
  };
  // Each drawing tool remembers its own last colour and thickness, across reloads.
  const [pen, setPenState] = useState<PenStyle>(loadPen);
  const [marker, setMarkerState] = useState<MarkerStyle>(loadMarker);
  const setPen = (patch: Partial<PenStyle>) => {
    const next = { ...pen, ...patch };
    setPenState(next);
    savePen(next);
  };
  const setMarker = (patch: Partial<MarkerStyle>) => {
    const next = { ...marker, ...patch };
    setMarkerState(next);
    saveMarker(next);
  };
  const [cancelEpoch, setCancelEpoch] = useState(0);
  const [formFields, setFormFields] = useState<FormField[]>([]);
  // The signature sheet; `field` is set when it was opened from a "Sign here" button.
  const [sheet, setSheet] = useState<{ field?: FormField } | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  // Undo can remove the selected item; derive rather than keep a dangling id.
  const selected = items.find((i) => i.id === selectedId) ?? null;

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  // Zoom is a factor on fit-width (1 = fit, the default), so every page scales by the
  // same ratio and zooming never changes how the pages relate to each other.
  const [factor, setFactor] = useState(1);
  // Scroll fix-up to apply after the next layout so a pinch keeps its midpoint still.
  // cx is the content x under the anchor in fit-relative units (scroll position / factor) and `at` the
  // page + offset under it (see zoomAnchor), so the target is recomputed from scratch each step: a step
  // clamped by a not-yet-tall-enough page would otherwise lose its scroll for good.
  const anchor = useRef<{ x: number; y: number; cx: number; at: Anchor } | null>(null);
  const pinchContent = useRef<{ cx: number; at: Anchor } | null>(null);
  const pinching = useRef(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const setScrollerEl = useCallback((el: HTMLDivElement | null) => {
    scrollerRef.current = el;
    setScroller(el);
  }, []);

  useLayoutEffect(() => {
    if (!scroller) return;
    const measure = () => setWidth(Math.floor(scroller.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [scroller]);

  const fitFor = (i: number) => Math.max(0.1, (width - GUTTER * 2) / viewSize(open.pages[i]).w);
  const zoomFor = (i: number) => factor * fitFor(i);
  const current = zoomFor(0);

  // Page 1's absolute zoom stays within 0.5-4, but fit itself is always reachable
  // (a big page's fit can be below 0.5), so +/- never jumps away from fit.
  const fit1 = fitFor(0);
  const minF = Math.min(1, MIN_ABS / fit1);
  const maxF = Math.max(1, MAX_ABS / fit1);
  // Each page's height at fit width: zoomAnchor needs them to find the page under a point.
  const fitHeights = () => open.pages.map((g, i) => viewSize(g).h * fitFor(i));

  const zoomTo = (next: number, at?: { x: number; y: number }) => {
    const f = Math.min(maxF, Math.max(minF, next));
    const el = scrollerRef.current;
    if (el && f !== factor) {
      const x = at?.x ?? el.clientWidth / 2;
      const y = at?.y ?? el.clientHeight / 2;
      let c = pinching.current ? pinchContent.current : null;
      if (!c) {
        c = { cx: (el.scrollLeft + x - GUTTER) / factor, at: anchorAt(el.scrollTop + y, fitHeights(), factor, PAD_TOP, PAGE_GAP) };
        if (pinching.current) pinchContent.current = c;
      }
      anchor.current = { x, y, cx: c.cx, at: c.at };
    }
    setFactor(f);
  };

  useLayoutEffect(() => {
    const a = anchor.current;
    const el = scrollerRef.current;
    if (!a || !el) return;
    anchor.current = null;
    // The gutter does not scale, so only the content beyond it does (pages are as wide as the widest).
    el.scrollLeft = a.cx * factor + GUTTER - a.x;
    el.scrollTop = contentY(a.at, fitHeights(), factor, PAD_TOP, PAGE_GAP) - a.y;
  }, [factor]);

  usePinchZoom(scrollerRef, {
    getZoom: () => factor,
    onZoom: zoomTo,
    onPinchStart: () => {
      setCancelEpoch((n) => n + 1);
      pinching.current = true;
      pinchContent.current = null;
    },
    onPinchEnd: () => {
      pinching.current = false;
      pinchContent.current = null;
    },
  });

  useEffect(() => {
    // Loaded on demand so the open screen does not pay for pdf-lib and pdf.js.
    let live = true;
    import('../pdf/forms')
      .then((m) => m.getFormFields(open.doc, open.pages))
      .then((f) => live && setFormFields(f))
      // A PDF whose widgets cannot be read is still editable without form inputs.
      .catch((e) => console.error('Reading form fields failed', e));
    // Start the font early so the first text measures and draws with Noto Sans, not a fallback.
    void document.fonts?.load("12px 'Noto Sans'");
    return () => {
      live = false;
    };
  }, [open]);

  // Text lines are read per page on the first text/date tap there, then kept.
  const lines = useRef(new Map<number, Promise<TextLine[]>>());
  const loaded = useRef(new Map<number, TextLine[]>());
  const findSnap = useRef<((l: TextLine[], p: Point) => Snap | null) | null>(null);
  const loadLines = (page: number) => {
    let job = lines.current.get(page);
    if (!job) {
      job = import('../pdf/textLines')
        .then(async (m) => {
          findSnap.current = m.findSnapTarget;
          const l = await m.getTextLines(await open.doc.getPage(page + 1));
          loaded.current.set(page, l);
          return l;
        })
        .catch(() => []); // no snap is better than no text tool
      lines.current.set(page, job);
    }
    return job;
  };
  const snapNow = (page: number, pt: Point) => {
    const l = loaded.current.get(page);
    return l && findSnap.current ? findSnap.current(l, pt) : undefined;
  };
  const snapLater = async (page: number, pt: Point) => {
    const l = await loadLines(page);
    return findSnap.current ? findSnap.current(l, pt) : null;
  };

  // Text still in its box, or waiting for its snap, is not in the history yet. Save goes through here so
  // it cannot write the PDF without it. The ref is read after the wait, when the closure would be stale.
  const finishDraft = useRef<(() => Promise<void>) | null>(null);
  const latest = useRef(hist.present);
  useLayoutEffect(() => {
    latest.current = hist.present;
  }, [hist.present]);
  const saveShortcut = useRef<(() => void) | null>(null);
  const settledState = async () => {
    await finishDraft.current?.();
    return latest.current;
  };

  const { placeSignature, placeImageFile, notice, clearNotice } = usePlacement({
    scrollerRef,
    pages: open.pages,
    zoomFor,
    dispatch,
    onPlaced: (id) => {
      setSelectedId(id);
      setTool('select');
    },
  });

  const isMarkerStroke = (i: Item | null): i is Extract<Item, { kind: 'stroke'; tool: 'marker' }> => i?.kind === 'stroke' && i.tool === 'marker';
  const penColoured = selected && selected.kind !== 'image' && selected.kind !== 'rect' && !isMarkerStroke(selected) ? selected : null;
  const markerSelected = tool === 'select' && isMarkerStroke(selected) ? selected : null;
  const toolbarColor: PenColor | null =
    tool === 'select' ? penColoured?.color ?? null : tool === 'tick' || tool === 'cross' || tool === 'line' ? color : null;
  const onColor = (c: PenColor) => {
    if (tool === 'select' && penColoured) dispatch({ type: 'update', id: penColoured.id, patch: { color: c } });
    else setColor(c);
  };
  // Outline and fill apply to the Box tool and to a selected box; undefined hides both pickers.
  const selectedBox = tool === 'select' && selected?.kind === 'rect' ? selected : null;
  const boxMode = tool === 'rect' || selectedBox !== null;
  const toolbarOutline: BoxColor | null | undefined = tool === 'rect' ? boxOutline : selectedBox ? selectedBox.color : undefined;
  const toolbarFill: BoxColor | null | undefined = tool === 'rect' ? boxFill : selectedBox ? selectedBox.fill ?? null : undefined;
  // A box must keep an outline or a fill, so a choice that would leave neither is refused with a note.
  const onBoxPart = (part: 'color' | 'fill', c: BoxColor | null) => {
    const other = part === 'color' ? toolbarFill : toolbarOutline;
    if (c === null && !other) {
      setBoxNote(BOX_NEEDS_COLOUR);
      return;
    }
    setBoxNote(null);
    if (selectedBox) dispatch({ type: 'update', id: selectedBox.id, patch: { [part]: c } });
    else if (part === 'color') setBoxOutline(c);
    else setBoxFill(c);
  };
  // The note belongs to the box and tool it was shown for.
  useEffect(() => setBoxNote(null), [tool, selectedId]);
  const selectTool = (t: Tool) => {
    setTool(t);
    if (t !== 'select') setSelectedId(null);
  };
  const deleteSelected = () => {
    if (selected) dispatch({ type: 'remove', id: selected.id });
    setSelectedId(null);
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // Chrome needs this to show its prompt
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open dialog owns the keyboard. SaveBar's dialogs live in their own component, so look for
      // any modal on screen rather than track each one's state here.
      const dialogOpen = sheet || confirmClose || document.querySelector('.modal-backdrop, .sheet-backdrop') !== null;
      const mod = e.ctrlKey || e.metaKey;
      // Ctrl+S / Cmd+S downloads, from anywhere in the editor including a text box (Save waits for its
      // text). Always prevented: the browser's "Save page as" would save the app, not the PDF.
      if (mod && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!dialogOpen && !e.repeat) saveShortcut.current?.();
        return;
      }
      if (dialogOpen) return;
      if (e.key === 'Escape') {
        if (!inTextControl(e.target)) setSelectedId(null);
        return;
      }
      if (inTextControl(e.target)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        e.preventDefault();
        dispatch({ type: 'remove', id: selected.id });
        setSelectedId(null);
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
      } else if (!mod && !e.altKey && e.key.length === 1 && TOOL_KEYS[e.key.toLowerCase()]) {
        e.preventDefault();
        selectTool(TOOL_KEYS[e.key.toLowerCase()]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, sheet, confirmClose]);

  return (
    <div className="editor">
      <header className="topbar">
        <Brand />
        <span className="file-name" title={fileName}>{fileName}</span>
        <div className="pill zoom">
          <IconButton label="Zoom out" icon={Minus} onClick={() => zoomTo(factor / STEP)} disabled={factor <= minF + 1e-6} />
          <span className="zoom-pct" aria-live="polite">{Math.round(current * 100)}%</span>
          <IconButton label="Zoom in" icon={Plus} onClick={() => zoomTo(factor * STEP)} disabled={factor >= maxF - 1e-6} />
        </div>
        <SaveBar open={open} fileName={fileName} settledState={settledState} formFields={formFields} onSaved={setSavedState} shortcut={saveShortcut} />
        <IconButton label="Close" tip="Close this PDF" icon={X} onClick={() => (dirty ? setConfirmClose(true) : onClose())} />
      </header>
      <Toolbar
        tool={tool}
        onTool={selectTool}
        canUndo={hist.past.length > 0}
        canRedo={hist.future.length > 0}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        canDelete={selected !== null}
        onDelete={deleteSelected}
        color={toolbarColor}
        onColor={onColor}
        boxOutline={boxMode ? toolbarOutline : undefined}
        onBoxOutline={(c) => onBoxPart('color', c)}
        fill={boxMode ? toolbarFill : undefined}
        onFill={(c) => onBoxPart('fill', c)}
        boxNote={boxNote}
        markerColor={markerSelected?.color ?? null}
        onMarkerColor={(c: MarkerColor) => markerSelected && dispatch({ type: 'update', id: markerSelected.id, patch: { color: c } })}
        pen={pen}
        marker={marker}
        onPen={setPen}
        onMarker={setMarker}
        onSign={() => setSheet({})}
        onImage={() => imageInput.current?.click()}
      />
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        aria-label="Choose an image to place"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void placeImageFile(f);
        }}
      />
      {notice && (
        <div className="notice" role="alert">
          {notice}
          <button type="button" onClick={clearNotice}>Dismiss</button>
        </div>
      )}
      <div className="scroller" ref={setScrollerEl}>
        <div
          className="pages"
          onClick={(e) => {
            // A tap on empty page clears the selection (click, not pointerdown, so scrolling does not).
            if (!(e.target as Element).closest('[data-item-id], [data-handle], .draft')) setSelectedId(null);
          }}
        >
          {width > 0 &&
            open.pages.map((geom, i) => (
              <PageView key={i} index={i} zoom={zoomFor(i)} geom={geom} doc={open.doc} root={scroller}>
                <FieldLayer
                  fields={formFields.filter((f) => f.page === i)}
                  values={fields}
                  zoom={zoomFor(i)}
                  dispatch={dispatch}
                  onSignField={(field) => setSheet({ field })}
                />
                <ItemLayer
                  index={i}
                  zoom={zoomFor(i)}
                  size={viewSize(geom)}
                  items={items.filter((it) => it.page === i)}
                  tool={tool}
                  color={color}
                  boxOutline={boxOutline}
                  fill={boxFill}
                  onColor={setColor}
                  pen={pen}
                  marker={marker}
                  selectedId={selected?.id ?? null}
                  onSelect={setSelectedId}
                  onTool={setTool}
                  dispatch={dispatch}
                  snapNow={snapNow}
                  snapLater={snapLater}
                  finishDraft={finishDraft}
                  cancelEpoch={cancelEpoch}
                />
              </PageView>
            ))}
        </div>
      </div>
      {confirmClose && <DiscardDialog
          onKeep={() => setConfirmClose(false)}
          onDiscard={() => {
            recent.discard(savedState);
            onClose();
          }}
        />}
      {sheet && (
        <SignatureSheet
          onClose={() => setSheet(null)}
          onPlace={(sig) => {
            setSheet(null);
            placeSignature(sig, sheet.field);
          }}
        />
      )}
    </div>
  );
}
