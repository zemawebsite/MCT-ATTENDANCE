import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const base = env?.VITE_BASE_PATH || '/MCT-ATTENDANCE/';

export default defineConfig({
  base,
  build: {
    rollupOptions: {
      input: {
        rootRedirect: 'index.html',
        mctAs: 'mct-as/index.html',
        mctCr: 'mct-cr/index.html',
        mctAd: 'mct-ad/index.html',
      },
      output: {
        manualChunks: {
          pdfEngine: ['jspdf', 'jspdf-autotable'],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // Each portal registers sw.js under its own isolated scope (/mct-as/, /mct-cr/, /mct-ad/)
      manifest: false, // Each portal ships its own isolated manifest.webmanifest
      includeAssets: [
        'icon-student-192.png',
        'icon-student-512.png',
        'icon-mct-cr-192.png',
        'icon-mct-cr-512.png',
        'icon-mct-ad-192.png',
        'icon-mct-ad-512.png',
      ],
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        inlineWorkboxRuntime: true,
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,webmanifest}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'mct-api-cache',
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 },
            },
          },
        ],
      },
    }),
  ],
});
