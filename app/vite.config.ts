import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// The page colour from docs/DESIGN.md (`background`), used for the browser bar and splash screen.
const BACKGROUND = '#000000';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // The app decides when to switch to a new version (src/lib/updates.ts).
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/icon.svg', 'icons/icon-32.png', 'icons/icon-180.png'],
      manifest: {
        id: '/',
        name: 'KAzuGuru',
        short_name: 'KAzuGuru',
        description: 'Explanations, exercises and mock exams from your own course files.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: BACKGROUND,
        theme_color: BACKGROUND,
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The whole app, its fonts and icons are stored on the device, so it opens offline.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        // The API is never answered from the offline copy.
        navigateFallbackDenylist: [/^\/api\//],
        // Page images, once seen, stay on the device (they never change). Full offline
        // downloads of a course follow in milestone 5.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /^\/api\/pages\/[0-9a-f-]+\/image$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'page-images',
              expiration: { maxEntries: 2000 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        // The first install takes over the open page at once, so it works offline right away.
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2023',
  },
  // `npm run dev` talks to the server started with `npm start` or Docker.
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false } },
  },
});
