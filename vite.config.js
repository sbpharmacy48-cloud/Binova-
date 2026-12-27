import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      filename: 'app-sw.js',
      includeAssets: [
        'favicon.svg',
        'veltrix-mark.svg',
        'manifest.webmanifest',
        'apple-touch-icon.png',
        'icons/veltrix-192.png',
        'icons/veltrix-512.png',
        'icons/veltrix-512-maskable.png',
        'push-sw.js',
      ],
      manifest: false,
      workbox: {
        navigateFallback: '/index.html',
        importScripts: ['/push-sw.js'],
      },
    }),
  ],
  resolve: {
    alias: { '@': '/src' },
  },
})
