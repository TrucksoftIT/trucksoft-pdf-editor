import { useEffect, useRef, useState } from 'react';
import type { OpenResult } from '../pdf/open';
import { OpenScreen } from './OpenScreen';
import { Editor } from './Editor';
import { PwaStatus } from './PwaStatus';
import { onLaunchedFile } from './launchQueue';
import { sharedFile } from './sharedFile';

type Opened = Extract<OpenResult, { ok: true }>;

type Stage =
  | { kind: 'open'; message?: string; busy?: boolean }
  | { kind: 'confirm'; opened: Opened; fileName: string }
  | { kind: 'editor'; opened: Opened; fileName: string };

export const PASSWORD_MESSAGE = 'This file is password-protected. Remove the password first, then open it again.';
export const NOT_A_PDF_MESSAGE = "This file isn't a PDF we can open.";
export const SIGNED_MESSAGE = 'This PDF has a digital signature. Saving changes will make that signature invalid.';

export function App() {
  const [stage, setStage] = useState<Stage>({ kind: 'open' });
  // A ref, not the stage: a second file picked or dropped before React re-renders must see it too.
  const opening = useRef(false);

  async function onFile(file: File) {
    // A second file while one is opening would race it: whichever finished last would win.
    if (opening.current) return;
    opening.current = true;
    setStage({ kind: 'open', busy: true });
    try {
      // pdf.js (and pdf-lib) load only now, so the open screen stays light.
      const { openPdf } = await import('../pdf/open');
      const result = await openPdf(new Uint8Array(await file.arrayBuffer()));
      if (!result.ok) {
        setStage({ kind: 'open', message: result.reason === 'needs-password' ? PASSWORD_MESSAGE : NOT_A_PDF_MESSAGE });
      } else if (result.hasDigitalSignature) {
        setStage({ kind: 'confirm', opened: result, fileName: file.name });
      } else {
        setStage({ kind: 'editor', opened: result, fileName: file.name });
      }
    } catch (e) {
      console.error('Opening the file failed', e);
      setStage({ kind: 'open', message: 'Something went wrong while opening this file. Please try again.' });
    } finally {
      opening.current = false;
    }
  }

  // A PDF opened from the computer ("Open with", or the app set as the default for PDFs) takes the same
  // path as one picked here, with the same checks and warnings.
  useEffect(() => onLaunchedFile((file) => void onFile(file)), []);

  // A PDF shared from another app on Android (WhatsApp, Gmail, Files): the same path again.
  useEffect(() => {
    let live = true;
    void sharedFile().then((file) => {
      if (live && file) void onFile(file);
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
        <Editor key={stage.fileName} open={stage.opened} fileName={stage.fileName} onClose={() => backToOpen(stage.opened)} />
        {pwa}
      </>
    );
  }
  return (
    <>
      {pwa}
      <OpenScreen onFile={onFile} message={stage.kind === 'open' ? stage.message : undefined} busy={stage.kind === 'open' && stage.busy} />
      {stage.kind === 'confirm' && (
        <div className="modal-backdrop">
          <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="sig-msg">
            <p id="sig-msg">{SIGNED_MESSAGE}</p>
            <div className="modal-actions">
              <button type="button" onClick={() => backToOpen(stage.opened)}>Cancel</button>
              <button type="button" className="primary" onClick={() => setStage({ kind: 'editor', opened: stage.opened, fileName: stage.fileName })}>
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
