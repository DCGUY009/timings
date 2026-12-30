import { useState } from 'react';
import { X } from 'lucide-react';
import { track } from '../../analytics';
import { platform, usePwaStore } from '../../pwa/store';
import { IconButton } from '../ui/controls';
import InstallSteps from './InstallSteps';

const DISMISS_KEY = 'timings_install_dismissed_at';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

const recentlyDismissed = () => {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < SNOOZE_MS;
  } catch {
    return false;
  }
};

/** Offered to phone visitors who have not installed the app. Part of the page, so it never covers anything. */
export default function InstallCard({ className = '' }: { className?: string }) {
  const installed = usePwaStore((s) => s.installed);
  const [dismissed, setDismissed] = useState(recentlyDismissed);
  if (installed || dismissed || platform === 'desktop') return null;

  const dismiss = () => {
    track('app_install_banner_dismissed', { platform });
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* storage unavailable */
    }
    setDismissed(true);
  };

  return (
    <section aria-label="Install Timings" className={`rounded-2xl bg-surface border border-line p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3 -mt-1.5 -mr-2">
        <h2 className="text-lg font-semibold pt-2">Want Timings on your phone?</h2>
        <IconButton label="Not now" onClick={dismiss}><X className="w-5 h-5" /></IconButton>
      </div>
      <p className="text-ink-2 mt-0.5 mb-4">Add it to your home screen. It opens full screen, like any other app.</p>
      <InstallSteps />
    </section>
  );
}
