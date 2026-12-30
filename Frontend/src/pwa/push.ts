/**
 * Web Push: lets the server notify this device while the phone has the app
 * suspended. Everything here is optional. Without push settings on the server
 * the app falls back to notifications shown by the page itself.
 */
import { create } from 'zustand';
import { api } from '../api/client';

interface PushState {
  /** The server can send notifications, and this browser can receive them */
  available: boolean;
  /** This device's address, once it is registered with the server */
  endpoint: string | null;
}
export const usePushStore = create<PushState>(() => ({ available: false, endpoint: null }));

const supported = () => typeof window !== 'undefined' && 'PushManager' in window && 'serviceWorker' in navigator && 'Notification' in window;

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

const sameKey = (a: ArrayBuffer | null, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((v, i) => v === b[i]);

/** Call after login and whenever notification permission changes. */
export async function syncPush(): Promise<boolean> {
  if (!supported()) return false;
  try {
    const { publicKey } = await api.pushConfig();
    usePushStore.setState({ available: !!publicKey });
    if (!publicKey || Notification.permission !== 'granted') return false;
    const registration = await navigator.serviceWorker.ready;
    const key = keyBytes(publicKey);
    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
      await subscription.unsubscribe(); // made with an older server key
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const { endpoint, keys } = subscription.toJSON();
    if (!endpoint || !keys?.p256dh || !keys.auth) return false;
    await api.savePushSubscription({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
    usePushStore.setState({ endpoint });
    return true;
  } catch (e) {
    console.warn('[push] not available:', (e as Error).message);
    return false;
  }
}

/** Before logging out, so the next person on this phone does not get your reminders. */
export async function dropPush() {
  const { endpoint } = usePushStore.getState();
  usePushStore.setState({ endpoint: null });
  if (endpoint) await api.deletePushSubscription(endpoint).catch(() => undefined);
}
