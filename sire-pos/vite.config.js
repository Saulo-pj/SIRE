import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
// Al conectar Flask: proxy de /api -> http://localhost:5000
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { react: fileURLToPath(new URL('./node_modules/react', import.meta.url)) } },
  server: { proxy: { '/api': 'http://localhost:5000' } },
});
