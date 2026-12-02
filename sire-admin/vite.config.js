import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
export default defineConfig({
	base: '/admin/',
 plugins: [react()],
	resolve: { alias: { react: fileURLToPath(new URL('./node_modules/react', import.meta.url)) } },
	server: { proxy: { '/api': 'http://127.0.0.1:3001' } },
});
