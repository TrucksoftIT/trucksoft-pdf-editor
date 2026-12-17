import { useCallback, useEffect, useRef, useState } from 'react';
import type { InkData } from '../model/types';
import { newId } from '../lib/id';
import { deleteSignature, listSignatures, renameSignature, requestPersistence, saveSignature, type SavedSignature } from '../signatures/store';
import { DrawPad } from './DrawPad';
import { UploadSignature } from './UploadSignature';

const UNDO_MS = 5000;
const DEFAULT_NAME = 'Signature';
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], select, textarea, [tabindex]:not([tabindex="-1"])';

// Asking once per session is enough; the browser decides whether to show a prompt.
let persistenceAsked = false;

interface Props {
  onPlace: (s: SavedSignature) => void;
  onClose: () => void;
}

const nameOrDefault = (n: string) => n.trim() || DEFAULT_NAME;

function useObjectUrl(png: Uint8Array): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [png]);
  return url;
}

function ImagePreview({ png, label }: { png: Uint8Array; label: string }) {
  const url = useObjectUrl(png);
  // The checkerboard shows that the background really is transparent.
  return <span className="checker sig-thumb">{url && <img src={url} alt={label} />}</span>;
}

function InkPreview({ ink, label }: { ink: InkData; label: string }) {
  return (
    <span className="sig-thumb">
      <svg viewBox={`0 0 ${ink.box.w} ${ink.box.h}`} role="img" aria-label={label}>
        <g fill="#111">{ink.paths.map((d, i) => <path key={i} d={d} />)}</g>
      </svg>
    </span>
  );
}

type View = 'list' | 'draw' | 'upload';

export function SignatureSheet({ onPlace, onClose }: Props) {
  const [view, setView] = useState<View>('list');
  const [sigs, setSigs] = useState<SavedSignature[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  // Delete, Undo and Rename failures, shown on the list.
  const [listError, setListError] = useState<string>();
  const [drawName, setDrawName] = useState(DEFAULT_NAME);
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const [undo, setUndo] = useState<SavedSignature | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout>>();
  // Unmounting the focused rename field can still fire blur; an Escape-cancelled rename must not save then.
  const renameCancelled = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const reload = useCallback(async () => {
    try {
      setSigs(await listSignatures());
      setLoadError(false);
    } catch (e) {
      console.error('Reading saved signatures failed', e);
      setSigs([]);
      setLoadError(true);
    }
  }, []);
  useEffect(() => void reload(), [reload]);

  // Focus moves in on open and returns to whatever opened the sheet on close.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    return () => {
      clearTimeout(undoTimer.current);
      opener?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab' && dialog.current) {
        // A modal keeps Tab inside itself, otherwise focus walks into the page behind it.
        const els = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (els.length === 0) return;
        const first = els[0];
        const last = els[els.length - 1];
        const active = document.activeElement;
        if (!dialog.current.contains(active)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function save(s: SavedSignature) {
    setSaveError(undefined);
    try {
      await saveSignature(s);
    } catch (e) {
      console.error('Saving a signature failed', e);
      setSaveError("This browser can't store signatures right now (private browsing?).");
      return;
    }
    if (!persistenceAsked) {
      persistenceAsked = true;
      void requestPersistence();
    }
    await reload();
    setView('list');
  }

  async function remove(s: SavedSignature) {
    // Deleted at once; Undo re-saves the very same record. A second delete simply takes the toast.
    setListError(undefined);
    try {
      await deleteSignature(s.id);
    } catch (e) {
      console.error('Deleting a signature failed', e);
      setListError("That signature couldn't be deleted. Please try again.");
      return;
    }
    clearTimeout(undoTimer.current);
    setUndo(s);
    undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
    await reload();
  }

  async function restore() {
    if (!undo) return;
    // The toast holds the only copy of the deleted signature: it stays until the restore has worked.
    clearTimeout(undoTimer.current);
    const s = undo;
    setListError(undefined);
    try {
      await saveSignature(s);
    } catch (e) {
      console.error('Restoring a signature failed', e);
      setListError("That signature couldn't be restored. Tap Undo to try again.");
      return;
    }
    setUndo((cur) => (cur === s ? null : cur));
    await reload();
  }

  async function commitRename() {
    if (!renaming) return;
    const { id, text } = renaming;
    setRenaming(null);
    if (renameCancelled.current) return;
    setListError(undefined);
    try {
      await renameSignature(id, nameOrDefault(text));
    } catch (e) {
      console.error('Renaming a signature failed', e);
      setListError("That signature couldn't be renamed. Please try again.");
      return;
    }
    await reload();
  }

  const title = view === 'list' ? 'My signatures' : view === 'draw' ? 'Draw a signature' : 'Upload a photo';

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" ref={dialog}>
        <div className="sheet-head">
          <h2 id="sheet-title">{title}</h2>
          <button type="button" ref={closeBtn} aria-label="Close" onClick={onClose}>×</button>
        </div>

        {view === 'list' && (
          <>
            <p className="note">Saved only on this device. They are never uploaded.</p>
            {loadError && <p className="error" role="alert">Saved signatures can't be read in this browser right now.</p>}
            {listError && <p className="error" role="alert">{listError}</p>}
            {sigs && sigs.length === 0 && !loadError && <p className="note">No saved signatures yet.</p>}
            <ul className="sig-list">
              {(sigs ?? []).map((s) => (
                <li key={s.id} className="sig-row" data-sig-id={s.id}>
                  <button type="button" className="sig-place" aria-label={`Place ${s.name}`} onClick={() => onPlace(s)}>
                    {s.kind === 'ink' ? <InkPreview ink={s.ink} label={s.name} /> : <ImagePreview png={s.png} label={s.name} />}
                  </button>
                  {renaming?.id === s.id ? (
                    <input
                      className="sig-name-input"
                      type="text"
                      aria-label="Signature name"
                      autoFocus
                      value={renaming.text}
                      onChange={(e) => setRenaming({ id: s.id, text: e.target.value })}
                      onBlur={() => void commitRename()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        else if (e.key === 'Escape') {
                          e.stopPropagation(); // cancels the rename, not the whole sheet
                          renameCancelled.current = true;
                          setRenaming(null);
                        }
                      }}
                    />
                  ) : (
                    <span className="sig-name">{s.name}</span>
                  )}
                  <button type="button" onClick={() => { renameCancelled.current = false; setRenaming({ id: s.id, text: s.name }); }}>Rename</button>
                  <button type="button" className="danger" onClick={() => void remove(s)}>Delete</button>
                </li>
              ))}
            </ul>
            <div className="sheet-actions">
              <button type="button" className="primary" onClick={() => { setSaveError(undefined); setView('draw'); }}>Draw new</button>
              <button type="button" onClick={() => { setSaveError(undefined); setView('upload'); }}>Upload photo</button>
            </div>
            {undo && (
              <div className="toast" role="status">
                <span>Deleted “{undo.name}”</span>
                <button type="button" onClick={() => void restore()}>Undo</button>
              </div>
            )}
          </>
        )}

        {view === 'draw' && (
          <>
            <label className="field-row">
              Name
              <input type="text" value={drawName} onChange={(e) => setDrawName(e.target.value)} />
            </label>
            <DrawPad onSave={(ink) => void save({ id: newId(), name: nameOrDefault(drawName), createdAt: Date.now(), kind: 'ink', ink })} />
            {saveError && <p className="error" role="alert">{saveError}</p>}
            <div className="sheet-actions"><button type="button" onClick={() => setView('list')}>Back</button></div>
          </>
        )}

        {view === 'upload' && (
          <UploadSignature
            error={saveError}
            onBack={() => setView('list')}
            onSave={(name, r) => void save({ id: newId(), name: nameOrDefault(name), createdAt: Date.now(), kind: 'image', png: r.png, w: r.w, h: r.h })}
          />
        )}
      </div>
    </div>
  );
}
