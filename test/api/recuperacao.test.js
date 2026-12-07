import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta } from './apoio.js';

let app, rui, admin;

before(async () => {
  app = await iniciar();
  rui = await novaConta(app, { nome: 'Rui' });
  admin = await novaConta(app, { nome: 'Responsável' });
  await app.db.executar("UPDATE usuarios SET papel = 'admin' WHERE id = ?", admin.id);
});
after(() => app.fechar());

test('sem o código não há redefinição', async () => {
  assert.equal((await admin.post('/api/admin/recuperacao', { email: rui.email, codigo: 'AAAA-BBBB-CCCC-DDDD' })).status, 400);
  assert.equal((await admin.post('/api/admin/recuperacao', { email: 'ninguem@x.com', codigo: rui.codigo })).status, 400);
});

test('substituir o código na sessão exige a senha atual', async () => {
  assert.equal((await rui.post('/api/conta/codigo', { senhaAtual: 'errada!!!' })).status, 400);
  const r = await rui.post('/api/conta/codigo', { senhaAtual: 'senha-segura' });
  assert.equal(r.status, 200);
  assert.notEqual(r.dados.codigoRecuperacao, rui.codigo);
  assert.equal((await admin.post('/api/admin/recuperacao', { email: rui.email, codigo: rui.codigo })).status, 400, 'o antigo deixa de valer');
  rui.codigo = r.dados.codigoRecuperacao;
});

test('senha temporária: 30 min, uso único, revoga sessões e só permite definir nova senha', async () => {
  const outroAparelho = app.cliente();
  await outroAparelho.post('/api/entrar', { email: rui.email, senha: 'senha-segura' });
  const r = await admin.post('/api/admin/recuperacao', { email: rui.email, codigo: rui.codigo.toLowerCase().replaceAll('-', ' ') });
  assert.equal(r.status, 200);
  const { senhaTemporaria, expiraEm } = r.dados;
  assert.equal(expiraEm - app.relogio.t, 30 * 60_000);
  assert.equal((await rui.get('/api/perfil')).status, 401, 'sessões anteriores revogadas');
  assert.equal((await outroAparelho.get('/api/perfil')).status, 401);
  assert.equal((await rui.post('/api/entrar', { email: rui.email, senha: 'senha-segura' })).status, 400, 'senha antiga não vale mais');

  const c = app.cliente();
  const e = await c.post('/api/entrar', { email: rui.email, senha: senhaTemporaria });
  assert.equal(e.status, 200);
  assert.equal(e.dados.restrita, true);
  assert.equal((await c.get('/api/perfil')).status, 403);
  assert.equal((await c.get('/api/perfil')).dados.codigo, 'trocar-senha');
  assert.equal((await c.get('/api/conversas')).status, 403);
  assert.equal((await app.cliente().post('/api/entrar', { email: rui.email, senha: senhaTemporaria })).status, 400, 'uso único');
  const n = await c.post('/api/senha/nova', { senha: 'nova-senha-123' });
  assert.equal(n.status, 200);
  assert.match(n.headers.get('set-cookie'), /Max-Age=5184000/, 'cookie renovado para o prazo normal');
  assert.equal((await admin.post('/api/admin/recuperacao', { email: rui.email, codigo: rui.codigo })).status, 400, 'código usado foi invalidado');
  assert.match(n.dados.codigoRecuperacao, /^[A-Z2-9-]{19}$/);
  assert.equal((await c.get('/api/perfil')).status, 200);
  assert.equal((await app.cliente().post('/api/entrar', { email: rui.email, senha: 'nova-senha-123' })).status, 200);
  assert.equal((await admin.post('/api/admin/recuperacao', { email: rui.email, codigo: n.dados.codigoRecuperacao })).status, 200, 'novo código vale');
});

test('a senha temporária expira em 30 minutos', async () => {
  const conta = await novaConta(app, { nome: 'Bia' });
  const { senhaTemporaria } = (await admin.post('/api/admin/recuperacao', { email: conta.email, codigo: conta.codigo })).dados;
  app.relogio.t += 31 * 60_000;
  assert.equal((await app.cliente().post('/api/entrar', { email: conta.email, senha: senhaTemporaria })).status, 400);
  const outra = await admin.post('/api/admin/recuperacao', { email: conta.email, codigo: conta.codigo });
  assert.equal(outra.status, 200, 'sem uso, o mesmo código permite pedir outra senha temporária');
  assert.equal((await app.cliente().post('/api/entrar', { email: conta.email, senha: outra.dados.senhaTemporaria })).status, 200);
});

test('canal de suporte público e assetlinks para o APK', async () => {
  assert.equal((await app.cliente().get('/api/distribuicao')).status, 200);
  const links = (await app.cliente().get('/.well-known/assetlinks.json')).dados;
  assert.equal(links[0].target.package_name, 'br.app.garagerock.twa');
});
