import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const cleanedBase = (process.env.VITE_BASE_PATH || '').trim().replace(/^\/+|\/+$/g, '');
  const base = cleanedBase ? `/${cleanedBase}/` : '/';

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: [
          'menba-favicon.ico',
          'menba-favicon-32.png',
          'menba-favicon-48.png',
          'menba-icon-v2.svg',
          'menba-apple-touch-icon-v2.png',
          'menba-icon-192-v2.png',
          'menba-icon-512-v2.png',
          'menba-icon-maskable-512-v2.png',
        ],
        manifest: {
          id: base,
          name: 'Menba — Kişisel Bilgi Alanı',
          short_name: 'Menba',
          description: 'Kişisel bilgi yönetimi ve dijital kütüphane çalışma alanı.',
          theme_color: '#1D4E42',
          background_color: '#F7F6F2',
          display: 'standalone',
          start_url: base,
          scope: base,
          lang: 'tr',
          icons: [
            {
              src: `${base}menba-icon-192-v2.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}menba-icon-512-v2.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}menba-icon-maskable-512-v2.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
