// Armazenamento: Vercel Blob (produção, loja privada) ou uma pasta local (desenvolvimento).
// Para usar a pasta local, defina BIBLIOTECA_LOCAL_DIR (ex.: ./dados-local).
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { put, get, del, BlobPreconditionFailedError } from '@vercel/blob';

const LOCAL = process.env.BIBLIOTECA_LOCAL_DIR || '';
const etagLocal = dados => crypto.createHash('md5').update(dados).digest('hex');

export async function ler(pathname) {
  if (LOCAL) {
    try {
      const dados = await fs.readFile(path.join(LOCAL, pathname));
      return { dados, etag: etagLocal(dados) };
    } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }
  const r = await get(pathname, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return {
    dados: Buffer.from(await new Response(r.stream).arrayBuffer()),
    etag: String(r.blob.etag).replace(/^W\//, ''),
  };
}

export async function gravar(pathname, corpo, contentType, extra = {}) {
  if (LOCAL) {
    if (extra.ifMatch) {
      const atual = await ler(pathname);
      if (atual?.etag !== extra.ifMatch) throw new BlobPreconditionFailedError();
    }
    const arquivo = path.join(LOCAL, pathname);
    await fs.mkdir(path.dirname(arquivo), { recursive: true });
    await fs.writeFile(arquivo, corpo);
    return;
  }
  await put(pathname, corpo, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType, cacheControlMaxAge: 60, ...extra });
}

export async function apagar(pathnames) {
  if (LOCAL) {
    for (const p of pathnames) await fs.rm(path.join(LOCAL, p), { force: true });
    return;
  }
  if (pathnames.length) await del(pathnames);
}

const catalogoVazio = () => ({ livros: [], estantes: [] });

export async function lerCatalogo() {
  const b = await ler('catalogo.json');
  return b ? { ...catalogoVazio(), ...JSON.parse(b.dados.toString('utf8')) } : catalogoVazio();
}

// Lê o catálogo, aplica `fn` e grava só se ninguém mexeu no arquivo enquanto isso.
// Se mexeram (duas leituras terminando juntas), tenta de novo.
export async function mudarCatalogo(fn, tentativas = 8) {
  for (let i = 0; i < tentativas; i++) {
    const b = await ler('catalogo.json');
    const cat = b ? { ...catalogoVazio(), ...JSON.parse(b.dados.toString('utf8')) } : catalogoVazio();
    const resultado = await fn(cat);
    try {
      await gravar('catalogo.json', JSON.stringify(cat), 'application/json', b ? { ifMatch: b.etag } : {});
      return resultado;
    } catch (e) {
      const conflito = e instanceof BlobPreconditionFailedError || /precondition|etag/i.test(String(e.message));
      if (!conflito) throw e;
      await new Promise(r => setTimeout(r, 80 + Math.random() * 300));
    }
  }
  throw new Error('Muitas mudanças ao mesmo tempo. Tente de novo.');
}
