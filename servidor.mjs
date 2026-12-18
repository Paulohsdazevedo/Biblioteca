// Servidor só para desenvolvimento local: serve public/ e roda as funções de api/ como a Vercel faria.
//   node --env-file=.env.local servidor.mjs        (porta 5190)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.dirname(fileURLToPath(import.meta.url));
const PORTA = process.env.PORT || 5190;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      const arq = path.join(raiz, 'api', url.pathname.slice(5).replace(/[^a-z0-9-]/gi, '') + '.js');
      const mod = await import(pathToFileURL(arq).href);
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const bruto = Buffer.concat(chunks).toString('utf8');
      req.body = bruto && /json/.test(req.headers['content-type'] || '') ? JSON.parse(bruto) : bruto;
      req.query = Object.fromEntries(url.searchParams);
      res.status = n => { res.statusCode = n; return res; };
      res.json = o => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; };
      res.send = s => { res.end(s); return res; };
      return await mod.default(req, res);
    }
    let arq = path.join(raiz, 'public', url.pathname === '/' ? 'index.html' : url.pathname);
    if (!arq.startsWith(path.join(raiz, 'public'))) { res.statusCode = 403; return res.end(); }
    const dados = await fs.readFile(arq);
    res.setHeader('Content-Type', TIPOS[path.extname(arq)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.end(dados);
  } catch (e) {
    res.statusCode = e.code === 'ENOENT' ? 404 : 500;
    res.end(e.code === 'ENOENT' ? 'não encontrado' : String(e.stack || e));
  }
}).listen(PORTA, () => console.log(`Biblioteca em http://localhost:${PORTA}`));
