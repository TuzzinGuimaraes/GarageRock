# Padrões de código do Garage Rock

Fonte do eixo **Standards** da skill `code-review`. Aqui ficam só regras de julgamento; o que o CI já cobra (`.github/workflows/ci.yml`: typecheck, build, testes de API e E2E) não vira achado de revisão. Cada regra aponta para a decisão que a sustenta. Se a regra e o ADR divergirem, vale o ADR.

## Domínio e nomes

- Use os termos do `GLOSSARY.md` no código, nas mensagens da tela e nos testes, com o mesmo nome. Termo novo ou renomeado entra no glossário no mesmo PR.
- O código é em português, como o resto do repositório.
- Integrante é o Líder mais quem tem vínculo `vinculado`. `aceito` nunca conta como Integrante (ADR 0002).
- Toda checagem de "quem pode o quê" segue a tabela do ADR 0002. Regra nova de permissão muda o ADR no mesmo PR.

## Backend

- Camadas: `server/app.ts` cuida de HTTP (rotas, sessão, corpo); `server/dominio/` das regras e do SQL de cada área. Rota não decide regra de negócio.
- Entrada validada com os schemas Zod de `shared/schemas.ts`, os mesmos do cliente. Formatos de resposta ficam em `shared/tipos.ts`.
- Erro sai pelos helpers de `server/erros.ts` (`exigir`, `proibido`, `naoEncontrado`, `recusar`), que respondem `{ erro, codigo }` com o status certo. Entrada inválida é 400, nunca um valor padrão silencioso.
- Permissão de Admin e de Líder é checada no servidor; esconder o botão na tela não basta.
- Aviso é gravado dentro da transação; o push sai só depois do commit, por `db.depois` (rollback não manda push).
- Texto de data e hora, no servidor e na web, vem de `shared/tempo.ts` (ADR 0003): o servidor passa `FUSO_BRASILIA`, a web usa o fuso do aparelho. Nada de `getHours`, `toLocale*` ou lista de meses solta.
- Imports relativos em `api/`, `server/`, `shared/`, `scripts/` e `test/` terminam em `.js`, exigência do ESM do `@vercel/node`.

## Banco e migrações

- Regra de negócio fica na aplicação. No banco entram FK, CHECK, UNIQUE e índices; trigger ou function com regra é achado.
- Migração nova é uma nova entrada no fim da lista de migrações, com o schema do Drizzle atualizado no mesmo PR. Entrada já aplicada nunca é editada (ADR 0009).
- Toda migração funciona com o código anterior ainda no ar: o deploy migra antes de publicar (ADR 0009).

## Web

- Um app só para o músico, responsivo. Telas de Admin e de Escola parceira ficam fora da navegação do app e são carregadas à parte (ADR 0004).
- Estado que define o que a tela mostra (aba, item escolhido) fica na URL, para funcionar como página no celular e painel no desktop (ADR 0004).
- Cores e tamanhos vêm dos tokens de `web/src/styles.css`; cor fixa no componente é achado. Toda tela funciona nos temas claro e escuro.
- Ícones vêm do `lucide-react`. Emoji como ícone é achado: sem fonte de emoji ele vira ▯.
- Área de toque de botões e links com pelo menos 44 × 44 px.
- Nada de script inline no `index.html` (CSP `script-src 'self'`). Header ou CSP novo vai no `vercel.json`.

## Segurança

- Segredo só em variável de ambiente ou secret do GitHub. Nunca em código, log ou fixture; nada do `.env.producao` entra no repositório.
- Dado que chega do usuário e volta para outros (texto, link, foto) é validado no servidor com teto de tamanho.

## Testes

- Comportamento novo vem com teste, de preferência escrito antes (skill `tdd`).
- Teste descreve comportamento visível: rota da API em `test/api/` (PGlite em memória, `test/api/apoio.ts`) e jornada em `test/e2e/` quando muda um fluxo da tela.
- Regra de permissão nova vem com o caso negativo (quem não pode recebe 403 ou 404).
- Teste que confere texto de data roda com `TZ=UTC` (ADR 0003).
