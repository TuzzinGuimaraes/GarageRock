import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.ts';
import { iniciar, novaConta, type AppTeste } from './apoio.ts';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

const dados = (extra: Record<string, unknown> = {}) => ({
  email: 'lia@exemplo.com', email2: 'lia@exemplo.com',
  senha: 'senha-segura', senha2: 'senha-segura',
  nome: 'Lia', instrumentos: ['Guitarra'], maiorIdade: true, ...extra
});

test('cadastro exige e-mails iguais, senhas iguais, 18+ declarado e ao menos um instrumento', async () => {
  const c = app.cliente();
  assert.equal((await c.post('/api/cadastro', dados({ email2: 'outro@exemplo.com' }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ senha2: 'outra-senha' }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ maiorIdade: false }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ maiorIdade: 'true' }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ instrumentos: [] }))).status, 400);
  assert.equal((await c.post('/api/cadastro', dados({ senha: 'curta', senha2: 'curta' }))).status, 400);
  const r = await c.post('/api/cadastro', dados());
  assert.equal(r.status, 200);
  assert.equal(r.dados.codigoRecuperacao, undefined);
  assert.equal((await c.get('/api/sessao')).dados.usuario.nome, 'Lia');
  assert.equal((await app.cliente().post('/api/cadastro', dados({ email: 'LIA@exemplo.com', email2: 'lia@exemplo.com' }))).status, 409);
});

test('o servidor guarda só hash da senha', async () => {
  const [u] = await app.db.orm.select().from(usuarios).where(eq(usuarios.email, 'lia@exemplo.com'));
  assert.match(u.senhaHash!, /^scrypt\$/);
  assert.equal(u.codigoHash, null);
  assert.ok(!JSON.stringify(u).includes('senha-segura'));
});

test('entrar e sair com e-mail e senha; cookie HttpOnly', async () => {
  const c = app.cliente();
  assert.equal((await c.post('/api/entrar', { email: 'lia@exemplo.com', senha: 'errada!!' })).status, 400);
  const r = await c.post('/api/entrar', { email: ' Lia@Exemplo.com ', senha: 'senha-segura' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie')!, /HttpOnly; SameSite=Lax/);
  assert.equal((await c.get('/api/perfil')).status, 200);
  await c.post('/api/sair');
  assert.equal((await c.get('/api/perfil')).status, 401);
});

test('mutações exigem JSON da mesma origem (CSRF)', async () => {
  const c = await novaConta(app);
  assert.equal((await c.post('/api/sair', {}, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await c.post('/api/sair', {}, { headers: { origin: 'https://malicioso.example' } })).status, 403);
});

test('mural público abre sem conta e rotas de recuperação foram removidas', async () => {
  const r = await app.cliente().get('/api/anuncios');
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados, []);
  const html = await app.cliente().get('/');
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-security-policy')!, /default-src 'self'/);
  assert.equal((await app.cliente().get('/api/cidades')).status, 404);
  assert.equal((await app.cliente().post('/api/conta/senha', {})).status, 404);
  assert.equal((await app.cliente().post('/api/conta/codigo', {})).status, 404);
});
