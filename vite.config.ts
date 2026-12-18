import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { assetsInlineLimit: 1_000_000 },
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    // Local build/TeX caches can hold locked files while the preview is running.
    watch: { ignored: ['**/.cache/**', '**/release/**'] },
  },
});
