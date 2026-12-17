import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FileImage, Pencil, Trash2, X } from 'lucide-react';
import { newId } from '../lib/id';
import { deleteSignature, listSignatures, renameSignature, requestPersistence, saveSignature, type SavedSignature } from '../signatures/store';
import { DrawPad } from './DrawPad';
import { UploadSignature } from './UploadSignature';
import { IconButton } from './IconButton';
import { SignatureThumb } from './SignatureThumb';
import { useSignatureExport } from './useSignatureExport';

const UNDO_MS = 5000;
const DEFAULT_NAME = 'Signature';
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], select, textarea, [tabindex]:not([tabindex="-1"])';

// Asking once per session is enough; the browser decides whether to show a prompt.
let persistenceAsked = false;

type View = 'list' | 'draw' | 'upload';

interface Props {
  // Absent on the home page: with no PDF open the sheet only keeps the library (save, rename, delete, export).
  onPlace?: (s: SavedSignature) => void;
  onClose: () => void;
  startIn?: View;
  // Called after a signature is saved, e.g. so the home page can show it and close the sheet.
  onSaved?: () => void;
}

const nameOrDefault = (n: string) => n.trim() || DEFAULT_NAME;



export function SignatureSheet({ onPlace, onClose, startIn = 'list', onSaved }: Props) {
  const [view, setView] = useState<View>(startIn);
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
  // The signature whose JPG / PNG choice is open.
  const [exportFor, setExportFor] = useState<string | null>(null);
  const image = useSignatureExport();
  const readyBox = image.dialogRef;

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
      // The image hand-off dialog sits on top of the sheet: it takes Escape and Tab first.
      const root = readyBox.current ?? dialog.current;
      if (e.key === 'Escape') {
        e.preventDefault();
        // With the image dialog open, Escape is the dialog's (see useSignatureExport), not the sheet's.
        if (!readyBox.current) onClose();
      } else if (e.key === 'Tab' && root) {
        // A modal keeps Tab inside itself, otherwise focus walks into the page behind it.
        const els = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (els.length === 0) return;
        const first = els[0];
        const last = els[els.length - 1];
        const active = document.activeElement;
        if (!root.contains(active)) {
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
    onSaved?.();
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
          <IconButton ref={closeBtn} label="Close" icon={X} onClick={onClose} />
        </div>

        {view === 'list' && (
          <>
            <p className="note">Saved only on this device. They are never uploaded.</p>
            {loadError && <p className="error" role="alert">Saved signatures can't be read in this browser right now.</p>}
            {(listError || image.error) && <p className="error" role="alert">{listError ?? image.error}</p>}
            {sigs && sigs.length === 0 && !loadError && <p className="note">No saved signatures yet.</p>}
            <ul className="sig-list">
              {(sigs ?? []).map((s) => (
                <li key={s.id} className="sig-row" data-sig-id={s.id}>
                  {onPlace ? (
                    <button type="button" className="sig-place" aria-label={`Place ${s.name}`} onClick={() => onPlace(s)}>
                      <SignatureThumb sig={s} />
                    </button>
                  ) : (
                    <span className="sig-place">
                      <SignatureThumb sig={s} />
                    </span>
                  )}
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
                  <IconButton
                    label="Download image"
                    tip="Download as JPG or PNG"
                    icon={Download}
                    active={exportFor === s.id}
                    aria-expanded={exportFor === s.id}
                    aria-controls={`sig-export-${s.id}`}
                    onClick={() => setExportFor(exportFor === s.id ? null : s.id)}
                  />
                  <IconButton label="Rename" icon={Pencil} onClick={() => { renameCancelled.current = false; setRenaming({ id: s.id, text: s.name }); }} />
                  <IconButton label="Delete" icon={Trash2} className="danger" onClick={() => void remove(s)} />
                  {exportFor === s.id && (
                    <div className="sig-export" id={`sig-export-${s.id}`} role="group" aria-label={`Download ${s.name}`}>
                      <button type="button" onClick={() => void image.exportAs(s, 'jpg')}>
                        <FileImage aria-hidden="true" focusable="false" size={18} />
                        Download as JPG
                      </button>
                      <button type="button" onClick={() => void image.exportAs(s, 'png')}>
                        <FileImage aria-hidden="true" focusable="false" size={18} />
                        Download as PNG
                      </button>
                    </div>
                  )}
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
            <div className="sheet-actions">
              <button type="button" onClick={() => setView('list')}>Back</button>
              <button type="button" onClick={() => { setSaveError(undefined); setView('upload'); }}>Upload a photo instead</button>
            </div>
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
      {image.dialog}
    </div>
  );
}
