import {
  fetchVapidPublicKey,
  subscribePushServer,
  unsubscribePushServer,
  type PortalKind,
} from './api';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function isDeviceSubscribedToPush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub && Notification.permission === 'granted');
  } catch {
    return false;
  }
}

export async function subscribeDeviceToWebPush(
  portal: PortalKind
): Promise<{ ok: boolean; error?: string }> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      error: 'Lock-screen push notifications require an installed modern browser/PWA.',
    };
  }

  try {
    const permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (permission !== 'granted') {
      return {
        ok: false,
        error: 'Notification permission was blocked. Enable notifications in browser/app settings.',
      };
    }

    const keyRes = await fetchVapidPublicKey();
    if (!keyRes.ok || !keyRes.publicKey) {
      return { ok: false, error: 'Push server key unavailable right now.' };
    }

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey),
      });
    }

    const jsonSub = sub.toJSON();
    const saveRes = await subscribePushServer(portal, {
      endpoint: jsonSub.endpoint || sub.endpoint,
      keys: {
        p256dh: jsonSub.keys?.p256dh || '',
        auth: jsonSub.keys?.auth || '',
      },
      user_agent: navigator.userAgent.slice(0, 180),
    });

    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || 'Could not register push device.' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to enable push notifications.',
    };
  }
}

export async function unsubscribeDeviceFromWebPush(portal: PortalKind): Promise<void> {
  if (!isWebPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await unsubscribePushServer(portal, sub.endpoint);
      await sub.unsubscribe();
    }
  } catch {
    // Ignore
  }
}
