import { useState } from 'react';
import { lockScreenControlsEnabled, setLockScreenControls } from '../../pwa/keepAlive';
import { notificationPermission, requestNotifications } from '../../pwa/notifications';
import { usePwaStore } from '../../pwa/store';
import { Button, Group, Section, SwitchRow } from '../ui/controls';
import InstallSteps from './InstallSteps';

const NOTIFICATION_TEXT = {
  granted: 'On. You see the current step when you leave a running routine.',
  denied: 'Blocked. You can allow them in your browser or phone settings.',
  default: 'See the current step when you leave a running routine.',
  unsupported: 'On iPhone, add Timings to your home screen first (iOS 16.4 or later).',
};

export default function PhoneAppSettings() {
  const installed = usePwaStore((s) => s.installed);
  const [permission, setPermission] = useState(notificationPermission);
  const [lockControls, setLockControls] = useState(lockScreenControlsEnabled);

  return (
    <Section title="On your phone">
      <Group>
        {!installed && (
          <div className="p-5">
            <p className="mb-3">Install Timings</p>
            <InstallSteps />
          </div>
        )}
        <div className="flex items-center justify-between gap-4 p-5">
          <div>
            <p>Notifications</p>
            <p className="text-sm text-ink-3 mt-0.5">{NOTIFICATION_TEXT[permission]}</p>
          </div>
          {permission === 'default' && <Button onClick={async () => setPermission(await requestNotifications())}>Allow</Button>}
        </div>
        <div className="px-5 py-1.5">
          <SwitchRow
            label="Lock screen controls"
            hint="Pause and skip without opening the app. This pauses music from other apps."
            checked={lockControls}
            onChange={(on) => { setLockControls(on); setLockScreenControls(on); }}
          />
        </div>
      </Group>
    </Section>
  );
}
