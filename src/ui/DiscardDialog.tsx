import { useEffect, useRef } from 'react';

interface Props {
  onKeep: () => void;
  onDiscard: () => void;
}

// Asked before Close throws away unsaved edits. The safe choice has focus, so Enter or Escape
// never loses work by accident.
export function DiscardDialog({ onKeep, onDiscard }: Props) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onKeep();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onKeep]);

  return (
    <div className="modal-backdrop">
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="discard-title" aria-describedby="discard-body">
        <h2 id="discard-title" className="modal-title">Discard your changes?</h2>
        <p id="discard-body">Your edits to this PDF haven't been saved.</p>
        <div className="modal-actions">
          <button type="button" className="danger" onClick={onDiscard}>Discard</button>
          <button type="button" ref={keep} className="primary" onClick={onKeep}>Keep editing</button>
        </div>
      </div>
    </div>
  );
}
