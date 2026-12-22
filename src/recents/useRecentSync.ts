import { useCallback, useEffect, useRef } from 'react';
import type { EditorState } from '../model/types';
import { saveEdits } from './recents';

const DEBOUNCE_MS = 800;

// Keeps a Recent PDF's stored edits in step with the editor: shortly after the last change, and at once
// when the page is hidden or unloaded, so a phone that kills the tab in the background loses at most
// a moment of work. `id` null means this PDF is not being kept.
export function useRecentSync(id: string | null, state: EditorState, unsaved: boolean): { discard: (saved: EditorState) => void } {
  const latest = useRef({ state, unsaved });
  // What the store already has. Starting from what the editor started with means opening a PDF, or
  // reopening one from its tile, writes nothing until something actually changes.
  const written = useRef({ state, unsaved });
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const stopped = useRef(false);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const cur = latest.current;
    if (!id || stopped.current || (cur.state === written.current.state && cur.unsaved === written.current.unsaved)) return;
    written.current = cur;
    void saveEdits(id, cur.state, cur.unsaved);
  }, [id]);

  useEffect(() => {
    latest.current = { state, unsaved };
    if (!id || (state === written.current.state && unsaved === written.current.unsaved)) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, DEBOUNCE_MS);
  }, [id, state, unsaved, flush]);

  useEffect(() => {
    if (!id) return;
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      // Closing the PDF: whatever is still waiting is written now.
      flush();
    };
  }, [id, flush]);

  // Close, then Discard: the kept copy goes back to the last saved (or opened) state as well, so the
  // tile does not bring back edits the person chose to throw away.
  const discard = useCallback(
    (saved: EditorState) => {
      clearTimeout(timer.current);
      if (!id || stopped.current) return;
      stopped.current = true;
      void saveEdits(id, saved, false);
    },
    [id],
  );

  return { discard };
}
