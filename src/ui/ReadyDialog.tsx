import { useId } from 'react';

interface Props {
  // e.g. "Your PDF is ready: label-signed.pdf"
  message: string;
  error?: string;
  sharing?: boolean;
  onClose: () => void;
  onDownload: () => void;
  onShare: () => void;
}

// The phone hand-off for a finished file. Sharing needs a fresh tap: iOS Safari rejects
// navigator.share once an await on slow work has used up the original gesture.
export function ReadyDialog({ message, error, sharing, onClose, onDownload, onShare }: Props) {
  const id = useId();
  return (
    <div className="modal-backdrop ready-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={id}>
        <p id={id}>{message}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={sharing}>Close</button>
          <button type="button" disabled={sharing} onClick={onDownload}>Download</button>
          <button type="button" className="primary" onClick={onShare} disabled={sharing}>Share</button>
        </div>
      </div>
    </div>
  );
}
