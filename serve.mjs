import { createServer as httpServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
export const csp = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'";
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json',
  '.md': 'text/plain', '.vibe': 'text/plain' };

export function createServer() {
  return httpServer(async (request, response) => {
    response.setHeader('Content-Security-Policy', csp);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405).end(); return;
      }
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (pathname === '/favicon.ico') { response.writeHead(204).end(); return; }
      const name = pathname === '/' ? 'index.html' : pathname.slice(1);
      const path = resolve(root, name);
      const publicFile = ['index.html', 'style.css', 'app.mjs', 'player.mjs', 'snippet.vibe'].includes(name);
      const publicAsset = name.startsWith('assets/') && path.startsWith(resolve(root, 'assets') + sep);
      if (!path.startsWith(root + sep) || (!publicFile && !publicAsset)) {
        response.writeHead(404).end('Not found'); return;
      }
      const bytes = await readFile(path);
      response.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
      response.writeHead(200).end(request.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 400).end('Unable to serve asset');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 8080);
  createServer().listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}`));
}
