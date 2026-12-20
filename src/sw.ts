/// <reference lib="es2022" />
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

interface SwWindowClient {
  url: string;
  focus(): Promise<SwWindowClient>;
  postMessage(message: unknown): void;
}

interface SwNotificationLike {
  close(): void;
  data?: {
    url?: string;
    reminderId?: string;
    noteId?: string | null;
  };
}

interface SwNotificationClickEvent extends Event {
  notification: SwNotificationLike;
  waitUntil(promise: Promise<unknown>): void;
}

interface SwPushEvent extends Event {
  data?: {
    json(): unknown;
    text(): string;
  } | null;
  waitUntil(promise: Promise<unknown>): void;
}

interface SwRegistrationLike {
  scope: string;
  showNotification(title: string, options?: NotificationOptions): Promise<void>;
}

interface MenbaSwScope {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
  registration: SwRegistrationLike;
  location: Location;
  clients: {
    matchAll(options?: { type?: 'window' | 'all'; includeUncontrolled?: boolean }): Promise<SwWindowClient[]>;
    openWindow(url: string): Promise<SwWindowClient | null>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'notificationclick', listener: (event: SwNotificationClickEvent) => void): void;
  addEventListener(type: 'push', listener: (event: SwPushEvent) => void): void;
  addEventListener(type: string, listener: EventListener): void;
}

const sw = self as unknown as MenbaSwScope;

sw.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute((self as unknown as MenbaSwScope).__WB_MANIFEST);

// Runtime caching for Google Fonts (matches previous generateSW config)
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

function buildNotificationTargetUrl(data?: SwNotificationLike['data']): string {
  const baseUrl = new URL(sw.registration.scope || '/', sw.location.origin);
  if (data?.url) {
    try {
      const resolved = new URL(data.url, sw.location.origin);
      if (resolved.origin === sw.location.origin) {
        return resolved.href;
      }
    } catch {
      // Fallback to scope URL below
    }
  }
  if (data?.reminderId) {
    baseUrl.searchParams.set('reminder', data.reminderId);
  }
  if (data?.noteId) {
    baseUrl.searchParams.set('note', data.noteId);
  }
  return baseUrl.href;
}

sw.addEventListener('notificationclick', (event: SwNotificationClickEvent) => {
  event.notification.close();
  const data = event.notification.data ?? {};
  const targetUrl = buildNotificationTargetUrl(data);
  const scopeOrigin = new URL(sw.registration.scope || '/', sw.location.origin).origin;

  event.waitUntil(
    (async () => {
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      for (const client of windowClients) {
        if (client.url.startsWith(scopeOrigin)) {
          await client.focus();
          client.postMessage({
            type: 'MENBA_NOTIFICATION_CLICK',
            reminderId: data.reminderId ?? null,
            noteId: data.noteId ?? null,
          });
          return;
        }
      }

      if (sw.clients.openWindow) {
        await sw.clients.openWindow(targetUrl);
      }
    })(),
  );
});

/**
 * Future-ready Web Push listener.
 * NOTE: Static PWA deployments (such as GitHub Pages) do not include a push backend
 * or VAPID signing server, so closed-app push notifications will not arrive unless
 * connected to an external Web Push service in the future.
 */
sw.addEventListener('push', (event: SwPushEvent) => {
  if (!event.data) return;
  let payload: { title?: string; body?: string; reminderId?: string; noteId?: string | null; url?: string } = {};
  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      payload = parsed as typeof payload;
    }
  } catch {
    payload = { title: 'Menba Hatırlatması', body: event.data.text() };
  }

  const base = sw.registration.scope || '/';
  const title = payload.title?.trim() || 'Menba Hatırlatması';
  const body = payload.body?.trim() || 'Planladığınız hatırlatmanın zamanı geldi.';

  event.waitUntil(
    sw.registration.showNotification(title, {
      body,
      icon: `${base}menba-icon-192-v2.png`,
      badge: `${base}menba-favicon-48.png`,
      tag: payload.reminderId ? `menba-reminder-${payload.reminderId}` : 'menba-push',
      data: {
        reminderId: payload.reminderId ?? null,
        noteId: payload.noteId ?? null,
        url: payload.url,
      },
    }),
  );
});
