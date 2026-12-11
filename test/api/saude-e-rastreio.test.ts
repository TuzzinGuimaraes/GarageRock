// Saúde da API (/api/ping com checagem real do banco) e rastreio por X-Request-Id.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { abrirPglite } from '../../server/db/index.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';
import { cliente, iniciar } from './apoio.js';

test('toda resposta da API devolve X-Request-Id único, inclusive em erros 4xx e 404', async () => {
  const app = await iniciar();
  try {
    const c = app.cliente();
    const r1 = await c.get('/api/ping');
    const r2 = await c.get('/api/ping');
    const r404 = await c.get('/api/rota-que-nao-existe');
    const r401 = await c.get('/api/perfil');

    assert.equal(r1.status, 200);
    assert.deepEqual(r1.dados, { ok: true, banco: true });
    const id1 = r1.headers.get('x-request-id');
    const id2 = r2.headers.get('x-request-id');
    const id404 = r404.headers.get('x-request-id');
    const id401 = r401.headers.get('x-request-id');

    assert.ok(id1 && id1.length >= 8, 'esperava X-Request-Id em r1');
    assert.ok(id2 && id2.length >= 8, 'esperava X-Request-Id em r2');
    assert.notEqual(id1, id2);
    assert.ok(id404 && id404.length >= 8, 'esperava X-Request-Id em 404');
    assert.ok(id401 && id401.length >= 8, 'esperava X-Request-Id em 401');

    // Respostas construídas com `new Response(...)` também devem carregar X-Request-Id.
    const rImg = await fetch(app.base + '/api/anuncios/9999/imagem.png');
    assert.equal(rImg.status, 200);
    assert.ok(rImg.headers.get('x-request-id'), 'esperava X-Request-Id na imagem da Prévia');
  } finally {
    await app.fechar();
  }
});

test('/api/ping devolve 503 quando a consulta ao banco falha', async () => {
  const db = await abrirPglite();
  const push = criarPush({
    db,
    agora: Date.now,
    chaves: { publicKey: 'k', privateKey: 'x' },
    assunto: 'mailto:t@t',
    enviar: () => Promise.resolve()
  });
  const { servidor } = criarApp({ db, config: lerConfig({}), push });
  await new Promise<void>(r => servidor.listen(0, '127.0.0.1', () => r()));
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  try {
    // Fecha o PGlite para simular indisponibilidade real do banco.
    await db.fechar();
    const r = await cliente(base).get('/api/ping');
    assert.equal(r.status, 503);
    assert.deepEqual(r.dados, { ok: false, banco: false });
    assert.ok(r.headers.get('x-request-id'));
  } finally {
    await new Promise<void>(r => servidor.close(() => r()));
  }
});
