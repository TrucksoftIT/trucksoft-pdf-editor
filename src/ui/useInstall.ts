import { useSyncExternalStore } from 'react';

// The "Install app" button on the home page. Chrome and Edge (computers and Android) say the app can be
// installed by firing beforeinstallprompt, and only that event can open their install prompt. Safari has
// no such event, so on iPhone, iPad and Mac Safari the button shows the steps instead. Everywhere else
// (Firefox, for one) there is no way in from a page, so there is no button.

type InstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export type InstallKind = 'prompt' | 'ios' | 'mac-safari';

let deferred: InstallPromptEvent | null = null;
let prompting = false;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// Listened for at module load, not in a component: the event can fire before React has mounted, and it
// is fired once, so a late listener would never see it. main.tsx imports this module first.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Keeps the browser's own mini prompt away; the button decides when to ask.
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    notify();
  });
}

// Running as the installed app already (Android, computers, or an iPhone home-screen icon).
function isInstalledApp(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

// Every browser on iPhone and iPad is Safari underneath, and all of them can Add to Home Screen.
// iPadOS presents itself as a Mac ("MacIntel"), but a Mac has no multi-touch screen.
function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

// Safari 17 and later on a Mac can add a web app to the Dock; Chrome, Edge and Firefox on a Mac say
// "Safari" in their user agent too, so they are ruled out by name.
function isMacSafari(): boolean {
  const ua = navigator.userAgent;
  return /Macintosh/.test(ua) && /Version\/[\d.]+.*Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua);
}

function kind(): InstallKind | null {
  if (installed || isInstalledApp()) return null;
  if (deferred) return 'prompt';
  if (isIos()) return 'ios';
  if (isMacSafari()) return 'mac-safari';
  return null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Opens the browser's install prompt. The event works once only, so it is dropped once the person has
// chosen; Chrome fires a fresh one later if the app can still be installed.
async function promptInstall(): Promise<void> {
  const e = deferred;
  if (!e || prompting) return;
  prompting = true;
  try {
    await e.prompt();
    await e.userChoice;
  } catch (err) {
    console.error('The install prompt failed', err);
  } finally {
    prompting = false;
    if (deferred === e) deferred = null;
    notify();
  }
}

export function useInstall(): { kind: InstallKind | null; promptInstall: () => Promise<void> } {
  return { kind: useSyncExternalStore(subscribe, kind), promptInstall };
}
