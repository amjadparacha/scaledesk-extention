import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// The build is served by the Nest.js app, so it goes straight into backend/public.
export default defineConfig({
  plugins: [vue()],
  build: { outDir: '../backend/public', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:4001' } },
});
