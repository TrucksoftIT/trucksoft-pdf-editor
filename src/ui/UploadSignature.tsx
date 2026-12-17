import { useEffect, useRef, useState } from 'react';
import { imageFileToSignature } from '../signatures/cleanup';

export const NO_SIGNATURE_MESSAGE = 'No signature found in this photo.';
const UNREADABLE_MESSAGE = "This photo couldn't be read. Try a PNG or JPG.";
const DEFAULT_STRENGTH = 0.5;
// Dragging the slider fires many events; clean-up of a big photo is not free on a phone.
const DEBOUNCE_MS = 150;

type Cleaned = { png: Uint8Array; w: number; h: number };

interface Props {
  onSave: (name: string, s: Cleaned) => void;
  onBack: () => void;
  error?: string;
}

export function UploadSignature({ onSave, onBack, error }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [strength, setStrength] = useState(DEFAULT_STRENGTH);
  const [name, setName] = useState('Signature');
  const [result, setResult] = useState<Cleaned | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return;
    // A newer slider position or photo supersedes this run; its late result must be dropped.
    let stale = false;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const r = await imageFileToSignature(file, strength);
        if (stale) return;
        // A blank photo comes back as a 1x1 transparent PNG: nothing worth saving.
        if (r.w === 1 && r.h === 1) {
          setResult(null);
          setProblem(NO_SIGNATURE_MESSAGE);
        } else {
          setResult(r);
          setProblem(null);
        }
      } catch (e) {
        if (stale) return;
        console.error('Cleaning up the signature photo failed', e);
        setResult(null);
        setProblem(UNREADABLE_MESSAGE);
      } finally {
        if (!stale) setBusy(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [file, strength]);

  useEffect(() => {
    if (!result) {
      setUrl(undefined);
      return;
    }
    const u = URL.createObjectURL(new Blob([result.png], { type: 'image/png' }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [result]);

  return (
    <div className="upload-sig">
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        aria-label="Photo of your signature"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setResult(null);
            setProblem(null);
            setFile(f);
          }
          e.target.value = ''; // picking the same photo again must still fire change
        }}
      />
      {file && (
        <>
          <div className="checker sig-preview-box" aria-busy={busy}>
            {url && <img className="sig-preview" src={url} alt="Cleaned-up signature" />}
            {!url && !problem && <span className="note">Cleaning up…</span>}
          </div>
          <label className="field-row">
            Clean-up
            <input type="range" min={0} max={1} step={0.05} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
          </label>
        </>
      )}
      {(problem || error) && <p className="error" role="alert">{problem ?? error}</p>}
      <label className="field-row">
        Name
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="sheet-actions">
        <button type="button" onClick={onBack}>Back</button>
        <button type="button" className="primary" disabled={!result || busy} onClick={() => result && onSave(name, result)}>
          Save
        </button>
      </div>
    </div>
  );
}
