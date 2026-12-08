// Função da Vercel (Node 24 + Hono): atende /api/* e /.well-known/assetlinks.json.
// Os arquivos estáticos de dist/ saem direto da CDN da Vercel.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { waitUntil } from '@vercel/functions';
import { lerConfig } from '../server/config.ts';
import { montarApp } from '../server/montar.ts';

let pronto: ReturnType<typeof montarApp> | undefined;

const app = () => (pronto ??= montarApp(lerConfig(), {
  aoFundo: p => waitUntil(p.catch(e => console.error('tarefa em segundo plano falhou', e)))
}).catch(e => { pronto = undefined; throw e; }));

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const { atender } = await app();
  return atender(req, res);
}
