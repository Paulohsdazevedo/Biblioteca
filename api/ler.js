import { autorizado, origemOk } from '../lib/auth.mjs';
import { ler as lerArquivo, gravar, mudarCatalogo } from '../lib/armazem.mjs';
import { lerLivro } from '../lib/leitura.mjs';
import { limpar, idValido } from '../lib/livro.mjs';

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

const dataUrl = s => (typeof s === 'string' && s.startsWith('data:image/jpeg;base64,') ? Buffer.from(s.slice(23), 'base64') : null);

// Recebe as fotos de um livro, guarda, cria o rascunho e lê os dados com a IA.
// POST { id, capa, contra?, mini, estante?, prateleira? }  ou  { id, tentarDeNovo: true }
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  res.setHeader('Cache-Control', 'no-store');
  if (!autorizado(req)) return res.status(401).send('Código de acesso inválido.');
  if (!origemOk(req)) return res.status(403).end();
  const b = req.body || {};
  if (!idValido(b.id)) return res.status(400).send('id inválido');
  const id = b.id;
  try {
    let capa, contra;
    if (b.tentarDeNovo) {
      capa = (await lerArquivo(`fotos/${id}-capa.jpg`))?.dados;
      contra = (await lerArquivo(`fotos/${id}-contra.jpg`))?.dados;
      if (!capa) return res.status(404).send('Foto da capa não encontrada.');
    } else {
      capa = dataUrl(b.capa);
      contra = dataUrl(b.contra);
      const mini = dataUrl(b.mini);
      if (!capa || !mini) return res.status(400).send('Faltou a foto da capa.');
      await Promise.all([
        gravar(`fotos/${id}-capa.jpg`, capa, 'image/jpeg'),
        gravar(`fotos/${id}-mini.jpg`, mini, 'image/jpeg'),
        contra ? gravar(`fotos/${id}-contra.jpg`, contra, 'image/jpeg') : null,
      ]);
      // o rascunho existe desde já (aparece como "lendo…" e não se perde se a leitura falhar)
      await mudarCatalogo(cat => {
        if (cat.livros.some(l => l.id === id)) return;
        cat.livros.push({
          id, status: 'lendo', criado: new Date().toISOString(),
          tem_contra: !!contra,
          estante: cat.estantes.some(e => e.id === b.estante) ? b.estante : null,
          prateleira: Number.isInteger(b.prateleira) ? b.prateleira : null,
          incerto: [], titulo: '', autor: '', editora: '',
        });
      });
    }
    try {
      const lido = await lerLivro({ capa, contra });
      await mudarCatalogo(cat => {
        const l = cat.livros.find(x => x.id === id);
        if (!l) return;
        Object.assign(l, limpar(lido.campos), { status: 'revisar', incerto: lido.incerto, observacao: lido.observacao || '', erro: '' });
      });
      res.status(200).json({ ok: true });
    } catch (e) {
      await mudarCatalogo(cat => {
        const l = cat.livros.find(x => x.id === id);
        if (l) Object.assign(l, { status: 'erro', erro: String(e.message || e).slice(0, 300) });
      });
      res.status(200).json({ ok: false, erro: String(e.message || e) });
    }
  } catch (e) {
    res.status(500).send(String(e.message || e));
  }
}
