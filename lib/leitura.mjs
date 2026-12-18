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

export async function lerLivro({ capa, contra }) {
  if (process.env.BIBLIOTECA_SIMULAR) {
    await new Promise(r => setTimeout(r, 1200));
    return { campos: { titulo: 'Livro de teste', subtitulo: '', autor: 'Fulano de Tal', editora: 'Editora Exemplo', edicao: '2ª edição', ano: '2019', isbn: '9788500000000', idioma: 'Português', colecao: '', assunto: 'Filosofia' }, incerto: ['edicao'], observacao: '' };
  }
  const chave = (process.env.ANTHROPIC_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!chave) throw new Error('Falta ANTHROPIC_API_KEY no servidor.');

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
  const { incerto = [], observacao = '', ...campos } = uso.input;
  return { campos, incerto: incerto.filter(c => CAMPOS.includes(c)), observacao };
}
