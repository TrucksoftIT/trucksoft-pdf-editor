import { useCallback, useRef, useState, type DragEvent } from 'react';
import { CalendarDays, Download, FileUp, Highlighter, Lock, Signature, TextCursorInput, type LucideIcon } from 'lucide-react';
import { Brand } from './BrandMark';
import { InstallSteps } from './InstallSteps';
import { useInstall } from './useInstall';
import { RecentPdfs } from './RecentPdfs';

interface Props {
  onFile: (file: File) => void;
  onRecent: (id: string) => void;
  message?: string;
  busy?: boolean;
}

const TILES: { title: string; line: string; icon: LucideIcon; tint: string }[] = [
  { title: 'Fill a form', line: "Type into the form's own boxes.", icon: TextCursorInput, tint: 'blue' },
  { title: 'Sign', line: 'Draw or upload your signature once, use it anywhere.', icon: Signature, tint: 'orange' },
  { title: 'Add text and dates', line: 'Tap beside a label like Full name: and type.', icon: CalendarDays, tint: 'yellow' },
  { title: 'Draw and highlight', line: 'Pen, marker and eraser, like Edge.', icon: Highlighter, tint: 'red' },
];

export function OpenScreen({ onFile, onRecent, message, busy }: Props) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Every action needs a PDF first, so every way in starts at the file picker.
  const choose = () => input.current?.click();
  const install = useInstall();
  const [steps, setSteps] = useState(false);
  const closeSteps = useCallback(() => setSteps(false), []);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  }

  return (
    <div className="home">
      <header className="home-top">
        <Brand size={28} />
        <div className="home-top-end">
          <span className="home-tag">TruckSoft internal tool</span>
          {install.kind && (
            <span className="tipwrap">
              <button
                type="button"
                className="install-btn"
                aria-label="Install app"
                aria-describedby="install-tip"
                onClick={() => (install.kind === 'prompt' ? void install.promptInstall() : setSteps(true))}
              >
                <Download aria-hidden="true" focusable="false" size={18} strokeWidth={1.75} />
                Install app
              </button>
              <span className="tip" role="tooltip" id="install-tip">Install PDF Editor on this device</span>
            </span>
          )}
        </div>
      </header>
      {steps && install.kind && install.kind !== 'prompt' && <InstallSteps kind={install.kind} onClose={closeSteps} />}

      <main className="home-main">
        <section className="hero">
          <div className="hero-text">
            <h1>Open a PDF</h1>
            <p className="lede">Add your name, a date or a signature, then save or share it.</p>
          </div>
          <div
            className={'drop' + (over ? ' over' : '')}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
          >
            <FileUp className="drop-icon" aria-hidden="true" focusable="false" size={32} strokeWidth={1.6} />
            <p className="drop-title">Drop a PDF here or choose a file</p>
            <button type="button" className="primary" onClick={choose} disabled={busy}>
              Choose a PDF
            </button>
            <input
              ref={input}
              id="pdf-file"
              type="file"
              accept="application/pdf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
                // Clear it so choosing the same file again (after Cancel or an error) still fires change.
                e.target.value = '';
              }}
            />
            {busy && <p className="picked" role="status">Opening...</p>}
            <p className="drop-note">Your file stays on this device. Nothing is uploaded.</p>
          </div>
          {message && <p className="error hero-error" role="alert">{message}</p>}
        </section>

        <RecentPdfs onOpen={onRecent} busy={busy} />

        <section className="can-do" aria-labelledby="can-do-title">
          <h2 id="can-do-title">What you can do</h2>
          <ul className="tiles">
            {TILES.map(({ title, line, icon: Icon, tint }) => (
              <li key={title}>
                <button type="button" className={`tile tint-${tint}`} onClick={choose}>
                  <Icon className="tile-icon" aria-hidden="true" focusable="false" size={26} strokeWidth={1.75} />
                  <span className="tile-title">{title}</span>
                  <span className="tile-line">{line}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="home-foot">
        <Lock aria-hidden="true" focusable="false" size={14} />
        Files and signatures stay on this device.
      </footer>
    </div>
  );
}
