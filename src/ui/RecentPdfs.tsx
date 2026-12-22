import { useCallback, useEffect, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { forget, forgetAll, listKept, recentsOn, setRecentsOn } from '../recents/recents';
import { formatEdited } from '../lib/date';
import { ConfirmDialog } from './ConfirmDialog';

interface Props {
  onOpen: (id: string) => void;
  busy?: boolean;
}

type Tile = { id: string; fileName: string; updatedAt: number; unsaved: boolean; thumbUrl: string | null };

const kept = (n: number) => (n === 1 ? 'the recent PDF' : `the ${n} recent PDFs`);

// Recent PDFs on the home page. Off by default, because office computers can be shared: only when
// switched on are the last few PDFs (and their edits) kept, on this device only.
export function RecentPdfs({ onOpen, busy }: Props) {
  const [on, setOn] = useState(recentsOn);
  // null while the list loads, so the empty message never flashes before the tiles.
  const [tiles, setTiles] = useState<Tile[] | null>(null);
  const [ask, setAsk] = useState<'off' | 'clear' | null>(null);
  const cancelAsk = useCallback(() => setAsk(null), []);

  useEffect(() => {
    if (!on) {
      setTiles(null);
      return;
    }
    let live = true;
    const urls: string[] = [];
    void listKept().then((list) => {
      if (!live) return;
      setTiles(
        list.map((r) => {
          const thumbUrl = r.thumb ? URL.createObjectURL(r.thumb) : null;
          if (thumbUrl) urls.push(thumbUrl);
          return { id: r.id, fileName: r.fileName, updatedAt: r.updatedAt, unsaved: r.unsaved, thumbUrl };
        }),
      );
    });
    return () => {
      live = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [on]);

  const turnOff = () => {
    setAsk(null);
    setOn(false);
    void setRecentsOn(false);
  };
  const onSwitch = () => {
    if (!on) {
      void setRecentsOn(true);
      setOn(true);
    } else if (tiles && tiles.length > 0) setAsk('off');
    else turnOff();
  };
  const remove = (id: string) => {
    setTiles((t) => t && t.filter((x) => x.id !== id));
    void forget(id);
  };
  const clearAll = () => {
    setAsk(null);
    setTiles([]);
    void forgetAll();
  };

  const count = tiles?.length ?? 0;
  return (
    <section className="recent" aria-labelledby="recent-title">
      <div className="recent-head">
        <h2 id="recent-title">Recent</h2>
        {on && count > 0 && (
          <button type="button" className="text-btn" onClick={() => setAsk('clear')}>Clear all</button>
        )}
      </div>
      <div className="recent-setting">
        <button
          type="button"
          id="recent-switch"
          role="switch"
          aria-checked={on}
          aria-describedby="recent-help"
          className="switch"
          onClick={onSwitch}
        >
          <span className="switch-knob" aria-hidden="true" />
        </button>
        <div className="recent-setting-text">
          <label htmlFor="recent-switch" className="recent-label">Remember recent PDFs on this device</label>
          <span id="recent-help" className="recent-help">Off by default. Anyone using this browser can see and open them.</span>
        </div>
      </div>
      {on && tiles && count === 0 && <p className="recent-empty">PDFs you open will appear here.</p>}
      {on && tiles && count > 0 && (
        <ul className="recent-list">
          {tiles.map((t) => (
            <li key={t.id} className="recent-item">
              <button type="button" className="recent-open" onClick={() => onOpen(t.id)} disabled={busy}>
                <span className="recent-thumb">
                  {t.thumbUrl ? (
                    <img src={t.thumbUrl} alt="" />
                  ) : (
                    <FileText aria-hidden="true" focusable="false" size={32} strokeWidth={1.5} />
                  )}
                </span>
                <span className="recent-name" title={t.fileName}>{t.fileName}</span>
                <span className="recent-when">{formatEdited(t.updatedAt)}</span>
                {t.unsaved && <span className="recent-unsaved">Not saved yet</span>}
              </button>
              <button type="button" className="ib recent-remove" aria-label={`Remove ${t.fileName} from recent`} onClick={() => remove(t.id)}>
                <X aria-hidden="true" focusable="false" size={18} strokeWidth={2} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {ask === 'off' && (
        <ConfirmDialog
          message={`Turn off and delete ${kept(count)} kept on this device?`}
          confirmLabel="Turn off and delete"
          onConfirm={turnOff}
          onCancel={cancelAsk}
        />
      )}
      {ask === 'clear' && (
        <ConfirmDialog message={`Delete ${kept(count)} kept on this device?`} confirmLabel="Delete" onConfirm={clearAll} onCancel={cancelAsk} />
      )}
    </section>
  );
}
