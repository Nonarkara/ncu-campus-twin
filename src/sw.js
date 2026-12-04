/* eslint-disable no-restricted-globals */
// Service Worker for NCU Campus Twin
// Precaches static assets, runtime caches data JSON with stale-while-revalidate

import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { StaleWhileRevalidate, CacheFirst, NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare const self: ServiceWorkerGlobalScope;

// Precache manifest injected by workbox
precacheAndRoute(self.__WB_MANIFEST || []);
cleanupOutdatedCaches();

// Skip waiting and claim clients immediately
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

// Navigation fallback for SPA
registerRoute(new NavigationRoute(
  new NetworkFirst({
    cacheName: 'pages',
    plugins: [
      new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 7 * 24 * 60 * 60 })
    ]
  })
), { allowlist: [/^\//] });

// Runtime caching for cooked data JSON files - Stale While Revalidate
// These are large but update infrequently; serve from cache while fetching fresh
registerRoute(
  ({ url }) => url.pathname.startsWith('/data/') && url.pathname.endsWith('.json'),
  new StaleWhileRevalidate({
    cacheName: 'ncu-data-json',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 24 * 60 * 60, // 1 day
        purgeOnQuotaError: true,
      })
    ]
  })
);

// Cache map tiles (MapLibre) - Cache First (immutable tiles)
registerRoute(
  ({ url }) => url.hostname.includes('tile') || url.pathname.includes('.pbf') || url.pathname.includes('.mvt'),
  new CacheFirst({
    cacheName: 'map-tiles',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 5000,
        maxAgeSeconds: 30 * 24 * 60 * 60, // 30 days
        purgeOnQuotaError: true,
      })
    ]
  })
);

// Cache Google Fonts / fonts - Cache First
registerRoute(
  ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 30,
        maxAgeSeconds: 365 * 24 * 60 * 60, // 1 year
      })
    ]
  })
);

// Cache API responses (live data) - Network First with short timeout
// Live data should be fresh but work offline if needed
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'api-cache',
    networkTimeoutSeconds: 5,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 5 * 60, // 5 minutes
        purgeOnQuotaError: true,
      })
    ]
  })
);

// Background sync for offline analytics (optional)
// self.addEventListener('sync', (event) => { ... });

console.log('[SW] NCU Campus Twin service worker loaded');