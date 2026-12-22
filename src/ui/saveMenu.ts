// Pure pieces of the Save split button, kept apart so they can be unit-tested.

// The item a key moves focus to in a vertical menu (WAI-ARIA menu pattern): the arrows wrap,
// Home and End jump. null means the key is not a menu movement key.
export function nextMenuIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowUp':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

// navigator.userAgentData.platform ("macOS") where there is one, else the older navigator.platform ("MacIntel").
export function isApplePlatform(platform: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

// The editor saves on Ctrl+S, or Cmd+S on Apple keyboards; the hint and aria-keyshortcuts say which.
export function saveShortcut(apple: boolean): { hint: string; aria: string } {
  return apple ? { hint: '⌘S', aria: 'Meta+S' } : { hint: 'Ctrl+S', aria: 'Control+S' };
}

export function currentPlatform(): string {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return nav.userAgentData?.platform || nav.platform || '';
}
