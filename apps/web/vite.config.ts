import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './vitest.setup.ts',
    // UI mode can be launched with `pnpm test --ui`
  },

  resolve: {
    alias: {
      '@epc-billflow/shared': path.resolve(__dirname, '../../packages/shared/src'),
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico'],
      manifest: {
        name: 'EPC BillFlow',
        short_name: 'BillFlow',
        description: 'Government EPC Billing, Verification & Approval Management System',
        theme_color: '#0f172a',
        background_color: '#ffffff',
        display: 'standalone',
        icons: []
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html}']
      }
    })
  ],
  server: {
    port: 5173,
    host: true
  }
});
