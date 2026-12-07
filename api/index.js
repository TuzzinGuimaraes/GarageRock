// Função da Vercel: atende /api/* e /.well-known/assetlinks.json. Os arquivos de public/ saem direto da CDN.
// A conexão com o banco é aberta na primeira requisição e reaproveitada enquanto a instância vive.
import { waitUntil } from '@vercel/functions';
import { lerConfig } from '../server/config.js';
import { montarApp } from '../server/montar.js';

let pronto;
const app = () => (pronto ??= montarApp(lerConfig(), {
  // O push sai depois da resposta; waitUntil mantém a função viva até ele terminar.
  aoFundo: p => waitUntil(p.catch(e => console.error('tarefa em segundo plano falhou', e)))
}).catch(e => { pronto = undefined; throw e; }));

export default async function handler(req, res) {
  const { atender } = await app();
  return atender(req, res);
}
