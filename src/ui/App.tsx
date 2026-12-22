import { useEffect, useRef, useState } from 'react';
import type { OpenResult } from '../pdf/open';
import type { EditorState } from '../model/types';
import type { RecentPdf } from '../recents/store';
import { expireOld, getKept, keepId, noteOpened } from '../recents/recents';
import { OpenScreen } from './OpenScreen';
import { Editor } from './Editor';
import { PwaStatus } from './PwaStatus';
import { onLaunchedFile } from './launchQueue';
import { sharedFile } from './sharedFile';

type Opened = Extract<OpenResult, { ok: true }>;

// How this editing session relates to Recent PDFs.
type Session = {
  // The entry to keep up to date, or null when this PDF is not kept (switched off, too big).
  recentId: string | null;
  // The file's bytes exactly as opened (before any unlocking), which is what gets kept.
  original: Uint8Array;
  // Set when reopened from a Recent tile: the edits to start from.
  restored?: { state: EditorState; unsaved: boolean };
};

type Stage =
  | { kind: 'open'; message?: string; busy?: boolean }
  | { kind: 'confirm'; opened: Opened; fileName: string; session: Session }
  | { kind: 'editor'; opened: Opened; fileName: string; session: Session };

export const PASSWORD_MESSAGE = 'This file is password-protected. Remove the password first, then open it again.';
export const NOT_A_PDF_MESSAGE = "This file isn't a PDF we can open.";
export const SIGNED_MESSAGE = 'This PDF has a digital signature. Saving changes will make that signature invalid.';
const RECENT_GONE_MESSAGE = 'That PDF is no longer kept on this device.';

type Loaded = { bytes: Uint8Array; fileName: string; restore?: RecentPdf };

export function App() {
  const [stage, setStage] = useState<Stage>({ kind: 'open' });
  // A ref, not the stage: a second file picked or dropped before React re-renders must see it too.
  const opening = useRef(false);

  // Kept PDFs last edited more than 30 days ago are deleted when the app starts.
  useEffect(() => void expireOld(), []);

  async function openFrom(load: () => Promise<Loaded | null>) {
    // A second file while one is opening would race it: whichever finished last would win.
    if (opening.current) return;
    opening.current = true;
    setStage({ kind: 'open', busy: true });
    try {
      const got = await load();
      if (!got) return;
      const { bytes, fileName, restore } = got;
      // Hashed alongside opening, so keeping the PDF adds no wait. A restored PDF already has its id.
      const id = restore ? Promise.resolve(restore.id) : keepId(bytes);
      // pdf.js (and pdf-lib) load only now, so the open screen stays light.
      const { openPdf } = await import('../pdf/open');
      const result = await openPdf(bytes);
      if (!result.ok) {
        setStage({ kind: 'open', message: result.reason === 'needs-password' ? PASSWORD_MESSAGE : NOT_A_PDF_MESSAGE });
        return;
      }
      const session: Session = { recentId: await id, original: bytes, restored: restore && { state: restore.state, unsaved: restore.unsaved } };
      if (result.hasDigitalSignature) setStage({ kind: 'confirm', opened: result, fileName, session });
      else startEditor(result, fileName, session);
    } catch (e) {
      console.error('Opening the file failed', e);
      setStage({ kind: 'open', message: 'Something went wrong while opening this file. Please try again.' });
    } finally {
      opening.current = false;
    }
  }

  // The PDF really is open now (past the signature warning), so this is when it is kept.
  function startEditor(opened: Opened, fileName: string, session: Session) {
    if (session.recentId && !session.restored) noteOpened(session.recentId, fileName, session.original, opened.doc);
    setStage({ kind: 'editor', opened, fileName, session });
  }

  const onFile = (file: File) => void openFrom(async () => ({ bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name }));

  // From a Recent tile: the kept original goes through the same checks and warnings as a picked file.
  const onRecent = (id: string) =>
    void openFrom(async () => {
      const r = await getKept(id);
      if (!r) {
        setStage({ kind: 'open', message: RECENT_GONE_MESSAGE });
        return null;
      }
      return { bytes: new Uint8Array(await r.pdf.arrayBuffer()), fileName: r.fileName, restore: r };
    });

  // A PDF opened from the computer ("Open with", or the app set as the default for PDFs) takes the same
  // path as one picked here, with the same checks and warnings.
  useEffect(() => onLaunchedFile((file) => onFile(file)), []);

  // A PDF shared from another app on Android (WhatsApp, Gmail, Files): the same path again.
  useEffect(() => {
    let live = true;
    void sharedFile().then((file) => {
      if (live && file) onFile(file);
    });
    return () => {
      live = false;
    };
  }, []);

  // The document holds a worker and page caches; release them whenever we leave it.
  function backToOpen(opened: Opened) {
    void opened.doc.destroy();
    setStage({ kind: 'open' });
  }

  // Only the production build has a service worker; `vite dev` must stay untouched by it.
  const pwa = import.meta.env.PROD ? <PwaStatus /> : null;
  if (stage.kind === 'editor') {
    return (
      <>
        <Editor
          key={stage.fileName}
          open={stage.opened}
          fileName={stage.fileName}
          initial={stage.session.restored}
          recentId={stage.session.recentId}
          onClose={() => backToOpen(stage.opened)}
        />
        {pwa}
      </>
    );
  }
  return (
    <>
      {pwa}
      <OpenScreen
        onFile={onFile}
        onRecent={onRecent}
        message={stage.kind === 'open' ? stage.message : undefined}
        busy={stage.kind === 'open' && stage.busy}
      />
      {stage.kind === 'confirm' && (
        <div className="modal-backdrop">
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="sig-msg">
            <p id="sig-msg">{SIGNED_MESSAGE}</p>
            <div className="modal-actions">
              <button type="button" onClick={() => backToOpen(stage.opened)}>Cancel</button>
              <button type="button" className="primary" onClick={() => startEditor(stage.opened, stage.fileName, stage.session)}>
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
