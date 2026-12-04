module.exports = {
  globDirectory: 'dist/',
  globPatterns: [
    '**/*.{html,js,css,png,svg,ico,woff2,json}'
  ],
  globIgnores: [
    '*.map'
  ],
  swDest: 'dist/sw.js',
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5MB limit
  manifestTransforms: [
    (manifestEntries) => {
      // Remove large files from precache, they'll be cached at runtime
      const largeFilePatterns = [
        'assets/CampusMap-', // lazy chunk
        'assets/maplibre-gl-worker-',
      ];
      const filtered = manifestEntries.filter(entry => 
        !largeFilePatterns.some(pattern => entry.url.includes(pattern))
      );
      const removed = manifestEntries.length - filtered.length;
      if (removed > 0) {
        console.log(`Excluded ${removed} large chunks from precache (will use runtime caching)`);
      }
      return { manifest: filtered, warnings: [] };
    }
  ],
  runtimeCaching: [
    {
      urlPattern: ({ url }) => url.pathname.startsWith('/data/') && url.pathname.endsWith('.json'),
      handler: 'StaleWhileRevalidate',
      options: {
        cacheName: 'ncu-data-json',
        expiration: { maxEntries: 20, maxAgeSeconds: 24 * 60 * 60, purgeOnQuotaError: true }
      }
    },
    {
      urlPattern: ({ url }) => url.hostname.includes('tile') || url.pathname.includes('.pbf') || url.pathname.includes('.mvt'),
      handler: 'CacheFirst',
      options: {
        cacheName: 'map-tiles',
        expiration: { maxEntries: 5000, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true }
      }
    },
    {
      urlPattern: ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
      handler: 'CacheFirst',
      options: {
        cacheName: 'google-fonts',
        expiration: { maxEntries: 30, maxAgeSeconds: 365 * 24 * 60 * 60 }
      }
    },
    {
      urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
      handler: 'NetworkFirst',
      options: {
        cacheName: 'api-cache',
        networkTimeoutSeconds: 5,
        expiration: { maxEntries: 100, maxAgeSeconds: 5 * 60, purgeOnQuotaError: true }
      }
    }
  ],
  navigationPreload: true,
  skipWaiting: true,
  clientsClaim: true,
};