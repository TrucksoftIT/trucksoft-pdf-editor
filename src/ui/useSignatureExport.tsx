import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { SavedSignature } from '../signatures/store';
import { renderSignatureImage, type ImageFormat } from '../signatures/image';
import { canShareFiles, downloadBlob, isPhoneLike, shareFile } from '../save/deliver';
import { ReadyDialog } from './ReadyDialog';

// An exported image waiting for the phone's Share / Download choice.
type Ready = { file: File; error?: string; sharing?: boolean };

interface SignatureExport {
  exportAs: (s: SavedSignature, format: ImageFormat) => Promise<void>;
  error?: string;
  // The Share / Download dialog, or null; render it where the caller's modal layering wants it.
  dialog: ReactNode;
  // Set while the dialog is open, so a surrounding modal can hand it Tab and Escape.
  dialogRef: RefObject<HTMLDivElement>;
}

// Signature to JPG / PNG, delivered like a saved PDF: computers download, phones get Share / Download.
export function useSignatureExport(): SignatureExport {
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<string>();
  const dialogRef = useRef<HTMLDivElement>(null);
  // As in SaveBar: a second tap while the share sheet opens would reject and read as a failure.
  const sharingNow = useRef(false);

  useEffect(() => {
    if (!ready) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sharingNow.current) setReady(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ready]);

  async function exportAs(s: SavedSignature, format: ImageFormat) {
    setError(undefined);
    let file: File;
    try {
      file = await renderSignatureImage(s, format);
    } catch (e) {
      console.error('Making a signature image failed', e);
      setError("That signature couldn't be made into an image. Please try again.");
      return;
    }
    if (isPhoneLike() && canShareFiles(file)) setReady({ file });
    else downloadBlob(file, file.name);
  }

  async function share(r: Ready) {
    if (sharingNow.current) return;
    sharingNow.current = true;
    setReady({ ...r, error: undefined, sharing: true });
    try {
      const result = await shareFile(r.file);
      setReady(result === 'shared' ? null : { ...r, error: undefined, sharing: false });
    } catch (e) {
      console.error('Sharing failed', e);
      setReady({ ...r, error: "Sharing didn't work. You can download the file instead.", sharing: false });
    } finally {
      sharingNow.current = false;
    }
  }

  const dialog = ready && (
    <div ref={dialogRef}>
      <ReadyDialog
        message={`Your image is ready: ${ready.file.name}`}
        error={ready.error}
        sharing={ready.sharing}
        onClose={() => setReady(null)}
        onDownload={() => {
          downloadBlob(ready.file, ready.file.name);
          setReady(null);
        }}
        onShare={() => void share(ready)}
      />
    </div>
  );

  return { exportAs, error, dialog, dialogRef };
}
