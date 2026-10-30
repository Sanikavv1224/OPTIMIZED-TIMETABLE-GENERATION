import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The backend has no CORS settings, so during development the Vite server forwards every
// request that starts with /api to the backend. The browser then only talks to Vite
// (same origin), and the backend does not need to change.
export default defineConfig(({ mode }) => {
  // Reads frontend/.env (only variables starting with VITE_ are made available).
  const env = loadEnv(mode, process.cwd(), '');
  const backendUrl = env.VITE_BACKEND_URL || 'http://localhost:5000';

  const proxy = {
    '/api': {
      target: backendUrl,
      changeOrigin: true,
      // The genetic algorithm can take ~10 seconds, so allow slow responses.
      timeout: 60000,
      proxyTimeout: 60000,
    },
  };

  return {
    plugins: [react()],
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
  };
});
