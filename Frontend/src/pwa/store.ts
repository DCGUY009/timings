/** Install and update state for the installable web app (PWA). */
import { create } from 'zustand';
import { track } from '../analytics';

/** Chrome's install event; not part of the standard DOM types. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type Platform = 'ios' | 'android' | 'desktop';

const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;

export const platform: Platform =
  /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    ? 'ios'
    : /Android/.test(ua)
      ? 'android'
      : 'desktop';

/** Links opened inside another app (Instagram, Facebook...) cannot install anything. */
export const isInAppBrowser = /FBAN|FBAV|Instagram|Line\/|Snapchat|LinkedInApp|Twitter|; wv\)/.test(ua);

/** True when launched from the home screen icon. */
export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (!!window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

interface PwaState {
  installEvent: BeforeInstallPromptEvent | null;
  installed: boolean;
  /** Set when a new version has been downloaded and is waiting */
  applyUpdate: (() => void) | null;
  install: () => Promise<void>;
}

export const usePwaStore = create<PwaState>((set, get) => ({
  installEvent: null,
  installed: isStandalone(),
  applyUpdate: null,
  install: async () => {
    const event = get().installEvent;
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    track('app_install_prompt_answered', { outcome });
    set({ installEvent: null }); // the event can only be used once
  },
}));

/** Must run before React renders: Chrome fires the install event very early. */
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwaStore.setState({ installEvent: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => {
    track('app_installed', { platform });
    usePwaStore.setState({ installed: true, installEvent: null });
  });
}
