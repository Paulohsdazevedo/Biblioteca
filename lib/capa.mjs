// Procura na internet a capa da edição exata do livro (pelo ISBN). Devolve { buf, fonte } ou null.
// Ordem: catálogo de imagens da Amazon (ISBN-10) → Open Library (ISBN) → Google Books (ISBN ou título/autor).
// O Google Books sem chave costuma estar com a cota esgotada; GOOGLE_BOOKS_KEY (opcional) resolve.
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; BibliotecaDaCasa/1.0)' };

function isbn10(i13) {
  if (!/^978\d{10}$/.test(i13)) return null;          // ISBN 979 não tem versão de 10 dígitos
  const n = i13.slice(3, 12);
  const s = [...n].reduce((t, c, k) => t + (10 - k) * Number(c), 0);
  const r = (11 - (s % 11)) % 11;
  return n + (r === 10 ? 'X' : String(r));
}
function para13(isbn) {
  const i = String(isbn || '').replace(/[^0-9X]/gi, '').toUpperCase();
  if (i.length === 13) return i;
  if (i.length !== 10) return null;
  const n = '978' + i.slice(0, 9);
  const s = [...n].reduce((t, c, k) => t + Number(c) * (k % 2 ? 3 : 1), 0);
  return n + ((10 - (s % 10)) % 10);
}

async function baixar(url) {
  try {
    const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(12000) });
    if (!r.ok || !/image\/(jpeg|png|webp)/.test(r.headers.get('content-type') || '')) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    // imagens minúsculas são "sem capa" (a Amazon devolve um gif/jpg de 1×1)
    if (buf.length < 4000) return null;
    const dim = dimensoesJpeg(buf);
    if (dim && (dim.w < 120 || dim.h < 160)) return null;
    return buf;
  } catch { return null; }
}

// Lê largura/altura de um JPEG sem biblioteca (null se não for JPEG).
function dimensoesJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

async function googleBooks(q) {
  const chave = (process.env.GOOGLE_BOOKS_KEY || '').trim();
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8&printType=books${chave ? `&key=${chave}` : ''}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return [];
    return (await r.json()).items || [];
  } catch { return []; }
}
const imagemGoogle = v => {
  const t = v.volumeInfo?.imageLinks?.thumbnail || v.volumeInfo?.imageLinks?.smallThumbnail;
  return t ? t.replace(/^http:/, 'https:').replace(/&edge=curl/, '') + '&fife=w600' : null;
};

export async function buscarCapa(l) {
  const i13 = para13(l.isbn);
  if (i13) {
    const i10 = isbn10(i13);
    if (i10) {
      const buf = await baixar(`https://m.media-amazon.com/images/P/${i10}.01._SCLZZZZZZZ_.jpg`);
      if (buf) return { buf, fonte: 'amazon' };
    }
    const ol = await baixar(`https://covers.openlibrary.org/b/isbn/${i13}-L.jpg?default=false`);
    if (ol) return { buf: ol, fonte: 'openlibrary' };
    for (const v of await googleBooks(`isbn:${i13}`)) {
      const u = imagemGoogle(v); const buf = u && await baixar(u);
      if (buf) return { buf, fonte: 'google' };
    }
    return null;
  }
  // Sem ISBN: só aceita um resultado do Google Books com o mesmo título e autor (e editora, se houver).
  if (!l.titulo) return null;
  const autor1 = norm(String(l.autor || '').split(';')[0]).split(' ').pop();
  const itens = await googleBooks(`intitle:${l.titulo}${autor1 ? ` inauthor:${autor1}` : ''}`);
  const ed = norm(l.editora);
  const bate = v => {
    const vi = v.volumeInfo || {};
    if (norm(vi.title) !== norm(l.titulo)) return false;
    if (autor1 && !norm((vi.authors || []).join(' ')).includes(autor1)) return false;
    return true;
  };
  const candidatos = itens.filter(bate).sort((a, b) => (norm(b.volumeInfo?.publisher).includes(ed) ? 1 : 0) - (norm(a.volumeInfo?.publisher).includes(ed) ? 1 : 0));
  if (ed && candidatos[0] && !norm(candidatos[0].volumeInfo?.publisher).includes(ed)) return null; // editora diferente = outra edição
  for (const v of candidatos) {
    const u = imagemGoogle(v); const buf = u && await baixar(u);
    if (buf) return { buf, fonte: 'google' };
  }
  return null;
}
