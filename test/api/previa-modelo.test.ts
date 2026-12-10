// Modelo do index.html para a prévia: sem `dist/` (caso da função na Vercel), vem do /index.html estático do próprio deploy.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { lerModeloDoApp } from '../../server/previa/pagina.js';

let respostas = 0;
let status = 200;
const servidor = http.createServer((req, res) => {
  respostas++;
  if (req.url !== '/index.html' || status !== 200) { res.writeHead(status === 200 ? 404 : status); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end('<!doctype html><html><head><meta charset="utf-8" /></head><body><div id="root"></div><script src="/assets/index-abc.js"></script></body></html>');
});
await new Promise<void>(r => servidor.listen(0, '127.0.0.1', () => r()));
const origem = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
after(() => servidor.close());

test('sem dist/, um deploy que responde mal dá o modelo mínimo, que leva ao app', async () => {
  status = 500;
  const html = await lerModeloDoApp('/caminho/que/nao/existe', origem);
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(html, /Abrir o Garage Rock/);
});

test('sem dist/, o modelo vem do /index.html do deploy e fica na memória', async () => {
  status = 200;
  const antes = respostas;
  const html = await lerModeloDoApp('/caminho/que/nao/existe', origem);
  assert.match(html, /assets\/index-abc\.js/);
  assert.equal(respostas, antes + 1);
  await lerModeloDoApp('/caminho/que/nao/existe', origem);
  assert.equal(respostas, antes + 1);
});

test('com dist/, o index.html é lido do disco uma vez e fica na memória, como o do deploy', async () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'gr-modelo-'));
  after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const arquivo = path.join(pasta, 'index.html');
  fs.writeFileSync(arquivo, '<!doctype html><html><head></head><body><div id="root"></div><script src="/assets/index-v1.js"></script></body></html>');
  const antes = respostas;
  assert.match(await lerModeloDoApp(pasta, origem), /index-v1\.js/);
  fs.writeFileSync(arquivo, '<!doctype html><html><head></head><body><div id="root"></div><script src="/assets/index-v2.js"></script></body></html>');
  assert.match(await lerModeloDoApp(pasta, origem), /index-v1\.js/, 'a segunda leitura não vai ao disco');
  assert.equal(respostas, antes, 'nem ao deploy');
});
