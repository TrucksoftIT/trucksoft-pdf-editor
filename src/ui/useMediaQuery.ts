import { useEffect, useState } from 'react';

// The layout switch the stylesheet also uses: narrow screens and touch screens get the phone layout.
export const PHONE_LAYOUT = '(max-width: 640px), (pointer: coarse)';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    // Rotating a tablet or resizing a window can cross the line while a PDF is open.
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}
