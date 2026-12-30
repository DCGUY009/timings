import { useState } from 'react';
import { notificationPermission, requestNotifications } from '../../pwa/notifications';
import { Button } from '../ui/controls';

/** Shown until the person has answered the browser's permission prompt. */
export default function NotificationPrompt() {
  const [permission, setPermission] = useState(notificationPermission);
  if (permission !== 'default') return null;
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div>
        <p>Notifications</p>
        <p className="text-sm text-ink-3 mt-0.5">See the current step when you leave the app</p>
      </div>
      <Button onClick={async () => setPermission(await requestNotifications())}>Allow</Button>
    </div>
  );
}
