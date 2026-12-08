// Monta banco + push + app Hono a partir do ambiente.
import fs from 'node:fs';
import { abrirPostgres, abrirPglite } from './db/index.ts';
import { criarApp, type OpcoesApp } from './app.ts';
import { criarPush, chavesVapid } from './push.ts';
import type { Config } from './config.ts';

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
