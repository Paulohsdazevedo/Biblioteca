import { autorizado } from '../lib/auth.mjs';
import { ler } from '../lib/armazem.mjs';
import { idValido } from '../lib/livro.mjs';

// Entrega uma foto guardada: /api/foto?id=<livro>&t=capa|contra|mini|web
export default async function handler(req, res) {
  if (!autorizado(req)) return res.status(401).end();
  const { id, t } = req.query || {};
  if (!idValido(id) || !['capa', 'contra', 'mini', 'web'].includes(t)) return res.status(400).end();
  try {
    const b = await ler(`fotos/${id}-${t}.jpg`);
    if (!b) return res.status(404).end();
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.status(200).end(b.dados);
  } catch (e) {
    res.status(500).end();
  }
}
