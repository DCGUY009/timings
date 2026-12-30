import { useState } from 'react';
import { Bell } from 'lucide-react';
import { notificationPermission, requestNotifications } from '../../pwa/notifications';

/** Shown until the person has answered the permission prompt. */
export default function NotificationPrompt() {
  const [permission, setPermission] = useState(notificationPermission);
  if (permission !== 'default') return null;
  return (
    <button
      type="button"
      onClick={async () => setPermission(await requestNotifications())}
      className="w-full max-w-md flex items-center gap-3 text-left p-4 rounded-2xl border border-primary-container/30 bg-primary-container/10 cursor-pointer"
    >
      <Bell className="w-5 h-5 shrink-0 text-primary-container" />
      <span>
        <span className="block text-xs font-bold text-on-surface">Turn on step notifications</span>
        <span className="block text-[11px] text-on-surface-variant mt-0.5">See the current step when you leave the app.</span>
      </span>
    </button>
  );
}
