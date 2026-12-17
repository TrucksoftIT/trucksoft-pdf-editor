import { useEffect, useRef, useState } from 'react';
import type { OpenResult } from '../pdf/open';
import type { EditorState } from '../model/types';
import type { FormField } from '../pdf/forms';
import { canShareFiles, collectText, downloadPdf, isPhoneLike, loadExporter, loadFontBytes, outputName, sharePdf } from '../save/deliver';

type Opened = Extract<OpenResult, { ok: true }>;

type Phase =
  | { kind: 'idle' }
  | { kind: 'warn'; chars: string[]; font: Uint8Array }
  | { kind: 'saving' }
  // Sharing needs a fresh tap: iOS Safari rejects navigator.share once an await on a slow export has used up the gesture.
  | { kind: 'ready'; bytes: Uint8Array; name: string; error?: string; sharing?: boolean };

interface Props {
  open: Opened;
  fileName: string;
  state: EditorState;
  formFields: FormField[];
  // Called with the exact state that was written out, so edits made later still count as unsaved.
  onSaved: (state: EditorState) => void;
}

const SAVE_ERROR = "We couldn't save this PDF. Please try again.";

// The size each field's input showed; a name on several widgets uses its first one.
function fieldSizes(fields: FormField[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of fields) if (!(f.name in out)) out[f.name] = f.fontSize;
  return out;
}

export function SaveBar({ open, fileName, state, formFields, onSaved }: Props) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  // The modal covers the editor while saving, so this is also the state the PDF is built from.
  const snapshot = useRef(state);
  // A second tap while the share sheet is opening makes navigator.share reject with
  // InvalidStateError, which would read as a false "Sharing didn't work".
  const sharing = useRef(false);

  useEffect(() => {
    // Fetch what Save needs while the user edits; if this fails, the save itself tries again.
    loadExporter().catch((e) => console.error('Preloading the exporter failed', e));
    loadFontBytes().catch((e) => console.error('Preloading the font failed', e));
  }, []);

  const busy = phase.kind === 'saving';

  async function start() {
    if (busy) return;
    snapshot.current = state;
    setError(null);
    setPhase({ kind: 'saving' });
    try {
      const font = await loadFontBytes();
      const { findUnsupportedChars } = await loadExporter();
      const chars = findUnsupportedChars(collectText(state.items, state.fields, new Set(formFields.filter((f) => f.type === 'text').map((f) => f.name))).join('\n'), font);
      if (chars.length > 0) setPhase({ kind: 'warn', chars, font });
      else await run(font);
    } catch (e) {
      console.error('Save failed', e);
      fail();
    }
  }

  const fail = () => {
    setPhase({ kind: 'idle' });
    setError(SAVE_ERROR);
  };

  async function run(font: Uint8Array) {
    setPhase({ kind: 'saving' });
    try {
      const { exportPdf } = await loadExporter();
      const snap = snapshot.current;
      const bytes = await exportPdf({
        bytes: open.bytes, pages: open.pages, items: snap.items, fields: snap.fields, fieldSizes: fieldSizes(formFields), fontBytes: font,
      });
      const name = outputName(fileName, snap.items);
      if (isPhoneLike() && canShareFiles()) {
        setPhase({ kind: 'ready', bytes, name });
      } else {
        downloadPdf(bytes, name);
        onSaved(snap);
        setPhase({ kind: 'idle' });
      }
    } catch (e) {
      console.error('Export failed', e);
      fail();
    }
  }

  async function share(p: Extract<Phase, { kind: 'ready' }>) {
    if (sharing.current) return;
    sharing.current = true;
    setPhase({ ...p, error: undefined, sharing: true });
    try {
      const result = await sharePdf(p.bytes, p.name);
      if (result === 'shared') {
        onSaved(snapshot.current);
        setPhase({ kind: 'idle' });
      } else {
        setPhase({ ...p, error: undefined, sharing: false });
      }
    } catch (e) {
      console.error('Sharing failed', e);
      setPhase({ ...p, error: "Sharing didn't work. You can download the file instead.", sharing: false });
    } finally {
      sharing.current = false;
    }
  }

  return (
    <>
      <button type="button" className="primary" onClick={() => void start()} disabled={busy}>
        {busy ? 'Saving…' : 'Save'}
      </button>
      {error && (
        <div className="notice save-error" role="alert">
          {error}
          <button type="button" onClick={() => setError(null)}>Dismiss</button>
        </div>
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
              <button type="button" className="primary" onClick={() => void run(phase.font)}>Save anyway</button>
            </div>
          </div>
        </div>
      )}
      {phase.kind === 'ready' && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ready-msg">
            <p id="ready-msg">Your PDF is ready: {phase.name}</p>
            {phase.error && <p className="error" role="alert">{phase.error}</p>}
            <div className="modal-actions">
              <button type="button" onClick={() => setPhase({ kind: 'idle' })} disabled={phase.sharing}>Close</button>
              <button
                type="button"
                disabled={phase.sharing}
                onClick={() => {
                  downloadPdf(phase.bytes, phase.name);
                  onSaved(snapshot.current);
                  setPhase({ kind: 'idle' });
                }}
              >
                Download
              </button>
              <button type="button" className="primary" onClick={() => void share(phase)} disabled={phase.sharing}>Share</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
