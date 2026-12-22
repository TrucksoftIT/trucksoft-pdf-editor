import { useEffect, useRef } from 'react';
import type { InstallKind } from './useInstall';

interface Props {
  kind: Exclude<InstallKind, 'prompt'>;
  onClose: () => void;
}

const STEPS: Record<Props['kind'], string> = {
  ios: 'Tap the Share button, then Add to Home Screen.',
  'mac-safari': 'In the menu bar choose File, then Add to Dock.',
};

// Safari cannot be asked to install from a page, so this tells the person where its own menu item is.
export function InstallSteps({ kind, onClose }: Props) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab') {
        // A modal keeps Tab inside itself; Close is the only control here, so focus stays on it.
        e.preventDefault();
        close.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="install-title" aria-describedby="install-steps">
        <h2 id="install-title" className="modal-title">Install PDF Editor</h2>
        <p id="install-steps">{STEPS[kind]}</p>
        <div className="modal-actions">
          <button type="button" ref={close} className="primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
