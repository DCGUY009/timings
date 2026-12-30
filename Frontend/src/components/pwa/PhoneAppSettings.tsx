import { useState } from 'react';
import { Smartphone } from 'lucide-react';
import { usePwaStore } from '../../pwa/store';
import { lockScreenControlsEnabled, setLockScreenControls } from '../../pwa/keepAlive';
import { notificationPermission, requestNotifications } from '../../pwa/notifications';
import InstallSteps from './InstallSteps';

const NOTIFICATION_TEXT = {
  granted: 'On. You will see the current step when you leave a running routine.',
  denied: 'Blocked. Allow notifications for this site in your browser or phone settings.',
  default: 'See the current step when you leave a running routine.',
  unsupported: 'Not available here. On iPhone, install the app first (iOS 16.4 or later).',
};

export default function PhoneAppSettings() {
  const installed = usePwaStore((s) => s.installed);
  const [permission, setPermission] = useState(notificationPermission);
  const [lockControls, setLockControls] = useState(lockScreenControlsEnabled);

  return (
    <section className="bg-surface-container-low border border-outline-variant/30 rounded-2xl p-6 md:p-8 space-y-5">
      <div className="flex items-center gap-3 border-b border-outline-variant/15 pb-4">
        <Smartphone className="w-5 h-5 text-primary-container" />
        <div>
          <h2 className="text-base font-bold font-sans text-on-surface">Phone App</h2>
          <p className="text-xs text-on-surface-variant font-sans mt-0.5">
            {installed ? 'Timings is installed on this device.' : 'Install Timings from your browser.'}
          </p>
        </div>
      </div>

      {!installed && <InstallSteps />}

      <div className="flex items-center justify-between gap-4">
        <div>
          <span className="block text-sm font-semibold text-on-surface">Notifications</span>
          <span className="block text-xs text-on-surface-variant mt-0.5">{NOTIFICATION_TEXT[permission]}</span>
        </div>
        {permission === 'default' && (
          <button
            onClick={async () => setPermission(await requestNotifications())}
            className="shrink-0 text-primary-container bg-primary-container/10 border border-primary-container/20 rounded-lg px-4 py-2 text-xs font-mono font-bold cursor-pointer"
          >
            Allow
          </button>
        )}
      </div>

      <label className="flex items-center justify-between gap-4 pt-4 border-t border-outline-variant/10 cursor-pointer">
        <span>
          <span className="block text-sm font-semibold text-on-surface">Lock screen controls</span>
          <span className="block text-xs text-on-surface-variant mt-0.5">
            Play, pause and skip without opening the app. Pauses music from other apps.
          </span>
        </span>
        <input
          type="checkbox"
          checked={lockControls}
          onChange={(e) => {
            setLockControls(e.target.checked);
            setLockScreenControls(e.target.checked);
          }}
          className="w-5 h-5 shrink-0 accent-primary-container"
        />
      </label>
    </section>
  );
}
