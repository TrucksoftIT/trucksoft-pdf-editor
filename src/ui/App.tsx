import { useState } from 'react';
import type { OpenResult } from '../pdf/open';
import { OpenScreen } from './OpenScreen';
import { Editor } from './Editor';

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

  async function onFile(file: File) {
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
    } catch {
      setStage({ kind: 'open', message: 'Something went wrong while opening this file. Please try again.' });
    }
  }

  // The document holds a worker and page caches; release them whenever we leave it.
  function backToOpen(opened: Opened) {
    void opened.doc.destroy();
    setStage({ kind: 'open' });
  }

  if (stage.kind === 'editor') {
    return <Editor key={stage.fileName} open={stage.opened} fileName={stage.fileName} onClose={() => backToOpen(stage.opened)} />;
  }
  return (
    <>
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
