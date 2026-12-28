import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const TOOL_ROOT = path.dirname(fileURLToPath(import.meta.url));
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wasm': 'application/wasm' };
export async function startServer({ scene, port = 0, runtime = path.join(TOOL_ROOT, 'runtime') }) {
  const roots = { runtime: await fs.realpath(runtime), scene: await fs.realpath(scene) };
  if (!(await fs.stat(roots.scene)).isDirectory()) throw Error('--scene must name a directory');
  const server = http.createServer(async (req, res) => {
    try {
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
      const url = new URL(req.url, 'http://local');
      if (url.pathname === '/') { res.writeHead(302, { Location: '/runtime/index.html' }); res.end(); return; }
      const [mount, ...parts] = decodeURIComponent(url.pathname).replace(/^\/+/, '').split('/');
      const root = roots[mount]; if (!root) throw Error('Unknown mount');
      const resolved = await fs.realpath(path.resolve(root, ...parts));
      if (!resolved.startsWith(root + path.sep) || !(await fs.stat(resolved)).isFile()) throw Error('Outside public files');
      const data = await fs.readFile(resolved);
      res.writeHead(200, { 'Content-Type': mime[path.extname(resolved)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:" });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('File not found inside runtime/scene roots'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { server, origin, roots, close: () => new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve())) };
}
