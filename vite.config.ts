import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// These headers let the browser use several processor cores for AI tracking.
// public/sw.js adds the same headers on hosts that cannot send them.
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  base: './',
  plugins: [preact()],
  worker: { format: 'es' },
  server: { headers },
  preview: { headers },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
});
