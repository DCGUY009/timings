import { useEffect, useState } from 'react';
import { Smartphone, RefreshCw, WifiOff, X } from 'lucide-react';
import { platform, usePwaStore } from '../../pwa/store';
import InstallSteps from './InstallSteps';
import { track } from '../../analytics';

const DISMISS_KEY = 'timings_install_dismissed_at';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

const recentlyDismissed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < SNOOZE_MS;
  } catch {
    return false;
  }
};

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** Offline, update and "get this on your phone" banners. */
export default function PwaBanners({ offerInstall, aboveTabBar }: { offerInstall: boolean; aboveTabBar: boolean }) {
  const installed = usePwaStore((s) => s.installed);
  const applyUpdate = usePwaStore((s) => s.applyUpdate);
  const online = useOnline();
  const [dismissed, setDismissed] = useState(recentlyDismissed);

  const showInstall = offerInstall && !installed && !dismissed && platform !== 'desktop';

  const dismiss = () => {
    track('app_install_banner_dismissed', { platform });
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* storage unavailable */
    }
    setDismissed(true);
  };

  if (online && !applyUpdate && !showInstall) return null;

  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 z-[60] w-full max-w-md px-4 space-y-2 pointer-events-none ${
        aboveTabBar ? 'bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-6' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {!online && (
        <div role="status" className="pointer-events-auto flex items-center gap-3 bg-surface-container-high border border-outline-variant rounded-2xl p-3 text-xs text-on-surface">
          <WifiOff className="w-4 h-4 shrink-0" /> You are offline. Saving and syncing need a connection.
        </div>
      )}
      {applyUpdate && (
        <button
          onClick={applyUpdate}
          className="pointer-events-auto w-full flex items-center justify-center gap-2 bg-surface-container-high border border-primary-container/40 text-primary-container rounded-2xl p-3 text-xs font-bold cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" /> A new version is ready. Tap to update.
        </button>
      )}
      {showInstall && (
        <div className="pointer-events-auto bg-surface-container-high border border-primary-container/40 rounded-2xl p-4 shadow-2xl space-y-3">
          <div className="flex items-start gap-3">
            <Smartphone className="w-5 h-5 shrink-0 text-primary-container mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-bold text-on-surface">Want Timings on your phone?</p>
              <p className="text-xs text-on-surface-variant mt-0.5">Install it from your browser. It opens full screen like any other app.</p>
            </div>
            <button onClick={dismiss} aria-label="Not now" className="p-1 text-on-surface-variant cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <InstallSteps />
        </div>
      )}
    </div>
  );
}
