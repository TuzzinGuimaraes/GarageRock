# Bandify

Mural público para formar ou completar bandas presenciais, sem match.

- **Backend (`server/` + `api/index.ts`):** TypeScript + **Hono** + **Drizzle ORM** + **Zod**, rodando em PostgreSQL (Neon em produção; PGlite embutido no desenvolvimento e nos testes) + Web Push (VAPID).
- **Frontend (`web/`):** **React 19** + **TypeScript** + **Vite** + **Tailwind CSS** + **TanStack Query** (PWA com cache reativo, skeletons e *optimistic updates*; APK Android via TWA e PWA no iPhone).
- **Compartilhado (`shared/`):** catálogo de instrumentos/estilos, schemas Zod e tipos de API únicos entre cliente e servidor.
- **CI/CD (`.github/workflows/`):** `ci.yml` (typecheck, build, API e E2E em toda PR) e `deploy.yml` (migração automática no Neon + deploy na Vercel ao fazer merge na `main`).

## Rodar localmente

```bash
npm install
npm run dev               # API em :3000 + Vite com HMR em http://127.0.0.1:5173 (PGlite local)
npm run build && npm start # versão compilada (dist/) em http://127.0.0.1:3000
npm run admin -- promover voce@exemplo.com.br
npm run admin -- senha-temporaria voce@exemplo.com.br   # gera a Senha temporária de quem perdeu o acesso
npm run metricas          # números das últimas semanas (só leitura; DATABASE_URL ou PGlite local)
```

## Verificação e testes

```bash
npm run typecheck                                 # checagem estrita de tipos (shared + server + web + test)
npm run lint                                      # ESLint (typescript-eslint + hooks do React), sem avisos permitidos
npm run build                                     # build da PWA em dist/
npm test                                          # testes de API (PGlite em memória; exige `npm run build` antes)
TEST_DATABASE_URL=postgres://… npm test           # a mesma suíte num Postgres real (APAGA o schema public)
# Postgres descartável para a linha acima (o CI usa postgres:18):
#   docker run -d --rm --name bandify-pg -p 54400:5432 -e POSTGRES_PASSWORD=teste postgres:18
#   TEST_DATABASE_URL=postgres://postgres:teste@127.0.0.1:54400/postgres npm test; docker stop bandify-pg
CHROMIUM_PATH=/caminho/chrome npm run test:e2e    # jornadas pela interface React, em 390 e 1366 px
```

## Publicar (Vercel + Neon + GitHub Actions)

O deploy automático está configurado em `.github/workflows/deploy.yml` (roda `npm run migrar` no Neon antes de subir na Vercel). Para ativar, cadastre em **Settings › Secrets and variables › Actions**:

- **Secrets:** `DATABASE_OWNER_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
- **Variables (opcionais):** `APP_DB_ROLE` (padrão `garage_rock_app`), `APP_DOMAIN` (para checar `/api/ping` pós-deploy)

Para publicar manualmente pela máquina:

```bash
DATABASE_OWNER_URL='…' APP_DB_ROLE=garage_rock_app npm run migrar
npx vercel deploy --prod
```

### Rotina de hora em hora (séries e lembrete na véspera)

`POST /api/rotina` faz duas coisas. Primeiro, cada Ensaio que se repete ganha as ocorrências que faltam para ter sempre as das próximas 8 semanas. Depois, sai o lembrete, como Aviso e push, dos Ensaios que começam nas próximas 24 horas e ainda não tiveram lembrete. Chamar de novo não repete nada; o que não couber numa chamada (lotes de 20 Ensaios, até uns 8 s) sai na próxima. A resposta diz quantos saíram e quantas ocorrências foram criadas: `{"ensaios": 1, "lembretes": 4, "ocorrencias": 1}`.

- **Variável `ROTINA_SEGREDO`** (Vercel › Environment Variables, só em Production): segredo longo e aleatório, por exemplo `openssl rand -base64 32`. Sem ela, a rota responde 503 (desligada).
- **Chamada:** o cron-job.org chama a rota toda hora, no minuto 0, com o cabeçalho `Authorization: Bearer <ROTINA_SEGREDO>`. Segredo errado ou ausente dá 401. A rota não lê corpo nem cookie.

```bash
curl --max-time 30 -X POST -H "Authorization: Bearer $ROTINA_SEGREDO" https://bandify.vercel.app/api/rotina
```

## APK Android (sem lojas)

```bash
DOMINIO=<projeto>.vercel.app APK_VERSAO=1 npm run apk
```

Requer Docker. Gera `web/public/downloads/garage-rock.apk` (copiado para `dist/downloads/` no build e oferecido em `/instalar`) e guarda a chave de assinatura em `android/chave/` (fora do Git). Para concluir a virada de domínio, repositório e APK para `bandify`, rode `./scripts/virada-bandify.sh`.
