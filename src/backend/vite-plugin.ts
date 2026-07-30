// Vite plugin: proxy /api/chat to backend, all other /api/* routes
// are handled client-side via a global handler registered by App.tsx

import type { Plugin } from 'vite';

export function molstarApiPlugin(): Plugin {
  return {
    name: 'molstar-api',
    configureServer(server) {
      // Only proxy /api/chat to the backend Express server
      // /api/exec, /api/state, /api/screenshot are handled client-side
      // via a fetch override registered in App.tsx
    },
  };
}
