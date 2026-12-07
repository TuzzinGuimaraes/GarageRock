# Garage Rock (piloto)

Nome provisório. Mural público para formar ou completar bandas que tocam presencialmente, sem match. Escopo em `.scratch/mural-presencial/spec.md` (pasta local, fora do Git); identidade visual aprovada: variante D do protótipo.

- **Servidor:** Node 24 sem framework, PostgreSQL (Neon em produção; PGlite embutido no desenvolvimento e nos testes), Web Push (VAPID).
- **App:** PWA em módulos ES, sem etapa de build (`public/`). O mesmo link funciona no navegador; no Android há um APK (Trusted Web Activity) e no iPhone a PWA instalada na tela de início.
- **Hospedagem:** Vercel (arquivos estáticos na CDN e a API como função em `/api`, mesmo domínio), Neon (banco) e UptimeRobot (monitor em `/api/ping`).

## Rodar localmente

```bash
npm install
npm start                 # http://127.0.0.1:3000, banco local em dados/pglite (nada para instalar)
HOST=0.0.0.0 npm start    # para abrir no celular pela rede local (sem HTTPS: sem push nem instalação)
npm run admin -- promover voce@exemplo.com.br   # papel de moderação para uma conta já criada
```

## Testes

```bash
npm test                                          # API: regras, permissões no servidor, expiração, recuperação
TEST_DATABASE_URL=postgres://… npm test           # a mesma suíte num Postgres de verdade (APAGA o schema public)
CHROMIUM_PATH=/caminho/chrome npm run test:e2e    # jornadas pela interface com duas contas (largura de celular)
```

Sem `CHROMIUM_PATH`, instale um navegador com `npx playwright-core install chromium`.

## Publicar (Vercel + Neon + UptimeRobot)

Os passos abaixo exigem contas e segredos. O assistente `bash scripts/assistente-publicacao.sh` conduz todos eles, um por vez, e guarda os valores em `.env.producao` (fora do Git e da Vercel); pode parar e rodar de novo. Variáveis em `.env.example`.

1. **Neon** (Free, região `sa-east-1`): crie o projeto e, no SQL Editor, o usuário da aplicação por SQL (papéis criados pelo console entram no `neon_superuser`):
   ```sql
   CREATE ROLE garage_rock_app LOGIN PASSWORD '<senha longa gerada>';
   ```
   Guarde duas URLs: a do dono, conexão direta (`DATABASE_OWNER_URL`), e a do `garage_rock_app` pelo host `-pooler` (`DATABASE_URL`), ambas com `sslmode=require`.
2. **Migrações** (da sua máquina, a cada versão nova do banco):
   ```bash
   DATABASE_OWNER_URL='…' APP_DB_ROLE=garage_rock_app npm run migrar
   ```
3. **Vercel** (Hobby): `npx vercel link` cria o projeto; o domínio inicial é `<projeto>.vercel.app`. O deploy automático pelo Git fica desligado no `vercel.json`, para nada ir ao ar antes da migração. Em Settings › Environment Variables (Production): `DATABASE_URL`, `SUPPORT_EMAIL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (gere com `npm run admin -- vapid`), `VAPID_SUBJECT` e, depois do APK, `ANDROID_PACKAGE` e `ANDROID_CERT_SHA256`.
4. **APK** com o domínio definitivo (ver abaixo), antes do deploy, para ele subir junto em `public/downloads/`.
5. **Deploy:** `npx vercel deploy --prod`.
6. **Moderação:** crie sua conta pelo app e rode `DATABASE_URL='…' npm run admin -- promover voce@…`.
7. **UptimeRobot:** monitor HTTP(s) em `https://<domínio>/api/ping` a cada 5 min (palavra-chave `ok`). A rota não toca no banco, para não manter a Neon acordada.

Notas: a Neon suspende o banco após 5 min sem uso (a primeira requisição depois disso demora um pouco mais). O limite de tentativas de entrada fica numa tabela do banco, então vale entre instâncias sem configurar o WAF. Restauração: use o restore por ponto no tempo da Neon.

## APK Android (sem lojas)

```bash
DOMINIO=<projeto>.vercel.app APK_VERSAO=1 npm run apk
```

Requer Docker. Gera `public/downloads/garage-rock.apk` (oferecido em `/instalar`) e a chave de assinatura em `android/chave/` (fora do Git; **guarde-a**: atualizações precisam da mesma chave). Configure na Vercel os valores `ANDROID_PACKAGE` e `ANDROID_CERT_SHA256` impressos no fim; sem eles o app abre com barra de endereço. O domínio fica gravado no APK: trocar de domínio exige um APK novo e reinstalação. A cada nova versão, aumente `APK_VERSAO`.

## iPhone

Sem APK: Safari › Compartilhar › Adicionar à Tela de Início. Notificações exigem iOS 16.4+ com o app instalado. As instruções ficam em `/instalar`.

## Recuperação de acesso

Manual, pelo responsável, em `/admin`: confere e-mail + código de recuperação apresentados pela pessoa e gera uma senha temporária (uso único, 30 minutos). Sem senha nem código não há redefinição.
