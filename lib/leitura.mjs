// Leitura das fotos (capa + contracapa) com a API da Anthropic. Devolve os campos do livro.
export const CAMPOS = ['titulo', 'subtitulo', 'autor', 'editora', 'edicao', 'ano', 'isbn', 'idioma', 'colecao', 'assunto'];

const FERRAMENTA = {
  name: 'registrar_livro',
  description: 'Registra os dados bibliográficos lidos nas fotos da capa e da contracapa.',
  input_schema: {
    type: 'object',
    properties: {
      titulo: { type: 'string', description: 'Título principal, como impresso (sem o subtítulo).' },
      subtitulo: { type: 'string', description: 'Subtítulo, se houver.' },
      autor: { type: 'string', description: 'Autor(es) separados por "; ", no formato "Nome Sobrenome". Inclua organizador/tradutor só se não houver autor.' },
      editora: { type: 'string', description: 'Editora (nome da casa editorial), não o selo de distribuição.' },
      edicao: { type: 'string', description: 'Edição como impressa, ex.: "3ª edição", "Edição revista e ampliada". Vazio se não aparece.' },
      ano: { type: 'string', description: 'Ano de publicação desta edição, 4 dígitos. Vazio se não aparece.' },
      isbn: { type: 'string', description: 'ISBN-13 (ou ISBN-10) só com dígitos e X, sem hífens. Vazio se não aparece.' },
      idioma: { type: 'string', description: 'Idioma do livro, ex.: "Português", "Inglês", "Latim".' },
      colecao: { type: 'string', description: 'Coleção ou série, se houver.' },
      assunto: { type: 'string', description: 'Área em 1 a 3 palavras, em português (ex.: "Filosofia", "Romance", "História do Brasil", "Teologia"). É uma dedução sua.' },
      incerto: {
        type: 'array',
        items: { type: 'string', enum: CAMPOS },
        description: 'Campos que NÃO estão claramente legíveis nas fotos ou que você deduziu/chutou. Na dúvida, inclua.',
      },
      observacao: { type: 'string', description: 'Só se algo atrapalhou a leitura (foto desfocada, reflexo, capa cortada). Curto.' },
    },
    required: ['titulo', 'autor', 'editora', 'incerto'],
  },
};

const INSTRUCAO = `Você cataloga livros de uma biblioteca doméstica brasileira. Recebe a foto da capa e, em geral, a da contracapa (que costuma trazer ISBN, editora, edição e ano; a ficha catalográfica quase nunca aparece).

Regras:
- Transcreva exatamente o que está impresso. NUNCA invente: se não está visível, deixe o campo vazio e inclua o nome do campo em "incerto" quando era esperado (título, autor, editora).
- Se o título/autor estiver em CAIXA ALTA na capa, converta para capitalização normal ("A REPÚBLICA" -> "A República"; "PLATÃO" -> "Platão"). Preserve acentos.
- Autor: o escritor, não o tradutor/prefaciador. Vários autores: separe com "; ".
- Se o livro é de outro idioma, mantenha o título no idioma impresso.
- "assunto" é sempre dedução sua: coloque-o em "incerto" apenas se realmente não souber.
- Se a foto estiver ilegível, devolva o que conseguir e explique em "observacao".`;

// Escolhe o provedor: Gemini (tem nível gratuito) se houver GEMINI_API_KEY; senão Claude (ANTHROPIC_API_KEY).
// Para forçar um deles: LEITURA_PROVEDOR=gemini | claude.
export async function lerLivro({ capa, contra }) {
  if (process.env.BIBLIOTECA_SIMULAR) return simulada();
  const forca = (process.env.LEITURA_PROVEDOR || '').toLowerCase();
  const gemini = forca === 'gemini' || (!forca && limpa(process.env.GEMINI_API_KEY));
  return gemini ? lerComGemini({ capa, contra }) : lerComClaude({ capa, contra });
}

const limpa = v => (v || '').trim().replace(/^["']|["']$/g, '');
// Chave de verdade não tem espaço nem quebra de linha; se tiver, algo errado foi colado no lugar dela.
const confere = (v, nome) => { if (/\s/.test(v)) throw new Error(`A chave ${nome} cadastrada no servidor está errada (tem espaços ou várias linhas: provavelmente foi colado um texto no lugar da chave). Cadastre de novo.`); return v; };

async function simulada() {
  await new Promise(r => setTimeout(r, 1200));
  return { campos: { titulo: 'Livro de teste', subtitulo: '', autor: 'Fulano de Tal', editora: 'Editora Exemplo', edicao: '2ª edição', ano: '2019', isbn: '9788500000000', idioma: 'Português', colecao: '', assunto: 'Filosofia' }, incerto: ['edicao'], observacao: '' };
}

// ---------- Claude (Anthropic) ----------
async function lerComClaude({ capa, contra }) {
  const chave = confere(limpa(process.env.ANTHROPIC_API_KEY), 'ANTHROPIC_API_KEY');
  if (!chave) throw new Error('Falta uma chave de leitura no servidor (GEMINI_API_KEY ou ANTHROPIC_API_KEY).');

  const content = [];
  const foto = (buf, rotulo) => {
    content.push({ type: 'text', text: rotulo });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: buf.toString('base64') } });
  };
  foto(capa, 'Foto 1: CAPA');
  if (contra) foto(contra, 'Foto 2: CONTRACAPA');
  else content.push({ type: 'text', text: '(Não há foto da contracapa.)' });
  content.push({ type: 'text', text: 'Registre os dados deste livro.' });

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.BIBLIOTECA_MODELO || 'claude-sonnet-5-5',
      max_tokens: 1024,
      system: INSTRUCAO,
      tools: [FERRAMENTA],
      tool_choice: { type: 'tool', name: FERRAMENTA.name },
      messages: [{ role: 'user', content }],
    }),
    signal: AbortSignal.timeout(50000),
  });
  if (!r.ok) throw new Error(`Leitura falhou (${r.status}): ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  const uso = j.content?.find(b => b.type === 'tool_use');
  if (!uso) throw new Error('A IA não devolveu os dados do livro.');
  return resultado(uso.input);
}

// ---------- Gemini (Google) — tem nível gratuito ----------
// Chave grátis em https://aistudio.google.com/apikey. Modelo configurável em GEMINI_MODELO.
async function lerComGemini({ capa, contra }) {
  const chave = confere(limpa(process.env.GEMINI_API_KEY), 'GEMINI_API_KEY');
  if (!chave) throw new Error('Falta GEMINI_API_KEY no servidor.');
  const modelo = process.env.GEMINI_MODELO || 'gemini-3.5-flash-lite';

  const parts = [{ text: 'Foto 1: CAPA' }, { inline_data: { mime_type: 'image/jpeg', data: capa.toString('base64') } }];
  if (contra) parts.push({ text: 'Foto 2: CONTRACAPA' }, { inline_data: { mime_type: 'image/jpeg', data: contra.toString('base64') } });
  else parts.push({ text: '(Não há foto da contracapa.)' });
  parts.push({ text: 'Registre os dados deste livro.' });

  const texto = { type: 'STRING' };
  const schema = {
    type: 'OBJECT',
    properties: {
      ...Object.fromEntries(['titulo', 'subtitulo', 'autor', 'editora', 'edicao', 'ano', 'isbn', 'idioma', 'colecao', 'assunto', 'observacao'].map(c => [c, { ...texto, description: FERRAMENTA.input_schema.properties[c].description }])),
      incerto: { type: 'ARRAY', items: { type: 'STRING', enum: CAMPOS }, description: FERRAMENTA.input_schema.properties.incerto.description },
    },
    required: ['titulo', 'autor', 'editora', 'incerto'],
  };

  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: INSTRUCAO }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.1 },
    }),
    signal: AbortSignal.timeout(50000),
  });
  if (!r.ok) throw new Error(`Leitura falhou (${r.status}): ${(await r.text()).slice(0, 300)}`);
  const j = await r.json();
  const bruto = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
  if (!bruto) throw new Error('A IA não devolveu os dados do livro.');
  let dados;
  try { dados = JSON.parse(bruto); } catch { throw new Error('Resposta da IA fora do formato.'); }
  return resultado(dados);
}

function resultado(entrada) {
  const { incerto = [], observacao = '', ...campos } = entrada;
  return { campos, incerto: incerto.filter(c => CAMPOS.includes(c)), observacao };
}
