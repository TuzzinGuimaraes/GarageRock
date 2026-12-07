// Monta banco + push + app a partir do ambiente. Usado pelo servidor local, pela função da Vercel e pelos scripts.
import fs from 'node:fs';
import { abrirPostgres, abrirPglite } from './db.js';
import { criarApp } from './app.js';
import { criarPush, chavesVapid } from './push.js';

// Com DATABASE_URL: Postgres (Neon). Sem ele: PGlite local, que aplica as migrações ao abrir.
// Em produção as migrações rodam à parte (npm run migrar), com o usuário dono do banco.
export async function abrirBancoDoAmbiente(config, { dono = false } = {}) {
  if (config.bancoUrl) return abrirPostgres(dono ? config.bancoDonoUrl : config.bancoUrl);
  if (config.producao) throw new Error('Defina DATABASE_URL em produção.');
  fs.mkdirSync(config.dados, { recursive: true });
  return abrirPglite(config.pastaPglite);
}

export async function montarApp(config, opcoes = {}) {
  const db = await abrirBancoDoAmbiente(config);
  const push = criarPush({ db, agora: Date.now, chaves: chavesVapid(config), assunto: config.vapid.assunto });
  return { db, ...criarApp({ db, config, push, ...opcoes }) };
}
