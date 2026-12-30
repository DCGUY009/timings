/**
 * Local notifications for a running routine. They are shown by the page itself,
 * so they only update while the page is alive; push.ts covers a suspended page.
 */
import { track } from '../analytics';
import { syncPush } from './push';

const TAG = 'timings-routine';

export const notificationsSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;

export const notificationPermission = (): NotificationPermission | 'unsupported' =>
  notificationsSupported() ? Notification.permission : 'unsupported';

/** Call from a tap: browsers reject permission prompts without one. */
export async function requestNotifications() {
  if (!notificationsSupported()) return 'unsupported' as const;
  if (Notification.permission !== 'default') return Notification.permission; // already answered
  const result = await Notification.requestPermission();
  track('notification_permission_answered', { result });
  if (result === 'granted') void syncPush();
  return result;
}

export async function showRoutineNotification(title: string, body: string, { alert = false } = {}) {
  if (notificationPermission() !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(title, {
      body,
      tag: TAG, // one notification that is replaced, not a pile of them
      renotify: alert,
      silent: !alert,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { url: window.location.pathname },
    } as NotificationOptions);
  } catch {
    /* notifications are a bonus; never break the timer */
  }
}

export async function closeRoutineNotification() {
  if (notificationPermission() !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker.ready;
    for (const n of await registration.getNotifications({ tag: TAG })) n.close();
  } catch {
    /* ignore */
  }
}
