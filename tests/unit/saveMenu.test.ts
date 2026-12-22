import { describe, expect, it } from 'vitest';
import { isApplePlatform, nextMenuIndex, saveShortcut } from '../../src/ui/saveMenu';

describe('nextMenuIndex', () => {
  it('moves down and up with wrap-around, and jumps with Home and End', () => {
    expect(nextMenuIndex('ArrowDown', 0, 2)).toBe(1);
    expect(nextMenuIndex('ArrowDown', 1, 2)).toBe(0);
    expect(nextMenuIndex('ArrowUp', 0, 2)).toBe(1);
    expect(nextMenuIndex('ArrowUp', 1, 2)).toBe(0);
    expect(nextMenuIndex('Home', 1, 3)).toBe(0);
    expect(nextMenuIndex('End', 0, 3)).toBe(2);
  });

  it('stays put with a single item and ignores other keys', () => {
    expect(nextMenuIndex('ArrowDown', 0, 1)).toBe(0);
    expect(nextMenuIndex('ArrowUp', 0, 1)).toBe(0);
    expect(nextMenuIndex('Enter', 0, 2)).toBeNull();
    expect(nextMenuIndex('a', 0, 2)).toBeNull();
    expect(nextMenuIndex('ArrowDown', 0, 0)).toBeNull();
  });
});

describe('save shortcut', () => {
  it('knows Apple platforms from either the old or the new platform string', () => {
    expect(isApplePlatform('MacIntel')).toBe(true);
    expect(isApplePlatform('macOS')).toBe(true);
    expect(isApplePlatform('iPad')).toBe(true);
    expect(isApplePlatform('Win32')).toBe(false);
    expect(isApplePlatform('Windows')).toBe(false);
    expect(isApplePlatform('Linux x86_64')).toBe(false);
    expect(isApplePlatform('')).toBe(false);
  });

  it('shows ⌘S on a Mac and Ctrl+S elsewhere, with the matching aria-keyshortcuts value', () => {
    expect(saveShortcut(true)).toEqual({ hint: '⌘S', aria: 'Meta+S' });
    expect(saveShortcut(false)).toEqual({ hint: 'Ctrl+S', aria: 'Control+S' });
  });
});
