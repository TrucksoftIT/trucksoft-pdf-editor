import { useEffect, useId, useRef } from 'react';
import { Download, Share } from 'lucide-react';

interface Props {
  onShare: () => void;
  onDownload: () => void;
  onCancel: () => void;
}

// The phone's "Save or share" choice, as a bottom sheet. Only shown where the browser can share files;
// elsewhere Save on a phone downloads straight away. Share comes first: on a phone the PDF usually goes
// on to WhatsApp or email rather than into Downloads.
export function SaveSheet({ onShare, onDownload, onCancel }: Props) {
  const titleId = useId();
  const subId = useId();
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => first.current?.focus(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Tab' && box.current) {
        // A modal keeps Tab inside itself, otherwise focus walks into the page behind it.
        const els = Array.from(box.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
        const at = els.indexOf(document.activeElement as HTMLButtonElement);
        if (at === -1 || (e.shiftKey && at === 0) || (!e.shiftKey && at === els.length - 1)) {
          e.preventDefault();
          els[e.shiftKey ? els.length - 1 : 0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="sheet save-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box}>
        <h2 id={titleId}>Save or share</h2>
        <div className="save-choices">
          {/* The label is the visible title; the subtitle is a description, so the name stays "Share…". */}
          <button ref={first} type="button" className="save-choice" aria-label="Share…" aria-describedby={subId} onClick={onShare}>
            <span className="choice-icon primary-icon" aria-hidden="true"><Share size={20} strokeWidth={2} /></span>
            <span className="choice-text">
              <span className="choice-title">Share…</span>
              <span className="choice-sub" id={subId}>WhatsApp, email and more</span>
            </span>
          </button>
          <button type="button" className="save-choice" onClick={onDownload}>
            <span className="choice-icon" aria-hidden="true"><Download size={20} strokeWidth={2} /></span>
            <span className="choice-text">
              <span className="choice-title">Download to this phone</span>
            </span>
          </button>
        </div>
        <div className="sheet-actions">
          <button type="button" className="save-cancel" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
