# Biblioteca da casa — guia para quem mexe no código (e para o Claude)

App de celular para catalogar os livros da casa: foto da capa + contracapa → a IA lê título, autor, editora, edição, ano, ISBN → revisão rápida → o livro vai para uma estante/prateleira. Acervo filtrável.

## Como é feito
- Site estático em `public/` (JS puro, sem build) + funções serverless em `api/` (Vercel). Sem framework de propósito: qualquer um edita e vê o resultado.
- `public/app.js`: todas as telas (Acervo, Novo livro/câmera, Revisar, Livro, Estantes, Ajustes). Rotas por `#/...` no começo do arquivo (`rota(...)`).
- `api/livros.js` (listar e todas as ações: salvar, apagar, mover, estantes) · `api/ler.js` (recebe as fotos, guarda, chama a IA) · `api/foto.js` (entrega as fotos) · `api/capa.js` (procura a capa da edição na internet).
- `lib/leitura.mjs`: a leitura das fotos por IA (prompt e campos lidos). Aceita Gemini (`GEMINI_API_KEY`, tem nível gratuito) ou Claude (`ANTHROPIC_API_KEY`); com as duas, usa o Gemini. `lib/armazem.mjs`: onde os dados ficam. `lib/auth.mjs`: código de acesso.
- `lib/capa.mjs`: depois que o livro é confirmado, procura a capa da edição exata pelo ISBN (imagens do catálogo da Amazon → Open Library → Google Books; `GOOGLE_BOOKS_KEY` opcional). Achou: `capa_web: true` e a capa vira `fotos/<id>-web.jpg`. "Usar minha foto" marca `capa_recusada`.
- Estantes: `colunas > 1` = grade de módulos numerados por fileira (esq→dir, de cima p/ baixo). A tela da estante desenha a estante em SVG (`desenhoEstante` em app.js, cores da estante coral da casa) e, ao tocar num módulo, mostra as capas dos livros dele.
- Dados: `catalogo.json` (livros + estantes) e `fotos/<id>-capa|contra|mini|web.jpg` no Vercel Blob (privado). Escrita com `ifMatch` (se duas gravações colidem, tenta de novo).
- Um livro nasce como rascunho (`status: lendo` → `revisar`) e só vira `ok` quando a pessoa confirma na revisão. Campos em dúvida vêm em `incerto` e aparecem em âmbar.

## Rodar no seu computador (sem gastar nada e sem tocar nos dados reais)
```
npm install
cp .env.example .env.local        # edite: BIBLIOTECA_LOCAL_DIR=./dados-local  e  BIBLIOTECA_SIMULAR=1
node --env-file=.env.local servidor.mjs     # abre em http://localhost:5190
```
`BIBLIOTECA_SIMULAR=1` finge a leitura da IA. Com uma `GEMINI_API_KEY` (grátis) ou `ANTHROPIC_API_KEY` sua, a leitura é real.
`BIBLIOTECA_LOCAL_DIR` guarda tudo numa pasta local em vez do Blob. NUNCA use as chaves de produção localmente.

## Publicar
- Push na branch `main` → o Vercel publica em produção. Push em outra branch/PR → o Vercel cria um endereço de teste (preview) com um armazenamento separado: não mexe no acervo de verdade. Código de acesso do preview: `teste`.
- Faça mudanças por Pull Request; quem é dono do projeto aprova e junta.

## Regras
- Mantenha mobile-first: tudo tem que funcionar bem com uma mão, em tela de 390 px. Botões com 44 px ou mais.
- Textos da interface em português do Brasil.
- Não coloque chaves/segredos no código nem em commits. Variáveis ficam no Vercel (`BIBLIOTECA_CODIGO`, `GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`, `BLOB_READ_WRITE_TOKEN`).
- Plano gratuito do Vercel: no máximo 12 funções em `api/` (hoje são 4). Para uma ação nova, prefira acrescentar em `api/livros.js`.
- Antes de entregar: rode o fluxo no modo simulado (criar estante → fotografar → revisar → confirmar) e olhe a tela em 390 px.

## Ideias em aberto
- Sugestão de arrumação por IA (agrupar por assunto/autor e propor estante/prateleira).
- Conferir título/autor pelo ISBN (BrasilAPI `/api/isbn/v1/<isbn>` traz a base da CBL).
- Critério de cada módulo (alfabético, autor, gênero) para imprimir o adesivo da prateleira.
- Escanear código de barras pela câmera.
- Ordem dos livros dentro da prateleira; capacidade por prateleira.
