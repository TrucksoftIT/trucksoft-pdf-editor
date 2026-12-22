import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MutableRefObject } from 'react';
import type { OpenResult } from '../pdf/open';
import type { EditorState } from '../model/types';
import type { FormField } from '../pdf/forms';
import { ChevronDown, Download, Share } from 'lucide-react';
import {
  COARSE_POINTER, canShareFiles, collectText, downloadPdf, isGestureExpired, loadExporter, loadFontBytes, outputName, sharePdf,
} from '../save/deliver';
import { ReadyDialog } from './ReadyDialog';
import { SaveSheet } from './SaveSheet';
import { useMediaQuery } from './useMediaQuery';
import { currentPlatform, isApplePlatform, nextMenuIndex, saveShortcut } from './saveMenu';

type Opened = Extract<OpenResult, { ok: true }>;
type Intent = 'download' | 'share';

type Phase =
  | { kind: 'idle' }
  // Phones: the "Save or share" sheet.
  | { kind: 'choose' }
  | { kind: 'warn'; chars: string[]; font: Uint8Array; intent: Intent }
  | { kind: 'saving' }
  // The share fell back to a fresh tap: iOS Safari rejects navigator.share once an await on a slow export
  // has used up the original tap. Also where a share failed, so the file can still be downloaded.
  | { kind: 'ready'; bytes: Uint8Array; name: string; error?: string; sharing?: boolean };

interface Props {
  open: Opened;
  fileName: string;
  // The editor's state once any text still being placed is in it.
  settledState: () => Promise<EditorState>;
  formFields: FormField[];
  // Called with the exact state that was written out, so edits made later still count as unsaved.
  onSaved: (state: EditorState) => void;
  // Set to the Ctrl+S / Cmd+S action; the editor owns the keyboard and calls it.
  shortcut: MutableRefObject<(() => void) | null>;
}

const SAVE_ERROR = "We couldn't save this PDF. Please try again.";
const SHARE_ERROR = "Sharing didn't work. You can download the file instead.";

// The size each field's input showed; a name on several widgets uses its first one.
function fieldSizes(fields: FormField[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of fields) if (!(f.name in out)) out[f.name] = f.fontSize;
  return out;
}

export function SaveBar({ open, fileName, settledState, formFields, onSaved, shortcut }: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  // Which item gets focus when the ▾ menu opens; null while it is closed.
  const [menu, setMenu] = useState<'first' | 'last' | null>(null);
  const phone = useMediaQuery(COARSE_POINTER);
  // Asked once: whether this browser can share a PDF at all decides if Share… is offered.
  const [shareable] = useState(() => canShareFiles());
  const [keys] = useState(() => saveShortcut(isApplePlatform(currentPlatform())));
  // The modal covers the editor while saving, so this is also the state the PDF is built from.
  const snapshot = useRef<EditorState | null>(null);
  // Two taps in the same instant both see an idle render; refs stop the second one starting another save.
  const working = useRef(false);
  // A second tap while the share sheet is opening makes navigator.share reject with
  // InvalidStateError, which would read as a false "Sharing didn't work".
  const sharing = useRef(false);
  const saveBtn = useRef<HTMLButtonElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const tipId = useId();
  const moreTipId = useId();
  const menuId = useId();

  useEffect(() => {
    // Fetch what Save needs while the user edits; if this fails, the save itself tries again.
    loadExporter().catch((e) => console.error('Preloading the exporter failed', e));
    loadFontBytes().catch((e) => console.error('Preloading the font failed', e));
  }, []);

  const busy = phase.kind === 'saving';

  const fail = () => {
    setPhase({ kind: 'idle' });
    setError(SAVE_ERROR);
  };

  const once = async (job: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    try {
      await job();
    } finally {
      working.current = false;
    }
  };

  const start = (intent: Intent) =>
    once(async () => {
      setMenu(null);
      setError(null);
      setPhase({ kind: 'saving' });
      try {
        const state = await settledState();
        snapshot.current = state;
        const font = await loadFontBytes();
        const { findUnsupportedChars } = await loadExporter();
        const textFields = new Set(formFields.filter((f) => f.type === 'text').map((f) => f.name));
        const chars = findUnsupportedChars(collectText(state.items, state.fields, textFields).join('\n'), font);
        if (chars.length > 0) setPhase({ kind: 'warn', chars, font, intent });
        else await deliver(font, intent);
      } catch (e) {
        console.error('Save failed', e);
        fail();
      }
    });

  async function deliver(font: Uint8Array, intent: Intent) {
    setPhase({ kind: 'saving' });
    let bytes: Uint8Array;
    let name: string;
    const snap = snapshot.current!;
    try {
      const { exportPdf } = await loadExporter();
      bytes = await exportPdf({
        bytes: open.bytes, pages: open.pages, items: snap.items, fields: snap.fields, fieldSizes: fieldSizes(formFields), fontBytes: font,
      });
      name = outputName(fileName, snap.items);
    } catch (e) {
      console.error('Export failed', e);
      fail();
      return;
    }
    if (intent === 'download') {
      downloadPdf(bytes, name);
      onSaved(snap);
      setPhase({ kind: 'idle' });
    } else {
      // Straight away, while the tap that chose Share may still count as one.
      await share(bytes, name, false);
    }
  }

  async function share(bytes: Uint8Array, name: string, fromReady: boolean) {
    if (sharing.current) return;
    sharing.current = true;
    if (fromReady) setPhase({ kind: 'ready', bytes, name, sharing: true });
    try {
      const result = await sharePdf(bytes, name);
      if (result === 'shared') {
        onSaved(snapshot.current!);
        setPhase({ kind: 'idle' });
      } else {
        // Closing the share sheet is a choice, not an error, and nothing was saved. From the ready
        // dialog the file stays on offer.
        setPhase(fromReady ? { kind: 'ready', bytes, name, sharing: false } : { kind: 'idle' });
      }
    } catch (e) {
      if (!fromReady && isGestureExpired(e)) {
        setPhase({ kind: 'ready', bytes, name });
      } else {
        console.error('Sharing failed', e);
        setPhase({ kind: 'ready', bytes, name, error: SHARE_ERROR, sharing: false });
      }
    } finally {
      sharing.current = false;
    }
  }

  useLayoutEffect(() => {
    shortcut.current = () => void start('download');
  });

  const closeMenu = (refocus: boolean) => {
    setMenu(null);
    if (refocus) moreBtn.current?.focus();
  };

  // Focus moves into the menu as it opens (WAI-ARIA menu button pattern).
  useEffect(() => {
    if (!menu) return;
    const list = items.current.filter((b): b is HTMLButtonElement => b !== null);
    (menu === 'last' ? list[list.length - 1] : list[0])?.focus();
  }, [menu]);

  // A press anywhere outside the button and its menu closes the menu.
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [menu]);

  const menuItems: { id: Intent; label: string; icon: typeof Download; hint?: string }[] = [
    { id: 'download', label: 'Download PDF', icon: Download, hint: keys.hint },
    ...(shareable ? [{ id: 'share' as const, label: 'Share…', icon: Share }] : []),
  ];

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // Ctrl+S goes on to the editor, which saves; everything else stays in the menu so a letter
    // does not also pick a tool.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return;
    e.stopPropagation();
    const list = items.current.filter((b): b is HTMLButtonElement => b !== null);
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = nextMenuIndex(e.key, Math.max(0, at), list.length);
    if (next !== null) {
      e.preventDefault();
      list[next].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === 'Tab') {
      // Not prevented: with focus back on ▾, the browser's own Tab then moves on from there.
      closeMenu(true);
    }
  };

  const onSaveClick = () => {
    if (phone && shareable) setPhase({ kind: 'choose' });
    else void start('download');
  };

  const label = busy ? 'Saving…' : 'Save';

  return (
    <>
      {phone ? (
        <button
          ref={saveBtn}
          type="button"
          className="primary save-btn"
          aria-haspopup={shareable ? 'dialog' : undefined}
          onClick={onSaveClick}
          disabled={busy}
        >
          <Download aria-hidden="true" focusable="false" size={18} strokeWidth={2} />
          {label}
        </button>
      ) : (
        <div className={'split' + (menu ? ' open' : '')} ref={wrap}>
          <span className="tipwrap">
            <button
              ref={saveBtn}
              type="button"
              className="primary save-btn"
              aria-describedby={tipId}
              aria-keyshortcuts={keys.aria}
              onClick={onSaveClick}
              disabled={busy}
            >
              <Download aria-hidden="true" focusable="false" size={18} strokeWidth={2} />
              {label}
            </button>
            <span className="tip" role="tooltip" id={tipId}>{`Download this PDF (${keys.hint})`}</span>
          </span>
          <span className="tipwrap">
            <button
              ref={moreBtn}
              type="button"
              className="primary save-more"
              aria-label="More save options"
              aria-describedby={moreTipId}
              aria-haspopup="menu"
              aria-expanded={menu !== null}
              aria-controls={menu ? menuId : undefined}
              disabled={busy}
              onClick={() => setMenu((m) => (m ? null : 'first'))}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  e.stopPropagation();
                  setMenu(e.key === 'ArrowUp' ? 'last' : 'first');
                }
              }}
            >
              <ChevronDown aria-hidden="true" focusable="false" size={18} strokeWidth={2} />
            </button>
            <span className="tip" role="tooltip" id={moreTipId}>Download or share</span>
          </span>
          {menu && (
            <div className="menu" role="menu" id={menuId} aria-label="Save options" onKeyDown={onMenuKey}>
              {menuItems.map((m, i) => (
                <button
                  key={m.id}
                  ref={(el) => (items.current[i] = el)}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="menu-item"
                  aria-keyshortcuts={m.id === 'download' ? keys.aria : undefined}
                  onClick={() => {
                    closeMenu(true);
                    void start(m.id);
                  }}
                >
                  <m.icon aria-hidden="true" focusable="false" size={18} strokeWidth={1.75} />
                  <span className="menu-label">{m.label}</span>
                  {m.hint && <kbd className="menu-hint" aria-hidden="true">{m.hint}</kbd>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {error && (
        <div className="notice save-error" role="alert">
          {error}
          <button type="button" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}
      {phase.kind === 'choose' && (
        <SaveSheet
          onShare={() => void start('share')}
          onDownload={() => void start('download')}
          onCancel={() => {
            setPhase({ kind: 'idle' });
            saveBtn.current?.focus();
          }}
        />
      )}
      {phase.kind === 'saving' && (
        <div className="modal-backdrop">
          <div className="modal" role="status" aria-live="polite">
            <p className="saving"><span className="spinner" aria-hidden="true" />Saving…</p>
          </div>
        </div>
      )}
      {phase.kind === 'warn' && (
        <div className="modal-backdrop">
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="chars-msg">
            <p id="chars-msg">These characters can't be saved and will be left out: <strong className="bad-chars">{phase.chars.join(' ')}</strong></p>
            <div className="modal-actions">
              <button type="button" onClick={() => setPhase({ kind: 'idle' })}>Go back</button>
              <button type="button" className="primary" onClick={() => void once(() => deliver(phase.font, phase.intent))}>Save anyway</button>
            </div>
          </div>
        </div>
      )}
      {phase.kind === 'ready' && (
        <ReadyDialog
          message={`Your PDF is ready: ${phase.name}`}
          error={phase.error}
          sharing={phase.sharing}
          onClose={() => setPhase({ kind: 'idle' })}
          onDownload={() => {
            downloadPdf(phase.bytes, phase.name);
            onSaved(snapshot.current!);
            setPhase({ kind: 'idle' });
          }}
          onShare={() => void share(phase.bytes, phase.name, true)}
        />
      )}
    </>
  );
}
