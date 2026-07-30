import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { molstarApiPlugin } from './src/backend/vite-plugin';
import { fileURLToPath } from 'node:url';

const molstarLib = fileURLToPath(new URL('./node_modules/molstar/lib', import.meta.url));

export default defineConfig({
  plugins: [react(), molstarApiPlugin()],
  server: {
    port: 5173,
    proxy: {
      '/api/chat': 'http://localhost:4067',
    },
  },
  resolve: {
    alias: {
      'molstar/lib': molstarLib,
    },
  },
  optimizeDeps: {
    include: [
      'mutative',
      'immutable',
      'rxjs',
      'rxjs/operators',
      'io-ts',
      'tslib',
    ],
  },
  build: {
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
});
