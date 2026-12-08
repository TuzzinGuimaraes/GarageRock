// Monta banco + push + app Hono a partir do ambiente.
import fs from 'node:fs';
import { abrirPostgres, abrirPglite } from './db/index.js';
import { criarApp, type OpcoesApp } from './app.js';
import { criarPush, chavesVapid } from './push.js';
import type { Config } from './config.js';

export async function abrirBancoDoAmbiente(config: Config, { dono = false } = {}) {
  if (config.bancoUrl) return abrirPostgres(dono ? config.bancoDonoUrl : config.bancoUrl);
  if (config.producao) throw new Error('Defina DATABASE_URL em produção.');
  fs.mkdirSync(config.dados, { recursive: true });
  return abrirPglite(config.pastaPglite);
}

export async function montarApp(config: Config, opcoes: Partial<OpcoesApp> = {}) {
  const db = await abrirBancoDoAmbiente(config);
  const push = criarPush({ db, agora: Date.now, chaves: chavesVapid(config), assunto: config.vapid.assunto });
  return { db, ...criarApp({ db, config, push, ...opcoes }) };
}
