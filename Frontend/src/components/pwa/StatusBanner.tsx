import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { usePwaStore } from '../../pwa/store';
import { Button } from '../ui/controls';

/** A slim bar at the top of the page: offline, or a new version is ready. */
export default function StatusBanner() {
  const applyUpdate = usePwaStore((s) => s.applyUpdate);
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

  if (online && !applyUpdate) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-3 px-5 py-2 bg-raised text-[15px] text-ink">
      {!online ? (
        <>
          <WifiOff aria-hidden className="w-4.5 h-4.5 shrink-0 text-ink-2" />
          You're offline. Changes can't be saved until you reconnect.
        </>
      ) : (
        <>
          A new version is ready.
          <Button variant="ghost" className="text-accent!" onClick={() => applyUpdate?.()}>Update</Button>
        </>
      )}
    </div>
  );
}
