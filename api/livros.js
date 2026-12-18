import { autorizado, origemOk } from '../lib/auth.mjs';
import { lerCatalogo, mudarCatalogo, apagar } from '../lib/armazem.mjs';
import { limpar, idValido, novoId } from '../lib/livro.mjs';

const prateleiraOk = n => Number.isInteger(n) && n >= 1 && n <= 200;

// GET  -> { livros, estantes }
// POST -> { acao: 'salvar' | 'apagar' | 'mover' | 'estante' | 'apagarEstante' | 'importar', ... }
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!autorizado(req)) return res.status(401).send('Código de acesso inválido.');
  try {
    if (req.method === 'GET') return res.status(200).json(await lerCatalogo());
    if (req.method !== 'POST') return res.status(405).end();
    if (!origemOk(req)) return res.status(403).end();
    const b = req.body || {};

    if (b.acao === 'salvar') {
      if (!idValido(b.id)) return res.status(400).send('id inválido');
      await mudarCatalogo(cat => {
        const l = cat.livros.find(x => x.id === b.id);
        if (!l) throw new Error('Livro não encontrado.');
        Object.assign(l, limpar(b.campos));
        if ('estante' in b) {
          l.estante = cat.estantes.some(e => e.id === b.estante) ? b.estante : null;
          l.prateleira = l.estante && prateleiraOk(b.prateleira) ? b.prateleira : null;
        }
        if (b.confirmar) { l.status = 'ok'; l.incerto = []; l.revisado = new Date().toISOString(); }
      });
    } else if (b.acao === 'apagar') {
      const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).filter(idValido);
      await mudarCatalogo(cat => { cat.livros = cat.livros.filter(l => !ids.includes(l.id)); });
      await apagar(ids.flatMap(id => ['capa', 'contra', 'mini', 'web'].map(t => `fotos/${id}-${t}.jpg`)));
    } else if (b.acao === 'usarFoto') {
      // a capa achada na internet não é a deste livro: volta a usar a foto tirada
      await mudarCatalogo(cat => { const l = cat.livros.find(x => x.id === b.id); if (l) { l.capa_web = false; l.capa_recusada = true; } });
    } else if (b.acao === 'mover') {
      const ids = (Array.isArray(b.ids) ? b.ids : []).filter(idValido);
      await mudarCatalogo(cat => {
        const est = cat.estantes.find(e => e.id === b.estante);
        for (const l of cat.livros) if (ids.includes(l.id)) {
          l.estante = est ? est.id : null;
          l.prateleira = est && prateleiraOk(b.prateleira) ? b.prateleira : null;
        }
      });
    } else if (b.acao === 'estante') {
      const nome = String(b.nome || '').trim().slice(0, 60);
      const prateleiras = Number(b.prateleiras);
      if (!nome || !prateleiraOk(prateleiras)) return res.status(400).send('Dê um nome e o total de prateleiras (1 a 200).');
      await mudarCatalogo(cat => {
        let e = b.id && cat.estantes.find(x => x.id === b.id);
        if (!e) { e = { id: novoId(), ordem: cat.estantes.length }; cat.estantes.push(e); }
        e.nome = nome; e.prateleiras = prateleiras; e.colunas = Math.min(20, Math.max(1, parseInt(b.colunas, 10) || 1)); e.comodo = String(b.comodo || '').trim().slice(0, 60);
        // prateleiras que deixaram de existir: livros ficam na estante, sem prateleira
        for (const l of cat.livros) if (l.estante === e.id && l.prateleira > prateleiras) l.prateleira = null;
      });
    } else if (b.acao === 'apagarEstante') {
      await mudarCatalogo(cat => {
        cat.estantes = cat.estantes.filter(e => e.id !== b.id);
        for (const l of cat.livros) if (l.estante === b.id) { l.estante = null; l.prateleira = null; }
      });
    } else {
      return res.status(400).send('Ação desconhecida.');
    }
    res.status(200).json(await lerCatalogo());
  } catch (e) {
    res.status(400).send(String(e.message || e));
  }
}
