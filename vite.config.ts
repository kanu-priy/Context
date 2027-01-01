import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

function vercelWebAnalyticsPlugin(): Plugin {
  return {
    name: 'vercel-web-analytics-web-only',
    transformIndexHtml(html, ctx) {
      // Only inject on hosted Vercel web builds; keep Chrome Extension MV3 ZIP strictly local & CSP-clean
      if (!process.env.VERCEL || process.env.CONTEXT_EXT_BUILD === '1') return html;
      const filename = ctx.filename.replace(/\\/g, '/');
      if (
        !filename.endsWith('/landing.html') &&
        !filename.endsWith('/index.html') &&
        !filename.endsWith('/privacy.html')
      ) {
        return html;
      }
      return {
        html,
        tags: [
          {
            tag: 'script',
            attrs: { defer: true, src: '/_vercel/insights/script.js' },
            injectTo: 'body'
          }
        ]
      };
    }
  };
}

export default defineConfig({
  plugins: [react(), vercelWebAnalyticsPlugin()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        popup: resolve(__dirname, 'popup.html'),
        sidepanel: resolve(__dirname, 'sidepanel.html'),
        landing: resolve(__dirname, 'landing.html'),
        privacy: resolve(__dirname, 'privacy.html'),
        background: resolve(__dirname, 'src/background/index.ts')
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'background') {
            return 'background.js';
          }
          return 'assets/[name]-[hash].js';
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]'
      }
    }
  }
});
