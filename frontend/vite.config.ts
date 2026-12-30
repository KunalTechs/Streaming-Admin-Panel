import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

function adminHtmlEntryPlugin(isAdmin: boolean): Plugin {
  return {
    name: 'velorix-admin-entry-fallback',
    configureServer(server) {
      if (!isAdmin) return;
      // Rewrite all non-asset, non-API navigation requests to /admin.html on the Admin Studio server
      server.middlewares.use((req, _res, next) => {
        const url = req.url || '/';
        const isApiOrAsset =
          url.startsWith('/api') ||
          url.startsWith('/health') ||
          url.startsWith('/@') ||
          url.startsWith('/src/') ||
          url.startsWith('/node_modules/') ||
          /\.[a-zA-Z0-9]+(\?.*)?$/.test(url.split('?')[0]);

        if (!isApiOrAsset) {
          req.url = '/admin.html';
        }
        next();
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const isAdmin = mode === 'admin';
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = env.VITE_API_PROXY_TARGET || process.env.VITE_API_PROXY_TARGET || 'http://localhost:4000';

  return {
    plugins: [react(), adminHtmlEntryPlugin(isAdmin)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: isAdmin ? 3002 : 3001,
      strictPort: true,
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
        '/health': {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: isAdmin ? 'dist-admin' : 'dist',
      rollupOptions: {
        input: path.resolve(__dirname, isAdmin ? 'admin.html' : 'index.html'),
      },
    },
  };
});
