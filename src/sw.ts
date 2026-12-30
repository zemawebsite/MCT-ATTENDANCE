/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

// Take over immediately when a new portal version deploys
self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

cleanupOutdatedCaches();

// Register Network-First navigation handler BEFORE precacheAndRoute so Workbox
// never serves a stale cached index.html when online.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode !== 'navigate') return;
  event.respondWith(
    fetch(new Request(req.url, { cache: 'no-store' }))
      .then((res) => res)
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: true });
        return cached || Response.error();
      })
  );
});

precacheAndRoute(self.__WB_MANIFEST || []);

function resolvePortalDefaults(): { icon: string; badge: string; url: string; title: string } {
  const scope = self.registration.scope || '';
  const base = scope.replace(/mct-(as|cr|ad)\/?$/i, '');
  if (/mct-cr\/?$/i.test(scope)) {
    return {
      icon: `${base}icon-mct-cr-192.png?v=5`,
      badge: `${base}icon-mct-cr-192.png?v=5`,
      url: scope,
      title: 'MCT CR',
    };
  }
  if (/mct-ad\/?$/i.test(scope)) {
    return {
      icon: `${base}icon-mct-ad-192.png?v=5`,
      badge: `${base}icon-mct-ad-192.png?v=5`,
      url: scope,
      title: 'MCT AD',
    };
  }
  return {
    icon: `${base}icon-student-192.png?v=5`,
    badge: `${base}icon-student-192.png?v=5`,
    url: scope || `${base}mct-as/`,
    title: 'MCT AS',
  };
}

// Background lock-screen push notification handler (shows circle-with-tick icon)
self.addEventListener('push', (event) => {
  const defaults = resolvePortalDefaults();
  let data: {
    title?: string;
    body?: string;
    icon?: string;
    badge?: string;
    url?: string;
    tag?: string;
  } = {};

  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { body: event.data.text() };
    }
  }

  const title = data.title || defaults.title;
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: data.body || 'You have a new update in the MCT Attendance portal.',
    icon: data.icon || defaults.icon,
    badge: data.badge || defaults.badge,
    tag: data.tag || 'mct-push-alert',
    renotify: true,
    vibrate: [140, 60, 140],
    data: { url: data.url || defaults.url },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Focus open app tab or launch the matching standalone PWA when tapped
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const defaults = resolvePortalDefaults();
  const targetUrl = String((event.notification.data as { url?: string })?.url || defaults.url);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client && client.url.startsWith(targetUrl.replace(/\/$/, ''))) {
          return client.focus();
        }
      }
      if (clients.length > 0 && 'focus' in clients[0]) {
        return clients[0].focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
