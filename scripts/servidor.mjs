// Servidor HTTP estático local sin dependencias externas para desarrollo y Playwright.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');

const TIPOS_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

export async function iniciarServidor(puerto = 4173) {
  const server = http.createServer(async (req, res) => {
    try {
      const rutaUrl = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = rutaUrl === '/' ? 'index.html' : rutaUrl.replace(/^\/+/, '');
      const archivo = path.resolve(RAIZ, rel);
      if (!archivo.startsWith(RAIZ)) {
        res.writeHead(403);
        res.end('Prohibido');
        return;
      }
      const stat = await fs.stat(archivo).catch(() => null);
      if (!stat || !stat.isFile()) {
        res.writeHead(404);
        res.end('No encontrado');
        return;
      }
      const ext = path.extname(archivo).toLowerCase();
      const datos = await fs.readFile(archivo);
      res.writeHead(200, {
        'Content-Type': TIPOS_MIME[ext] || 'application/octet-stream',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(datos);
    } catch (err) {
      res.writeHead(500);
      res.end(String(err));
    }
  });

  await new Promise(resolve => server.listen(puerto, '127.0.0.1', resolve));
  const addr = server.address();
  const url = `http://127.0.0.1:${addr.port}/`;
  return { server, url, port: addr.port };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const puerto = Number(process.env.PORT) || 4173;
  const { url } = await iniciarServidor(puerto);
  console.log(`Servidor de Nuevas Plataformas en ${url}`);
}
