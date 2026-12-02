import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {createHash} from 'node:crypto';
import {copyFileSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';

function downloadHeaders(server) {
  server.middlewares.use((req, res, next) => {
    const name = req.url?.split('?')[0].match(/^\/downloads\/([a-zA-Z0-9._-]+\.(apk|exe))$/i);
    if (name) {
      res.setHeader('Content-Type', name[2].toLowerCase() === 'apk' ? 'application/vnd.android.package-archive' : 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${name[1]}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
    next();
  });
}

export default defineConfig({
  plugins: [react(), {name:'sire-download-headers', configureServer:downloadHeaders, configurePreviewServer:downloadHeaders},
    {name:'sire-cache-revision', writeBundle(options) {
      const directory=options.dir||'dist';
      const worker=resolve(directory,'sw.js');
      const source=readFileSync(resolve('public/sw.js'),'utf8');
      const version=createHash('sha256').update(source).update(readFileSync(resolve(directory,'index.html'))).digest('hex').slice(0,16);
      writeFileSync(worker,source.replace('sire-portal-shell-v1','sire-portal-shell-'+version));
      for(const file of ['manifest.webmanifest','icon-192.png','icon-512.png'])copyFileSync(resolve('public',file),resolve(directory,file));
    }}],
  build: {outDir: 'dist', sourcemap: false, copyPublicDir: false}
});
