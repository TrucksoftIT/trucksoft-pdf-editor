import { useCallback, useEffect, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { listSignatures, type SavedSignature } from '../signatures/store';
import { SignatureSheet } from './SignatureSheet';
import { SignatureThumb } from './SignatureThumb';
import { useSignatureExport } from './useSignatureExport';

// The home page's view of the on-device signature library. Adding goes through the same sheet the
// editor uses, in its library-only mode: there is no PDF open to place a signature on.
export function HomeSignatures() {
  const [sigs, setSigs] = useState<SavedSignature[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [adding, setAdding] = useState(false);
  const image = useSignatureExport();

  const reload = useCallback(async () => {
    try {
      setSigs(await listSignatures());
      setLoadError(false);
    } catch (e) {
      console.error('Reading saved signatures failed', e);
      setSigs([]);
      setLoadError(true);
    }
  }, []);
  useEffect(() => void reload(), [reload]);

  const done = () => {
    setAdding(false);
    void reload();
  };

  return (
    <section className="panel home-sigs" aria-labelledby="home-sigs-title">
      <div className="panel-head">
        <h2 id="home-sigs-title">My signatures</h2>
        <button type="button" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" focusable="false" size={18} />
          Add a signature
        </button>
      </div>
      {loadError && <p className="error" role="alert">Saved signatures can't be read in this browser right now.</p>}
      {image.error && <p className="error" role="alert">{image.error}</p>}
      {sigs && sigs.length === 0 && !loadError && <p className="empty">No saved signatures yet. Add one now and it'll be ready when you open a PDF.</p>}
      {sigs && sigs.length > 0 && (
        <ul className="sig-cards">
          {sigs.map((s) => (
            <li className="sig-card" key={s.id} aria-label={s.name}>
              <SignatureThumb sig={s} />
              <span className="sig-card-name">{s.name}</span>
              <span className="sig-card-actions">
                <button type="button" aria-label="Download as JPG" onClick={() => void image.exportAs(s, 'jpg')}>
                  <Download aria-hidden="true" focusable="false" size={16} />
                  JPG
                </button>
                <button type="button" aria-label="Download as PNG" onClick={() => void image.exportAs(s, 'png')}>
                  <Download aria-hidden="true" focusable="false" size={16} />
                  PNG
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding && <SignatureSheet startIn="draw" onClose={done} onSaved={done} />}
      {image.dialog}
    </section>
  );
}
