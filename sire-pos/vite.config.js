import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
// Al conectar Flask: proxy de /api -> http://localhost:5000
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: { alias: { react: fileURLToPath(new URL('./node_modules/react', import.meta.url)) } },
  server: { proxy: { '/api': 'http://127.0.0.1:3001' } },
  preview: { allowedHosts: ['practical-curiosity-production-f0fd.up.railway.app'] },
});
