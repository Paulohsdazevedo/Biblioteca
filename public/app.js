// Biblioteca da casa — app de celular (sem build: JS puro, módulos do navegador).
const VERSAO_APP = 'dev';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const CAMPOS = [
  ['titulo', 'Título'], ['subtitulo', 'Subtítulo'], ['autor', 'Autor(es)'], ['editora', 'Editora'],
  ['edicao', 'Edição'], ['ano', 'Ano'], ['isbn', 'ISBN'], ['idioma', 'Idioma'], ['colecao', 'Coleção'], ['assunto', 'Assunto'],
];

const estado = {
  livros: [], estantes: [], carregado: false,
  fila: [],                       // livros fotografados ainda sendo enviados
  puladas: new Set(),             // rascunhos que pulei nesta sessão de revisão
  filtros: { q: '', estante: '', assunto: '', editora: '', ordem: 'titulo' },
  selecionando: false, selecionados: new Set(),
  local: JSON.parse(localStorage.getItem('bib.local') || '{}'),   // estante/prateleira "em que estou arrumando"
  slots: lerSlots(),
};
function lerSlots() { try { return { capa: null, contra: null, ...JSON.parse(sessionStorage.getItem('bib.slots') || '{}') }; } catch { return { capa: null, contra: null }; } }
function guardarSlots() { try { sessionStorage.setItem('bib.slots', JSON.stringify(estado.slots)); } catch { /* sem espaço: segue sem guardar */ } }

// ---------- rede ----------
async function api(url, corpo) {
  const r = await fetch(url, {
    method: corpo ? 'POST' : 'GET',
    headers: corpo ? { 'content-type': 'application/json', 'x-biblioteca': '1' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 401) { telaCodigo(); throw new Error('Código de acesso necessário.'); }
  if (!r.ok) throw new Error((await r.text()) || `Erro ${r.status}`);
  return r.json();
}

async function carregar() {
  const d = await api('/api/livros');
  estado.livros = d.livros; estado.estantes = d.estantes; estado.carregado = true;
}

function aviso(msg) {
  const a = $('#aviso'); a.textContent = msg; a.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => (a.hidden = true), 3200);
}

// ---------- utilidades de dados ----------
const estanteDe = id => estado.estantes.find(e => e.id === id);
const rascunhos = () => estado.livros.filter(l => l.status === 'revisar' || l.status === 'erro');
const lendo = () => estado.livros.filter(l => l.status === 'lendo');
const acervo = () => estado.livros.filter(l => l.status === 'ok');
// Estante com colunas = grade de módulos numerados por fileira (esq→dir, de cima p/ baixo); senão, prateleiras em pilha.
const ehGrade = e => (e?.colunas || 1) > 1;
const palavraPrat = e => (ehGrade(e) ? 'Módulo' : 'Prateleira');
const fileiraDe = (e, n) => Math.ceil(n / e.colunas), colunaDe = (e, n) => ((n - 1) % e.colunas) + 1;
const rotuloPrat = (e, n) => (ehGrade(e) ? `Módulo ${n} (fileira ${fileiraDe(e, n)}, coluna ${colunaDe(e, n)})` : `Prateleira ${n}`);
const textoLocal = l => {
  const e = estanteDe(l.estante);
  return e ? `${e.nome}${l.prateleira ? ` · ${palavraPrat(e).toLowerCase()} ${l.prateleira}` : ''}` : '';
};

function duplicado(l) {
  const outros = estado.livros.filter(x => x.id !== l.id && x.status === 'ok');
  const isbn = (l.isbn || '').trim();
  const chave = norm(l.titulo) + '|' + norm((l.autor || '').split(';')[0]);
  return outros.find(x => (isbn && x.isbn === isbn) || (l.titulo && norm(x.titulo) + '|' + norm((x.autor || '').split(';')[0]) === chave));
}

// ---------- imagem ----------
// Decodifica já reduzida (fotos de 50 MP da câmera derrubavam a aba por falta de memória no Android).
async function reduzir(src, max, q) {
  let bmp;
  try { bmp = await createImageBitmap(src, { resizeWidth: 1400, resizeQuality: 'medium', imageOrientation: 'from-image' }); }
  catch { bmp = await createImageBitmap(src, { imageOrientation: 'from-image' }); }
  const grande = desenharReduzido(bmp, max);
  const out = { grande: grande.toDataURL('image/jpeg', q), mini: desenharReduzido(grande, 260).toDataURL('image/jpeg', 0.7) };
  bmp.close?.(); grande.width = grande.height = 0;
  return out;
}
function desenharReduzido(origem, max) {
  const w = origem.videoWidth || origem.width, h = origem.videoHeight || origem.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(origem, 0, 0, c.width, c.height);
  return c;
}

// ---------- roteador ----------
const rotas = [];
const rota = (re, fn, opc = {}) => rotas.push({ re, fn, ...opc });

function render() {
  const hash = location.hash.replace(/^#/, '') || '/';
  for (const r of rotas) {
    const m = hash.match(r.re);
    if (m) {
      $('#menu').hidden = !!r.semMenu;
      document.body.style.paddingBottom = r.semMenu ? '' : '';
      for (const a of document.querySelectorAll('#menu a')) a.classList.toggle('ativa', a.dataset.aba === r.aba);
      window.scrollTo(0, 0);
      return r.fn(...m.slice(1));
    }
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', render);

const tela = html => { $('#tela').innerHTML = html; };

// ---------- código de acesso ----------
function telaCodigo(msg = '') {
  $('#menu').hidden = true;
  tela(`<div class="pilha" style="margin-top:12vh"><h1>Biblioteca da casa</h1>
    <p class="suave">Digite o código de acesso.</p>
    <input id="cod" type="password" autocomplete="current-password" placeholder="Código" autofocus>
    <button class="btn grande" id="entrar">Entrar</button><p style="color:var(--erro)">${esc(msg)}</p></div>`);
  const entrar = async () => {
    document.cookie = `codigo=${encodeURIComponent($('#cod').value)}; path=/; max-age=31536000; SameSite=Lax; Secure`;
    try { await carregar(); render(); iniciarSondagem(); } catch { /* telaCodigo já foi chamada */ telaCodigo('Código inválido.'); }
  };
  $('#entrar').onclick = entrar;
  $('#cod').onkeydown = e => { if (e.key === 'Enter') entrar(); };
}

// ---------- ACERVO ----------
rota(/^\/$/, telaAcervo, { aba: 'acervo' });

function filtrar() {
  const f = estado.filtros, q = norm(f.q);
  let ls = acervo().filter(l => {
    if (q && !norm([l.titulo, l.subtitulo, l.autor, l.editora, l.assunto, l.isbn, l.colecao, l.notas].join(' ')).includes(q)) return false;
    if (f.estante === '_sem' && l.estante) return false;
    if (f.estante && f.estante !== '_sem' && l.estante !== f.estante) return false;
    if (f.assunto && l.assunto !== f.assunto) return false;
    if (f.editora && l.editora !== f.editora) return false;
    return true;
  });
  const chave = { titulo: l => norm(l.titulo), autor: l => norm(l.autor) + norm(l.titulo), recentes: l => l.criado || '' }[f.ordem];
  ls.sort((a, b) => (chave(a) < chave(b) ? -1 : 1) * (f.ordem === 'recentes' ? -1 : 1));
  return ls;
}

const unicos = campo => [...new Set(acervo().map(l => l[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt'));

function telaAcervo() {
  const f = estado.filtros, nRev = rascunhos().length, nLendo = lendo().length;
  const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;
  tela(`
    <div class="cab"><h1>Biblioteca</h1><span class="suave" id="contagem"></span></div>
    <div id="instalar"></div>
    ${nRev || nLendo ? `<a class="faixa" href="#/revisar"><span><b>${nRev}</b> para revisar${nLendo ? ` · ${nLendo} lendo…` : ''}</span><span>Revisar ›</span></a>` : ''}
    <input id="busca" type="search" placeholder="Buscar título, autor, editora…" value="${esc(f.q)}" autocomplete="off">
    <div class="filtros">
      <select id="fEstante">${opt('', 'Todas as estantes', !f.estante)}${opt('_sem', 'Sem estante', f.estante === '_sem')}${estado.estantes.map(e => opt(e.id, e.nome, f.estante === e.id)).join('')}</select>
      <select id="fAssunto">${opt('', 'Todos os assuntos', !f.assunto)}${unicos('assunto').map(a => opt(a, a, f.assunto === a)).join('')}</select>
      <select id="fEditora">${opt('', 'Todas as editoras', !f.editora)}${unicos('editora').map(a => opt(a, a, f.editora === a)).join('')}</select>
      <select id="fOrdem">${opt('titulo', 'Ordem: título', f.ordem === 'titulo')}${opt('autor', 'Ordem: autor', f.ordem === 'autor')}${opt('recentes', 'Mais recentes', f.ordem === 'recentes')}</select>
    </div>
    <div class="linha" style="margin:6px 0 2px"><button class="txt fixo" id="selecionar">${estado.selecionando ? 'Cancelar seleção' : 'Selecionar vários'}</button><span></span><a class="txt fixo" href="#/ajustes">Ajustes</a></div>
    <ul class="lista" id="lista"></ul>
    <div id="barraSel" hidden></div>`);
  $('#busca').oninput = e => { f.q = e.target.value; pintarLista(); };
  for (const [id, k] of [['fEstante', 'estante'], ['fAssunto', 'assunto'], ['fEditora', 'editora'], ['fOrdem', 'ordem']])
    $('#' + id).onchange = e => { f[k] = e.target.value; pintarLista(); };
  $('#selecionar').onclick = () => { estado.selecionando = !estado.selecionando; estado.selecionados.clear(); telaAcervo(); };
  pintarLista(); pintarInstalar();
}

function pintarLista() {
  const ls = filtrar(), total = acervo().length;
  $('#contagem').textContent = ls.length === total ? `${total} livro${total === 1 ? '' : 's'}` : `${ls.length} de ${total}`;
  if (!total) {
    $('#lista').innerHTML = `<li class="vazio">Nenhum livro ainda.<br>Toque em <b>+ Livro</b> e fotografe a capa e a contracapa.</li>`;
  } else if (!ls.length) {
    $('#lista').innerHTML = `<li class="vazio">Nada encontrado com esses filtros.</li>`;
  } else {
    $('#lista').innerHTML = ls.slice(0, 400).map(l => `
      <li class="item" data-id="${l.id}">
        ${estado.selecionando ? `<input type="checkbox" class="sel" ${estado.selecionados.has(l.id) ? 'checked' : ''}>` : ''}
        <img loading="lazy" src="/api/foto?id=${l.id}&t=mini" alt="">
        <div class="corpo"><div class="t">${esc(l.titulo || '(sem título)')}</div>
          <div class="a">${esc([l.autor, l.editora, l.ano].filter(Boolean).join(' · '))}</div>
          ${textoLocal(l) ? `<span class="pilula ok">${esc(textoLocal(l))}</span>` : `<span class="pilula">sem estante</span>`}</div>
      </li>`).join('') + (ls.length > 400 ? `<li class="vazio">Mostrando 400 de ${ls.length}. Use a busca para refinar.</li>` : '');
  }
  for (const li of document.querySelectorAll('.item')) li.onclick = e => {
    if (estado.selecionando) {
      const id = li.dataset.id;
      estado.selecionados.has(id) ? estado.selecionados.delete(id) : estado.selecionados.add(id);
      li.querySelector('.sel').checked = estado.selecionados.has(id);
      barraSelecao();
    } else location.hash = `#/livro/${li.dataset.id}`;
  };
  barraSelecao();
}

function barraSelecao() {
  const b = $('#barraSel'); if (!b) return;
  b.hidden = !estado.selecionando;
  if (!estado.selecionando) return;
  const n = estado.selecionados.size;
  b.innerHTML = `<button class="btn" id="mover" ${n ? '' : 'disabled'}>Mover ${n || ''} para…</button><button class="btn sec" id="todos">Todos</button>`;
  $('#todos').onclick = () => { filtrar().forEach(l => estado.selecionados.add(l.id)); pintarLista(); };
  $('#mover').onclick = () => folhaMover([...estado.selecionados]);
}

function folhaMover(ids) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:40;display:flex;align-items:flex-end';
  el.innerHTML = `<div style="background:var(--fundo);width:100%;padding:18px 16px calc(18px + env(safe-area-inset-bottom));border-radius:18px 18px 0 0" class="pilha">
    <h2>Mover ${ids.length} livro${ids.length > 1 ? 's' : ''}</h2>
    ${seletorLocal(null, null)}
    <div class="linha"><button class="btn sec" id="cancelar">Cancelar</button><button class="btn" id="ok">Mover</button></div></div>`;
  document.body.append(el);
  ligarSeletorLocal(el);
  $('#cancelar', el).onclick = () => el.remove();
  $('#ok', el).onclick = async () => {
    const { estante, prateleira } = lerSeletorLocal(el);
    try {
      const d = await api('/api/livros', { acao: 'mover', ids, estante, prateleira });
      estado.livros = d.livros; estado.estantes = d.estantes;
      estado.selecionando = false; estado.selecionados.clear(); el.remove(); telaAcervo(); aviso('Livros movidos.');
    } catch (e) { aviso(e.message); }
  };
}

// seletor estante + prateleira (usado no editor, na câmera e ao mover)
function seletorLocal(estanteId, prateleira) {
  const opts = ['<option value="">Sem estante</option>', ...estado.estantes.map(e => `<option value="${e.id}"${e.id === estanteId ? ' selected' : ''}>${esc(e.nome)}</option>`)].join('');
  return `<div class="linha seletor-local"><select class="s-estante">${opts}</select><select class="s-prat fixo" style="max-width:190px">${opcoesPrateleira(estanteId, prateleira)}</select></div>`;
}
function opcoesPrateleira(estanteId, prateleira) {
  const e = estanteDe(estanteId);
  if (!e) return '<option value="">—</option>';
  return `<option value="">${palavraPrat(e)}…</option>` + Array.from({ length: e.prateleiras }, (_, i) => `<option value="${i + 1}"${prateleira === i + 1 ? ' selected' : ''}>${esc(ehGrade(e) ? `Módulo ${i + 1} · F${fileiraDe(e, i + 1)} C${colunaDe(e, i + 1)}` : `Prateleira ${i + 1}`)}</option>`).join('');
}
function ligarSeletorLocal(raiz, aoMudar) {
  const se = $('.s-estante', raiz), sp = $('.s-prat', raiz);
  se.onchange = () => { sp.innerHTML = opcoesPrateleira(se.value, null); aoMudar?.(); };
  sp.onchange = () => aoMudar?.();
}
function lerSeletorLocal(raiz) {
  const est = $('.s-estante', raiz).value, pr = parseInt($('.s-prat', raiz).value, 10);
  return { estante: est || null, prateleira: est && pr ? pr : null };
}

// ---------- ADICIONAR (câmera) ----------
rota(/^\/add$/, telaAdd, { aba: 'add' });

function telaAdd() {
  const s = estado.slots;
  const rotulo = k => (k === 'capa' ? 'Capa' : 'Contracapa');
  tela(`
    <div class="cab"><h1>Novo livro</h1></div>
    <div class="suave" style="margin-bottom:6px">Estou arrumando em:</div>
    <div id="localAtual">${seletorLocal(estado.local.estante, estado.local.prateleira)}</div>
    <div class="slots">
      ${['capa', 'contra'].map(k => `
        <div class="slotcol">
          <button type="button" class="slot" data-camera="${k}">
            ${s[k] ? `<img src="${s[k].grande}" alt=""><span class="rot">${rotulo(k)} ✓</span>`
                   : `<span class="grande">📷</span><span>${rotulo(k)}</span>`}
          </button>
          <label class="btn sec pequeno">🖼 Galeria<input type="file" accept="image/*" data-k="${k}" hidden></label>
        </div>`).join('')}
    </div>
    <button class="btn grande" id="enviar" ${s.capa ? '' : 'disabled'}>Enviar e próximo livro</button>
    ${s.capa || s.contra ? '<button class="txt" id="limpar" style="width:100%;text-align:center">Descartar estas fotos</button>' : ''}
    <p class="suave" style="text-align:center;margin:8px 0 0">${s.capa && !s.contra ? 'Sem contracapa o ISBN, a edição e o ano podem ficar em branco.' : 'Pode fotografar vários livros em seguida: a leitura acontece ao fundo.'}</p>
    <div class="status" id="status"></div>`);
  ligarSeletorLocal($('#localAtual'), () => {
    estado.local = lerSeletorLocal($('#localAtual'));
    localStorage.setItem('bib.local', JSON.stringify(estado.local));
  });
  for (const b of document.querySelectorAll('[data-camera]')) b.onclick = () => abrirCamera(b.dataset.camera);
  for (const inp of document.querySelectorAll('.slotcol input[type=file]')) inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    try { estado.slots[inp.dataset.k] = await reduzir(f, 1500, 0.8); guardarSlots(); }
    catch { aviso('Não consegui abrir essa foto.'); }
    telaAdd();
  };
  $('#limpar')?.addEventListener('click', () => { estado.slots = { capa: null, contra: null }; guardarSlots(); telaAdd(); });
  $('#enviar').onclick = () => {
    const { capa, contra } = estado.slots;
    estado.fila.push({ id: novoId(), capa: capa.grande, mini: capa.mini, contra: contra?.grande || null, ...lerSeletorLocal($('#localAtual')), tentativas: 0, falhou: false });
    estado.slots = { capa: null, contra: null }; guardarSlots();
    processarFila(); telaAdd(); aviso('Enviado. Pode fotografar o próximo.');
  };
  pintarStatus();
}

// Câmera dentro do app: não sai da página (no Android, abrir o app da câmera podia fechar o navegador por falta de memória).
async function abrirCamera(inicio) {
  let fluxo;
  try {
    fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
  } catch { return aviso('Não consegui abrir a câmera. Use o botão Galeria.'); }
  let atual = inicio;
  const el = document.createElement('div'); el.id = 'camera';
  el.innerHTML = `<video playsinline muted autoplay></video>
    <div class="cam-topo"><b id="camRotulo"></b><button type="button" class="btn sec" id="camFechar">Fechar</button></div>
    <div class="cam-base"><button type="button" class="btn sec" id="camPular" hidden>Sem contracapa</button><button type="button" id="camDisparo" aria-label="Fotografar"></button><span></span></div>`;
  document.body.append(el);
  const v = $('video', el); v.srcObject = fluxo; await v.play().catch(() => {});
  const fechar = () => { fluxo.getTracks().forEach(t => t.stop()); el.remove(); telaAdd(); };
  const marcar = () => { $('#camRotulo', el).textContent = atual === 'capa' ? 'Foto da CAPA' : 'Foto da CONTRACAPA'; $('#camPular', el).hidden = !(atual === 'contra' && inicio === 'capa'); };
  marcar();
  $('#camFechar', el).onclick = fechar;
  $('#camPular', el).onclick = fechar;
  $('#camDisparo', el).onclick = async () => {
    if (!v.videoWidth) return;
    const c = desenharReduzido(v, 1500);
    estado.slots[atual] = { grande: c.toDataURL('image/jpeg', 0.8), mini: desenharReduzido(c, 260).toDataURL('image/jpeg', 0.7) };
    c.width = c.height = 0; guardarSlots();
    el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 120);
    if (atual === 'capa' && inicio === 'capa') { atual = 'contra'; marcar(); } else fechar();
  };
}

function pintarStatus() {
  const el = $('#status'); if (!el) return;
  const nFila = estado.fila.filter(i => !i.falhou).length, nFalha = estado.fila.filter(i => i.falhou).length;
  const nLendo = lendo().length, nRev = rascunhos().length;
  el.innerHTML = [
    nFila ? `<span class="chip ativo">Enviando ${nFila}…</span>` : '',
    nFalha ? `<button class="chip erro" id="reenviar">${nFalha} não enviado — tentar de novo</button>` : '',
    nLendo ? `<span class="chip ativo">Lendo ${nLendo}…</span>` : '',
    nRev ? `<a class="chip" href="#/revisar"><b>${nRev}</b> para revisar ›</a>` : '',
  ].join('');
  $('#reenviar')?.addEventListener('click', () => { estado.fila.forEach(i => { i.falhou = false; i.tentativas = 0; }); processarFila(); pintarStatus(); });
}

let enviando = 0;
async function processarFila() {
  while (enviando < 2) {
    const item = estado.fila.find(i => !i.falhou && !i.emEnvio);
    if (!item) return;
    item.emEnvio = true; enviando++;
    (async () => {
      try {
        await api('/api/ler', { id: item.id, capa: item.capa, contra: item.contra, mini: item.mini, estante: item.estante, prateleira: item.prateleira });
        estado.fila = estado.fila.filter(i => i !== item);
      } catch (e) {
        item.emEnvio = false; item.tentativas++;
        if (item.tentativas >= 3) item.falhou = true;
        else await new Promise(r => setTimeout(r, 1500 * item.tentativas));
      } finally {
        enviando--; item.emEnvio = false;
        try { await carregar(); } catch {}
        pintarStatus(); atualizarTelaEspera(); processarFila();
      }
    })();
  }
}
window.addEventListener('beforeunload', e => { if (estado.fila.length) { e.preventDefault(); e.returnValue = ''; } });

// ---------- REVISAR ----------
rota(/^\/revisar$/, telaRevisar, { aba: 'add', semMenu: true });

function proximoRascunho() {
  return rascunhos().filter(l => !estado.puladas.has(l.id)).sort((a, b) => (a.criado < b.criado ? -1 : 1))[0];
}

function telaRevisar() {
  const l = proximoRascunho();
  if (l) return editor(l, 'revisar');
  const nLendo = lendo().length, nPuladas = rascunhos().length;
  tela(`<div class="vazio" id="espera"><h2>${nLendo ? `Lendo ${nLendo} livro${nLendo > 1 ? 's' : ''}…` : nPuladas ? 'Só restaram os que você pulou' : 'Tudo revisado ✓'}</h2>
    <p class="suave">${nLendo ? 'Assim que cada leitura terminar, ele aparece aqui.' : ''}</p>
    <div class="pilha" style="margin-top:20px">
      ${nPuladas ? `<button class="btn" id="voltarPuladas">Ver os ${nPuladas} pulados</button>` : ''}
      <a class="btn" href="#/add">+ Fotografar mais livros</a><a class="btn sec" href="#/">Ver o acervo</a></div></div>`);
  $('#voltarPuladas')?.addEventListener('click', () => { estado.puladas.clear(); telaRevisar(); });
}
function atualizarTelaEspera() {
  if ($('#espera') && location.hash === '#/revisar') telaRevisar();
  if ($('#contagem') && !estado.selecionando && !$('#busca')?.matches(':focus')) {
    // acervo aberto: só atualiza a faixa de revisão e a lista quando algo mudou
    const sig = `${rascunhos().length}/${lendo().length}/${acervo().length}`;
    if (sig !== atualizarTelaEspera.sig) { atualizarTelaEspera.sig = sig; telaAcervo(); }
  }
}

// ---------- EDITOR (revisão rápida e edição) ----------
rota(/^\/livro\/([a-z0-9]+)$/, id => {
  const l = estado.livros.find(x => x.id === id);
  l ? editor(l, 'editar') : (location.hash = '#/');
}, { aba: 'acervo', semMenu: true });

function editor(l, modo) {
  const duvida = new Set(l.status === 'revisar' ? l.incerto || [] : []);
  const fila = rascunhos().filter(x => !estado.puladas.has(x.id));
  const posicao = modo === 'revisar' ? `${1} de ${fila.length}${lendo().length ? ` · +${lendo().length} lendo` : ''}` : '';
  tela(`
    <div class="cab"><h2>${modo === 'revisar' ? 'Revisar' : 'Livro'}</h2><span class="suave">${esc(posicao)}</span>
      <a class="txt fixo" href="${modo === 'revisar' ? '#/add' : '#/'}">${modo === 'revisar' ? 'Fechar' : '‹ Voltar'}</a></div>
    ${l.status === 'erro' ? `<div class="faixa erro"><span>${esc(l.erro || 'Não consegui ler as fotos.')}</span><button class="txt" id="denovo">Ler de novo</button></div>` : ''}
    ${l.observacao ? `<div class="faixa"><span>${esc(l.observacao)}</span></div>` : ''}
    <div id="dup"></div>
    <div class="fotos">
      <button data-foto="capa"><img src="/api/foto?id=${l.id}&t=capa" alt="capa"><span class="rot">Capa</span></button>
      ${l.tem_contra ? `<button data-foto="contra"><img src="/api/foto?id=${l.id}&t=contra" alt="contracapa"><span class="rot">Contracapa</span></button>` : ''}
    </div>
    <form id="form" class="pilha" style="margin-top:14px" autocomplete="off">
      ${CAMPOS.map(([k, rotulo]) => `
        <div class="campo${duvida.has(k) ? ' duvida' : ''}" data-k="${k}"><label for="f-${k}">${rotulo}${duvida.has(k) ? '<b>confira</b>' : ''}</label>
          <input id="f-${k}" name="${k}" value="${esc(l[k] || '')}" ${k === 'ano' || k === 'isbn' ? 'inputmode="numeric"' : ''}></div>`).join('')}
      <div class="campo"><label>Onde está</label>${seletorLocal(l.estante, l.prateleira)}</div>
      <div class="campo"><label for="f-notas">Notas</label><textarea id="f-notas" name="notas">${esc(l.notas || '')}</textarea></div>
      <div class="acoes">
        <button class="btn" type="submit">${modo === 'revisar' ? 'Confirmar ›' : 'Salvar'}</button>
        ${modo === 'revisar' ? '<button class="btn sec" type="button" id="pular">Pular</button>' : ''}
        <button class="btn perigo" type="button" id="excluir" style="flex:.8">Excluir</button>
      </div>
    </form>`);
  const form = $('#form');
  const avisoDup = () => {
    const atual = { id: l.id, ...Object.fromEntries(new FormData(form)) };
    const d = duplicado(atual);
    $('#dup').innerHTML = d ? `<div class="faixa"><span>Parece que já está no acervo: <b>${esc(d.titulo)}</b>${textoLocal(d) ? ' (' + esc(textoLocal(d)) + ')' : ''}</span><a href="#/livro/${d.id}">Ver ›</a></div>` : '';
  };
  avisoDup();
  form.oninput = e => {
    const c = e.target.closest('.campo'); if (c?.classList.contains('duvida')) { c.classList.remove('duvida'); c.querySelector('b')?.remove(); }
    if (e.target.name === 'titulo' || e.target.name === 'isbn' || e.target.name === 'autor') avisoDup();
  };
  ligarSeletorLocal(form);
  for (const b of document.querySelectorAll('[data-foto]')) b.onclick = () => fotoGrande(l.id, b.dataset.foto);
  $('#denovo')?.addEventListener('click', async () => {
    aviso('Lendo de novo…');
    try {
      await api('/api/ler', { id: l.id, tentarDeNovo: true });
      await carregar(); render();
    } catch (e) { aviso(e.message); }
  });
  $('#pular')?.addEventListener('click', () => { estado.puladas.add(l.id); telaRevisar(); });
  $('#excluir').onclick = async () => {
    if (!confirm('Excluir este livro e as fotos?')) return;
    try {
      const d = await api('/api/livros', { acao: 'apagar', id: l.id });
      estado.livros = d.livros; aviso('Excluído.');
      modo === 'revisar' ? telaRevisar() : (location.hash = '#/');
    } catch (e) { aviso(e.message); }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData(form));
    const btn = form.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const d = await api('/api/livros', { acao: 'salvar', id: l.id, campos: dados, ...lerSeletorLocal(form), confirmar: true });
      estado.livros = d.livros; estado.estantes = d.estantes;
      if (modo === 'revisar') { aviso('Confirmado ✓'); telaRevisar(); } else { aviso('Salvo.'); history.back(); }
    } catch (err) { aviso(err.message); btn.disabled = false; }
  };
  if (duvida.size) { const primeiro = [...duvida][0]; $(`#f-${primeiro}`)?.focus({ preventScroll: true }); }
}

function fotoGrande(id, t) {
  const el = $('#fotoGrande');
  el.innerHTML = `<button class="btn" id="fechar">Fechar</button><img src="/api/foto?id=${id}&t=${t === 'capa' ? 'capa' : 'contra'}" alt="">`;
  el.hidden = false;
  $('#fechar').onclick = () => { el.hidden = true; el.innerHTML = ''; };
}

// ---------- ESTANTES ----------
rota(/^\/estantes$/, telaEstantes, { aba: 'estantes' });

function telaEstantes() {
  const livros = acervo();
  const sem = livros.filter(l => !l.estante).length;
  tela(`
    <div class="cab"><h1>Estantes</h1><a class="btn fixo" href="#/estante-nova" style="min-height:40px">+ Nova</a></div>
    <div class="pilha">
      ${estado.estantes.map(e => {
        const n = livros.filter(l => l.estante === e.id).length;
        return `<a class="cartao" href="#/estante/${e.id}"><div class="t">${esc(e.nome)}</div><div class="suave">${esc(e.comodo ? e.comodo + ' · ' : '')}${e.prateleiras} ${ehGrade(e) ? 'módulos' : e.prateleiras > 1 ? 'prateleiras' : 'prateleira'} · ${n} livro${n === 1 ? '' : 's'}</div></a>`;
      }).join('')}
      ${estado.estantes.length ? '' : '<div class="vazio">Crie as estantes da casa (nome e número de prateleiras) para dizer onde cada livro fica.</div>'}
      ${sem ? `<a class="cartao" href="#/" data-sem><div class="t">Sem estante</div><div class="suave">${sem} livro${sem === 1 ? '' : 's'} ainda sem lugar</div></a>` : ''}
    </div>`);
  $('[data-sem]')?.addEventListener('click', () => { estado.filtros.estante = '_sem'; });
}

rota(/^\/estante\/([a-z0-9]+)$/, id => {
  const e = estanteDe(id); if (!e) return (location.hash = '#/estantes');
  const livros = acervo().filter(l => l.estante === id);
  const por = n => livros.filter(l => (l.prateleira || 0) === n).sort((a, b) => norm(a.autor).localeCompare(norm(b.autor)));
  const lista = ls => ls.map(l => `<a class="livrinho" href="#/livro/${l.id}" style="display:block"><b>${esc(l.titulo)}</b> <small>${esc(l.autor)}</small></a>`).join('');
  const bloco = (n, rotulo) => {
    const ls = por(n);
    return `<div class="prat" id="mod-${n}">${esc(rotulo)}<span>${ls.length} livro${ls.length === 1 ? '' : 's'}</span></div>${lista(ls) || '<div class="suave" style="padding:6px 0">vazia</div>'}`;
  };
  let corpo;
  if (ehGrade(e)) {
    const cel = n => `<button type="button" class="celula${por(n).length ? ' cheia' : ''}" data-mod="${n}"><b>${n}</b><span>${por(n).length || ''}</span></button>`;
    corpo = `<div class="grade" style="grid-template-columns:repeat(${e.colunas},1fr)">${Array.from({ length: e.prateleiras }, (_, i) => cel(i + 1)).join('')}</div>
      <div class="suave" style="margin:6px 0 0">Módulos numerados da esquerda para a direita, de cima para baixo. Toque num módulo para ver os livros.</div>
      <div id="painelMod"></div>`;
  } else {
    corpo = Array.from({ length: e.prateleiras }, (_, i) => bloco(i + 1, `Prateleira ${i + 1}`)).join('');
  }
  tela(`
    <div class="cab"><h1>${esc(e.nome)}</h1><a class="txt fixo" href="#/estantes">‹ Estantes</a></div>
    <div class="suave">${esc(e.comodo)}${e.comodo ? ' · ' : ''}${ehGrade(e) ? `${e.colunas} colunas × ${Math.ceil(e.prateleiras / e.colunas)} fileiras` : 'prateleira 1 = a mais alta'}</div>
    ${corpo}
    ${por(0).length ? `<div class="prat">Sem ${palavraPrat(e).toLowerCase()}<span>${por(0).length}</span></div>${lista(por(0))}` : ''}
    <div class="linha" style="margin-top:22px"><a class="btn sec" href="#/estante-editar/${e.id}">Editar estante</a></div>`);
  for (const b of document.querySelectorAll('[data-mod]')) b.onclick = () => {
    const n = Number(b.dataset.mod);
    document.querySelectorAll('.celula').forEach(c => c.classList.toggle('marcada', c === b));
    $('#painelMod').innerHTML = bloco(n, rotuloPrat(e, n));
    $('#painelMod').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
}, { aba: 'estantes' });

function formEstante(e) {
  tela(`
    <div class="cab"><h2>${e ? 'Editar estante' : 'Nova estante'}</h2><a class="txt fixo" href="#/estantes">Cancelar</a></div>
    <form id="form" class="pilha">
      <div class="campo"><label>Nome</label><input name="nome" value="${esc(e?.nome || '')}" placeholder="Ex.: Estante da sala" required></div>
      <div class="campo"><label>Cômodo (opcional)</label><input name="comodo" value="${esc(e?.comodo || '')}" placeholder="Ex.: Sala de estar"></div>
      <div class="campo"><label>Total de prateleiras (ou módulos)</label><input name="prateleiras" type="number" min="1" max="200" inputmode="numeric" value="${e?.prateleiras || 5}" required></div>
      <div class="campo"><label>Colunas por fileira (1 = prateleiras em pilha; mais de 1 = grade de módulos)</label><input name="colunas" type="number" min="1" max="20" inputmode="numeric" value="${e?.colunas || 1}" required></div>
      <button class="btn grande" type="submit">Salvar</button>
      ${e ? '<button class="btn perigo grande" type="button" id="apagar">Excluir estante (os livros ficam sem estante)</button>' : ''}
    </form>`);
  $('#form').onsubmit = async ev => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    try {
      const d = await api('/api/livros', { acao: 'estante', id: e?.id, nome: f.nome, comodo: f.comodo, prateleiras: Number(f.prateleiras), colunas: Number(f.colunas) });
      estado.livros = d.livros; estado.estantes = d.estantes;
      aviso('Estante salva.');
      if (e) location.hash = `#/estante/${e.id}`;
      else { const nova = d.estantes[d.estantes.length - 1]; estado.local = { estante: nova.id, prateleira: null }; localStorage.setItem('bib.local', JSON.stringify(estado.local)); location.hash = `#/estante/${nova.id}`; }
    } catch (err) { aviso(err.message); }
  };
  $('#apagar')?.addEventListener('click', async () => {
    if (!confirm('Excluir esta estante? Os livros continuam no acervo, sem estante.')) return;
    const d = await api('/api/livros', { acao: 'apagarEstante', id: e.id });
    estado.livros = d.livros; estado.estantes = d.estantes; location.hash = '#/estantes';
  });
}
rota(/^\/estante-nova$/, () => formEstante(null), { aba: 'estantes', semMenu: true });
rota(/^\/estante-editar\/([a-z0-9]+)$/, id => formEstante(estanteDe(id)), { aba: 'estantes', semMenu: true });

// ---------- AJUSTES ----------
rota(/^\/ajustes$/, () => {
  tela(`
    <div class="cab"><h2>Ajustes</h2><a class="txt fixo" href="#/">‹ Voltar</a></div>
    <div class="pilha">
      <div id="instalar"></div>
      <button class="btn grande" id="csv">Baixar planilha (CSV)</button>
      <p class="suave">Uma cópia de segurança do acervo, que abre no Excel e no Google Planilhas.</p>
      <button class="btn sec grande" id="sair">Sair deste aparelho</button>
      <p class="suave">Versão ${esc(VERSAO_APP)} · ${acervo().length} livros</p>
    </div>`);
  $('#csv').onclick = baixarCsv; pintarInstalar(true);
  $('#sair').onclick = () => { document.cookie = 'codigo=; path=/; max-age=0'; location.reload(); };
}, { aba: 'acervo', semMenu: true });

function baixarCsv() {
  const cols = ['titulo', 'subtitulo', 'autor', 'editora', 'edicao', 'ano', 'isbn', 'idioma', 'colecao', 'assunto', 'estante', 'prateleira', 'notas'];
  const cel = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = [cols.join(';'), ...acervo().sort((a, b) => norm(a.titulo).localeCompare(norm(b.titulo))).map(l =>
    cols.map(c => cel(c === 'estante' ? estanteDe(l.estante)?.nome : l[c])).join(';'))];
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `biblioteca-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
}

// ---------- instalar como aplicativo ----------
let promptInstalar = null;
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptInstalar = e; pintarInstalar(); });
window.addEventListener('appinstalled', () => { promptInstalar = null; aviso('App instalado ✓'); pintarInstalar(); });
function pintarInstalar(sempre) {
  const el = $('#instalar'); if (!el) return;
  if (instalado()) { el.innerHTML = sempre ? '<p class="suave">App já instalado neste aparelho ✓</p>' : ''; return; }
  if (!sempre && localStorage.getItem('bib.semInstalar')) { el.innerHTML = ''; return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const texto = promptInstalar ? 'Instale o app na tela inicial do celular.'
    : ios ? 'No iPhone: toque em Compartilhar ⬆︎ e depois em “Adicionar à Tela de Início”.'
    : 'No menu ⋮ do navegador, toque em “Instalar app” ou “Adicionar à tela inicial”.';
  el.innerHTML = `<div class="faixa"><span>${texto}</span>${promptInstalar ? '<button class="btn" id="btnInstalar" style="min-height:40px">Instalar</button>' : ''}${sempre ? '' : '<button class="txt fixo" id="fecharInstalar" aria-label="Dispensar">✕</button>'}</div>`;
  $('#btnInstalar')?.addEventListener('click', async () => { promptInstalar.prompt(); await promptInstalar.userChoice.catch(() => {}); promptInstalar = null; pintarInstalar(sempre); });
  $('#fecharInstalar')?.addEventListener('click', () => { localStorage.setItem('bib.semInstalar', '1'); el.innerHTML = ''; });
}

// ---------- sondagem (enquanto há leituras em andamento) ----------
let sondando = false;
function iniciarSondagem() {
  if (sondando) return; sondando = true;
  setInterval(async () => {
    if (document.hidden) return;
    if (!lendo().length && !estado.fila.length) return;
    try { await carregar(); pintarStatus(); atualizarTelaEspera(); } catch {}
  }, 3000);
}

// ---------- início ----------
if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => {});
(async () => {
  try { await carregar(); } catch (e) { if (!/Código/.test(e.message)) tela(`<div class="vazio">Não consegui conectar.<br><button class="btn" onclick="location.reload()">Tentar de novo</button></div>`); return; }
  render(); iniciarSondagem();
})();
