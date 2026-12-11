import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { asc, eq } from 'drizzle-orm';
import { pushAssinaturas, usuarios } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, anuncioMusico, type AppTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

function bruto(linha: string): Promise<string> {
  const { port } = new URL(app.base);
  return new Promise(resolve => {
    const s = net.connect(Number(port), '127.0.0.1', () => s.write(`${linha}\r\nHost: x\r\nConnection: close\r\n\r\n`));
    let r = ''; s.on('data', d => { r += String(d); }); s.on('end', () => resolve(r)); s.on('error', () => resolve(r));
  });
}

test('endereços malformados recebem 4xx e o servidor continua de pé', async () => {
  assert.match(await bruto('GET //[ HTTP/1.1'), /^HTTP\/1\.1 400/);
  assert.match(await bruto('GET /%E0%A4%A HTTP/1.1'), /^HTTP\/1\.1 400/);
  assert.equal((await app.cliente().get('/api/anuncios')).status, 200);
});

test('/api/ping e assetlinks respondem sem sessão', async () => {
  const r = await app.cliente().get('/api/ping');
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados, { ok: true, banco: true });
  const links = (await app.cliente().get('/.well-known/assetlinks.json')).dados;
  assert.equal(links[0].target.package_name, 'br.app.garagerock.twa');
});

test('Origin nula e corpo que não é objeto são recusados sem erro 500', async () => {
  const c = app.cliente();
  assert.equal((await c.post('/api/entrar', { email: 'x' }, { headers: { origin: 'null' } })).status, 403);
  const r = await fetch(app.base + '/api/cadastro', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'null' });
  assert.equal(r.status, 400);
});

test('notificações saem com a sessão: sair e suspensão encerram o push do aparelho', async () => {
  const lia = await novaConta(app, { nome: 'Lia' });
  const rui = await novaConta(app, { nome: 'Rui' });
  const admin = await novaConta(app, { nome: 'Admin' });
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, admin.id!));
  const trio = await publicar(lia, anuncioMusico());
  const outroAparelho = app.cliente();
  await outroAparelho.post('/api/entrar', { email: lia.email, senha: 'senha-segura' });
  await outroAparelho.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/outro', keys: { p256dh: 'p', auth: 'a' } });
  await lia.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/atual', keys: { p256dh: 'p', auth: 'a' } });
  const endpoints = async () => (await app.db.orm.select({ endpoint: pushAssinaturas.endpoint }).from(pushAssinaturas).orderBy(asc(pushAssinaturas.id))).map(x => x.endpoint);
  await outroAparelho.post('/api/sair');
  assert.deepEqual(await endpoints(), ['https://push.exemplo/atual']);
  app.enviados.length = 0;
  await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [trio.vagasAbertas[0].id] });
  await app.aguardarPush();
  assert.deepEqual(app.enviados.map(e => e.endpoint), ['https://push.exemplo/atual']);
  await admin.post(`/api/admin/usuarios/${lia.id}/suspender`);
  assert.deepEqual(await endpoints(), []);
});
