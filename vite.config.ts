import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const version = readFileSync(new URL('./VERSION', import.meta.url), 'utf8').trim()

export default defineConfig({
  base: '/crumbs/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/crumbs/', start_url: '/crumbs/', scope: '/crumbs/', lang: 'en',
        name: 'Crumbs', short_name: 'Crumbs', description: 'Your Personal Baking Companion',
        display: 'standalone', theme_color: '#fbf3e2', background_color: '#fbf3e2',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Other projects share the github.io address, so caches carry the app name.
        cacheId: 'crumbs',
        importScripts: ['notify-sw.js'],
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        globIgnores: ['notify-sw.js'],
        // The PDF reader is about 1.3 MB and must work offline too.
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: { include: ['tests/unit/**/*.test.ts', 'tests/storage/**/*.test.ts'] },
})
