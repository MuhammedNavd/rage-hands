import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The game server owns rooms, the authoritative simulation and the results
// table. In development Vite proxies to it so the browser only ever talks to
// one origin (same-origin cookies, no CORS surprises, same URL shape in prod).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5099',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: { target: 'es2022', sourcemap: false },
});
