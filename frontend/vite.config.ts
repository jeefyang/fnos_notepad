import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

const backend = process.env.FNPAD_DEV_BACKEND || 'http://127.0.0.1:7311';

export default defineConfig({
  base: './',
  plugins: [preact()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
  },
});
