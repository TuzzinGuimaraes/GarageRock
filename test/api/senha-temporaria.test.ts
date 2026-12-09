// Recuperação de acesso: Senha temporária gerada pelo Admin (ADR 0008).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { sessoes, pushAssinaturas } from '../../server/db/schema.js';
import { iniciar, novaConta, type AppTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

const MINUTO = 60_000;

async function entrarComTemporaria(email: string, senha: string) {
  const c = app.cliente();
  const r = await c.post('/api/entrar', { email, senha });
  return { c, r };
}

test('gerar e entrar: a Senha temporária abre uma sessão restrita que só define a senha nova', async () => {
  const lia = await novaConta(app);
  const temp = await app.servicos.contas.gerarSenhaTemporaria(lia.email!);
  assert.match(temp, /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){2}$/);

  const { c, r } = await entrarComTemporaria(lia.email!, temp);
  assert.equal(r.status, 200);
  assert.equal((await c.get('/api/sessao')).dados.trocaDeSenhaObrigatoria, true);

  for (const rota of ['/api/perfil', '/api/meus-anuncios', '/api/anuncios/1', '/api/avisos/contagem']) {
    const bloqueada = await c.get(rota);
    assert.equal(bloqueada.status, 403, rota);
    assert.equal(bloqueada.dados.codigo, 'troca_de_senha_obrigatoria', rota);
  }
  assert.equal((await c.post('/api/anuncios', {})).dados.codigo, 'troca_de_senha_obrigatoria');

  assert.equal((await c.post('/api/senha-nova', { senha: 'curta', senha2: 'curta' })).status, 400);
  assert.equal((await c.post('/api/senha-nova', { senha: 'senha-nova-1', senha2: 'outra-coisa' })).status, 400);
  assert.equal((await c.get('/api/perfil')).status, 403);

  assert.equal((await c.post('/api/senha-nova', { senha: 'senha-nova-1', senha2: 'senha-nova-1' })).status, 200);
  const sessao = await c.get('/api/sessao');
  assert.equal(sessao.dados.trocaDeSenhaObrigatoria, false);
  assert.equal((await c.get('/api/perfil')).status, 200);

  // senha antiga e temporária deixam de valer; a nova vale
  assert.equal((await app.cliente().post('/api/entrar', { email: lia.email, senha: 'senha-segura' })).status, 400);
  assert.equal((await entrarComTemporaria(lia.email!, temp)).r.status, 400);
  assert.equal((await app.cliente().post('/api/entrar', { email: lia.email, senha: 'senha-nova-1' })).status, 200);
});

test('a Senha temporária vale uma vez só', async () => {
  const rui = await novaConta(app);
  const temp = await app.servicos.contas.gerarSenhaTemporaria(rui.email!);
  assert.equal((await entrarComTemporaria(rui.email!, temp)).r.status, 200);
  const segunda = await entrarComTemporaria(rui.email!, temp);
  assert.equal(segunda.r.status, 400);
  assert.equal(segunda.r.dados.codigo, 'credenciais');
});

test('a Senha temporária expira em 30 minutos', async () => {
  const bia = await novaConta(app);
  const temp = await app.servicos.contas.gerarSenhaTemporaria(bia.email!);
  app.relogio.t += 30 * MINUTO + 1;
  assert.equal((await entrarComTemporaria(bia.email!, temp)).r.status, 400);

  const nova = await app.servicos.contas.gerarSenhaTemporaria(bia.email!);
  app.relogio.t += 29 * MINUTO;
  assert.equal((await entrarComTemporaria(bia.email!, nova)).r.status, 200);
});

test('gerar encerra as sessões e as assinaturas de push da conta', async () => {
  const caio = await novaConta(app);
  await caio.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/caio', keys: { p256dh: 'a', auth: 'b' } });
  assert.equal((await caio.get('/api/perfil')).status, 200);
  assert.equal((await app.db.orm.select().from(pushAssinaturas)).filter(p => p.endpoint === 'https://push.exemplo/caio').length, 1);

  await app.servicos.contas.gerarSenhaTemporaria(caio.email!);
  assert.equal((await caio.get('/api/perfil')).status, 401);
  assert.equal((await app.db.orm.select().from(sessoes).where(eq(sessoes.usuarioId, caio.id!))).length, 0);
  assert.equal((await app.db.orm.select().from(pushAssinaturas)).filter(p => p.endpoint === 'https://push.exemplo/caio').length, 0);
});

test('senha errada continua errada, e a senha normal segue valendo com temporária pendente', async () => {
  const eva = await novaConta(app);
  const temp = await app.servicos.contas.gerarSenhaTemporaria(eva.email!);
  assert.equal((await entrarComTemporaria(eva.email!, 'ZZZZ-ZZZZ-ZZZZ')).r.status, 400);
  const normal = await entrarComTemporaria(eva.email!, 'senha-segura');
  assert.equal(normal.r.status, 200);
  assert.equal((await normal.c.get('/api/sessao')).dados.trocaDeSenhaObrigatoria, false);
  assert.equal((await entrarComTemporaria(eva.email!, temp)).r.status, 200);
});

test('só sessão restrita define a senha nova', async () => {
  const gil = await novaConta(app);
  assert.equal((await gil.post('/api/senha-nova', { senha: 'senha-nova-1', senha2: 'senha-nova-1' })).status, 403);
  assert.equal((await app.cliente().post('/api/senha-nova', { senha: 'senha-nova-1', senha2: 'senha-nova-1' })).status, 401);
});

test('conta inexistente ou suspensa não ganha Senha temporária', async () => {
  await assert.rejects(app.servicos.contas.gerarSenhaTemporaria('ninguem@exemplo.com'), /Conta não encontrada/);
  const hana = await novaConta(app);
  await app.db.executarSqlBruto(`UPDATE usuarios SET suspenso_em = 1 WHERE id = ${hana.id}`);
  await assert.rejects(app.servicos.contas.gerarSenhaTemporaria(hana.email!), /suspensa/);
});

test('o contato de suporte é público', async () => {
  const r = await app.cliente().get('/api/suporte');
  assert.equal(r.status, 200);
  assert.equal(typeof r.dados.email, 'string');
});
