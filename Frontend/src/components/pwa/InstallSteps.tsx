import { Share, SquarePlus, MoreVertical, ExternalLink, Download } from 'lucide-react';
import { isInAppBrowser, platform, usePwaStore } from '../../pwa/store';

const rowClass = 'flex items-center gap-2.5 text-xs font-sans text-on-surface-variant';
const iconClass = 'w-4 h-4 shrink-0 text-primary-container';

/** The install button where the browser offers one, written steps where it does not. */
export default function InstallSteps() {
  const installEvent = usePwaStore((s) => s.installEvent);
  const install = usePwaStore((s) => s.install);

  if (isInAppBrowser) {
    return (
      <p className={rowClass}>
        <ExternalLink className={iconClass} />
        Open this page in {platform === 'ios' ? 'Safari' : 'Chrome'} first (use the ⋯ menu), then install it from there.
      </p>
    );
  }
  if (installEvent) {
    return (
      <button
        onClick={() => void install()}
        className="inline-flex items-center justify-center gap-2 bg-primary-container text-on-primary-container font-bold text-sm px-5 py-3 rounded-xl hover:bg-white transition-all cursor-pointer w-full"
      >
        <Download className="w-4 h-4" /> Install app
      </button>
    );
  }
  if (platform === 'ios') {
    return (
      <ol className="space-y-2">
        <li className={rowClass}><Share className={iconClass} /> 1. Tap the Share button in your browser</li>
        <li className={rowClass}><SquarePlus className={iconClass} /> 2. Choose "Add to Home Screen"</li>
        <li className={rowClass}><Download className={iconClass} /> 3. Open Timings from your home screen and sign in</li>
      </ol>
    );
  }
  return (
    <p className={rowClass}>
      <MoreVertical className={iconClass} />
      Open your browser menu and choose "Install app" or "Add to Home screen".
    </p>
  );
}
