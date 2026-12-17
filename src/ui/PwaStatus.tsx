import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const OFFLINE_TOAST_MS = 4000;

// Registers the service worker and shows its two messages. A waiting update is never applied on
// its own: reloading would throw away edits the person has not saved yet, so they choose when.
export function PwaStatus() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    if (!offlineReady) return;
    const t = window.setTimeout(() => setOfflineReady(false), OFFLINE_TOAST_MS);
    return () => window.clearTimeout(t);
  }, [offlineReady, setOfflineReady]);

  if (needRefresh) {
    return (
      <div className="pwa-bar" role="status">
        <span>A new version is ready.</span>
        <button type="button" className="primary" onClick={() => void updateServiceWorker(true)}>Reload</button>
        <button type="button" className="ib" aria-label="Dismiss" onClick={() => setNeedRefresh(false)}>
          <span aria-hidden="true">&times;</span>
        </button>
      </div>
    );
  }
  if (offlineReady) {
    return (
      <div className="pwa-bar" role="status">
        <span>Ready to work offline.</span>
      </div>
    );
  }
  return null;
}
