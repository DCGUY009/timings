import { Share, SquarePlus } from 'lucide-react';
import { isInAppBrowser, platform, usePwaStore } from '../../pwa/store';
import { Button } from '../ui/controls';

/** An install button where the browser offers one, written steps where it does not. */
export default function InstallSteps() {
  const installEvent = usePwaStore((s) => s.installEvent);
  const install = usePwaStore((s) => s.install);

  if (isInAppBrowser) {
    return <p className="text-ink-2">Open this page in {platform === 'ios' ? 'Safari' : 'Chrome'} first, then add it from there.</p>;
  }
  if (installEvent) {
    return <Button variant="secondary" onClick={() => void install()} className="w-full sm:w-auto">Install Timings</Button>;
  }
  if (platform === 'ios') {
    return (
      <ol className="space-y-2 text-ink-2 list-decimal pl-5">
        <li>Tap Share <Share aria-hidden className="inline w-4.5 h-4.5 align-[-3px] mx-0.5 text-ink" /> in your browser.</li>
        <li>Choose Add to Home Screen <SquarePlus aria-hidden className="inline w-4.5 h-4.5 align-[-3px] mx-0.5 text-ink" />.</li>
        <li>Open Timings from your home screen and log in.</li>
      </ol>
    );
  }
  return <p className="text-ink-2">Open your browser's menu and choose Install app or Add to Home screen.</p>;
}
