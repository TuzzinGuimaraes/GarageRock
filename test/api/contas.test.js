import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta } from './apoio.js';

let app;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

const dados = (extra = {}) => ({ email: 'lia@exemplo.com', email2: 'lia@exemplo.com', senha: 'senha-segura', nome: 'Lia', instrumentos: ['Guitarra'], maiorIdade: true, ...extra });

test('cadastro exige e-mails iguais, 18+ declarado e ao menos um instrumento', async () => {
  const c = app.cliente();
  assert.equal((await c.post('/api/cadastro', dados({ email2: 'outro@exemplo.com' }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ maiorIdade: false }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ maiorIdade: 'true' }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ instrumentos: [] }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ senha: 'curta' }))).status, 400);
  const r = await c.post('/api/cadastro', dados());
  assert.equal(r.status, 200);
  assert.match(r.dados.codigoRecuperacao, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  assert.equal((await c.get('/api/sessao')).dados.usuario.nome, 'Lia');
  assert.equal((await app.cliente().post('/api/cadastro', dados({ email: 'LIA@exemplo.com', email2: 'lia@exemplo.com' }))).status, 409);
});

test('o servidor guarda só hashes de senha e código', async () => {
  const u = await app.db.um("SELECT * FROM usuarios WHERE email = 'lia@exemplo.com'");
  assert.match(u.senha_hash, /^scrypt\$/);
  assert.equal(u.codigo_hash.length, 64);
  assert.ok(!JSON.stringify(u).includes('senha-segura'));
});

test('entrar e sair com e-mail e senha; cookie HttpOnly', async () => {
  const c = app.cliente();
  assert.equal((await c.post('/api/entrar', { email: 'lia@exemplo.com', senha: 'errada!!' })).status, 400);
  const r = await c.post('/api/entrar', { email: ' Lia@Exemplo.com ', senha: 'senha-segura' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.equal((await c.get('/api/perfil')).status, 200);
  await c.post('/api/sair');
  assert.equal((await c.get('/api/perfil')).status, 401);
});

test('mutações exigem JSON da mesma origem (CSRF)', async () => {
  const c = await novaConta(app);
  assert.equal((await c.post('/api/sair', {}, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await c.post('/api/sair', {}, { headers: { origin: 'https://malicioso.example' } })).status, 403);
});

test('mural público abre sem conta', async () => {
  const r = await app.cliente().get('/api/anuncios');
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados, []);
  const html = await app.cliente().get('/');
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-security-policy'), /default-src 'self'/);
});
