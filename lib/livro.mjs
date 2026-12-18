// Normalização dos campos de um livro e ferramentas de cópia segura.
import { CAMPOS } from './leitura.mjs';

const LIMITE = { titulo: 300, subtitulo: 300, autor: 300, editora: 150, edicao: 100, ano: 10, isbn: 20, idioma: 50, colecao: 150, assunto: 80, notas: 2000 };
export const CAMPOS_EDITAVEIS = [...CAMPOS, 'notas'];

export function limpar(campos = {}) {
  const out = {};
  for (const c of CAMPOS_EDITAVEIS) {
    if (campos[c] === undefined) continue;
    let v = String(campos[c] ?? '').replace(/\s+/g, c === 'notas' ? ' ' : ' ').trim().slice(0, LIMITE[c]);
    if (c === 'isbn') v = v.replace(/[^0-9Xx]/g, '').toUpperCase();
    if (c === 'ano') v = v.replace(/[^0-9]/g, '').slice(0, 4);
    out[c] = v;
  }
  return out;
}

export const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const idValido = id => typeof id === 'string' && /^[a-z0-9]{6,24}$/.test(id);
