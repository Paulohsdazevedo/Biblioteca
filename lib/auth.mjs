// Acesso por código único da casa (BIBLIOTECA_CODIGO). Vem no cookie "codigo" ou no cabeçalho x-codigo.
import crypto from 'node:crypto';

function cookie(req, nome) {
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(nome + '='));
  return m ? decodeURIComponent(m.slice(nome.length + 1)) : '';
}

export function autorizado(req) {
  const esperado = process.env.BIBLIOTECA_CODIGO || '';
  // Sem código configurado: só vale em desenvolvimento local, nunca na Vercel.
  if (!esperado) return !process.env.VERCEL;
  const recebido = String(req.headers['x-codigo'] || cookie(req, 'codigo') || '');
  const a = crypto.createHash('sha256').update(recebido).digest();
  const b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

// Escritas só com o cabeçalho x-biblioteca (um site de fora não consegue enviá-lo).
export function origemOk(req) {
  return req.method === 'GET' || req.headers['x-biblioteca'] === '1';
}
