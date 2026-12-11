import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:5174' } },
  build: { chunkSizeWarningLimit: 3000 },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
