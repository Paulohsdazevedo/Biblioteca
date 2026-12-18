import { autorizado, origemOk } from '../lib/auth.mjs';
import { lerCatalogo, mudarCatalogo, gravar } from '../lib/armazem.mjs';
import { buscarCapa } from '../lib/capa.mjs';
import { idValido } from '../lib/livro.mjs';

// Procura a capa do livro na internet e passa a usá-la no lugar da foto. POST { id }
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  res.setHeader('Cache-Control', 'no-store');
  if (!autorizado(req)) return res.status(401).send('Código de acesso inválido.');
  if (!origemOk(req)) return res.status(403).end();
  const id = req.body?.id;
  if (!idValido(id)) return res.status(400).send('id inválido');
  try {
    const l = (await lerCatalogo()).livros.find(x => x.id === id);
    if (!l) return res.status(404).send('Livro não encontrado.');
    const achada = await buscarCapa(l);
    if (achada) await gravar(`fotos/${id}-web.jpg`, achada.buf, 'image/jpeg');
    const livro = await mudarCatalogo(cat => {
      const x = cat.livros.find(y => y.id === id); if (!x) return null;
      x.capa_busca = new Date().toISOString();
      if (achada) Object.assign(x, { capa_web: true, capa_fonte: achada.fonte, capa_recusada: false, capa_v: Date.now().toString(36) });
      return x;
    });
    res.status(200).json({ achou: !!achada, livro });
  } catch (e) {
    res.status(500).send(String(e.message || e));
  }
}
