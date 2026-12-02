import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  server: {
    port: 5173,
    host: '127.0.0.1',
    strictPort: false,
  },
});
