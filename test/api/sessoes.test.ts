// Controle de sessões em outros aparelhos: contagem, revogação com cascata de push e limite de tentativas.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { pushAssinaturas, sessoes } from '../../server/db/schema.js';
import { DURACAO_SESSAO } from '../../server/dominio/contas.js';
import { iniciar, novaConta, type AppTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

async function entrarComo(alvo: AppTeste, email: string) {
  const c = alvo.cliente();
  const r = await c.post('/api/entrar', { email, senha: 'senha-segura' });
  assert.equal(r.status, 200);
  return c;
}

test('conta outras sessões ativas, ignora expiradas, encerra as demais com cascata de push e preserva a atual e outras contas', async () => {
  const lia1 = await novaConta(app, { nome: 'Lia' });
  const caio = await novaConta(app, { nome: 'Caio' });

  // Com apenas este aparelho conectado, outras = 0.
  assert.deepEqual((await lia1.get('/api/sessoes/outras')).dados, { outras: 0 });

  // Mais dois aparelhos entram na mesma conta.
  const lia2 = await entrarComo(app, lia1.email!);
  const lia3 = await entrarComo(app, lia1.email!);

  // Uma sessão já expirada no banco para a mesma conta não deve entrar na contagem.
  await app.db.orm.insert(sessoes).values({
    tokenHash: 'hash-expirada-lia',
    usuarioId: lia1.id!,
    restrita: 0,
    criadaEm: app.relogio.t - DURACAO_SESSAO - 10_000,
    expiraEm: app.relogio.t - 1_000
  });

  // Assinaturas de push no aparelho atual, em outro aparelho da Lia e em outra conta.
  assert.equal((await lia1.post('/api/push/assinatura', {
    endpoint: 'https://push.exemplo/lia-1',
    keys: { p256dh: 'p1', auth: 'a1' }
  })).status, 200);
  assert.equal((await lia2.post('/api/push/assinatura', {
    endpoint: 'https://push.exemplo/lia-2',
    keys: { p256dh: 'p2', auth: 'a2' }
  })).status, 200);
  assert.equal((await caio.post('/api/push/assinatura', {
    endpoint: 'https://push.exemplo/caio-1',
    keys: { p256dh: 'pc', auth: 'ac' }
  })).status, 200);

  const contagem = await lia1.get('/api/sessoes/outras');
  assert.equal(contagem.status, 200);
  assert.deepEqual(contagem.dados, { outras: 2 });

  // Encerra as demais sessões a partir do aparelho 1.
  const del = await lia1.del('/api/sessoes/outras');
  assert.equal(del.status, 200);
  assert.deepEqual(del.dados, { encerradas: 2 });

  // Contagem zera, sessão atual e seu push sobrevivem.
  assert.deepEqual((await lia1.get('/api/sessoes/outras')).dados, { outras: 0 });
  assert.equal((await lia1.get('/api/perfil')).status, 200);

  // Outros aparelhos perdem acesso imediatamente.
  assert.equal((await lia2.get('/api/perfil')).status, 401);
  assert.equal((await lia3.get('/api/perfil')).status, 401);

  // Banco: só resta 1 sessão para Lia (inclusive a expirada foi limpa).
  const sessoesLia = await app.db.orm.select().from(sessoes).where(eq(sessoes.usuarioId, lia1.id!));
  assert.equal(sessoesLia.length, 1);

  // Push do aparelho atual sobreviveu; push do outro aparelho saiu em cascata; push de Caio intacto.
  const pushes = await app.db.orm.select().from(pushAssinaturas);
  const endpoints = pushes.map(p => p.endpoint).sort();
  assert.deepEqual(endpoints, ['https://push.exemplo/caio-1', 'https://push.exemplo/lia-1']);

  // Outra conta não é afetada.
  assert.equal((await caio.get('/api/perfil')).status, 200);

  // Chamar de novo sem outras sessões devolve 0.
  assert.deepEqual((await lia1.del('/api/sessoes/outras')).dados, { encerradas: 0 });
});

test('visitante recebe 401 e sessão restrita recebe 403 nos endpoints de outras sessões', async () => {
  const visitante = app.cliente();
  assert.equal((await visitante.get('/api/sessoes/outras')).status, 401);
  assert.equal((await visitante.del('/api/sessoes/outras')).status, 401);

  const rui = await novaConta(app, { nome: 'Rui' });
  const temp = await app.servicos.contas.gerarSenhaTemporaria(rui.email!);
  const restrita = app.cliente();
  assert.equal((await restrita.post('/api/entrar', { email: rui.email, senha: temp })).status, 200);

  const g = await restrita.get('/api/sessoes/outras');
  assert.equal(g.status, 403);
  assert.equal(g.dados.codigo, 'troca_de_senha_obrigatoria');

  const d = await restrita.del('/api/sessoes/outras');
  assert.equal(d.status, 403);
  assert.equal(d.dados.codigo, 'troca_de_senha_obrigatoria');
});

test('limite de tentativas em DELETE /api/sessoes/outras devolve 429 com Retry-After por conta', async () => {
  const limitado = await iniciar({ limites: { encerrarSessoes: 2 } });
  try {
    const ana = await novaConta(limitado, { nome: 'Ana' });
    const bia = await novaConta(limitado, { nome: 'Bia' });

    assert.equal((await ana.del('/api/sessoes/outras')).status, 200);
    assert.equal((await ana.del('/api/sessoes/outras')).status, 200);

    const bloqueada = await ana.del('/api/sessoes/outras');
    assert.equal(bloqueada.status, 429);
    assert.equal(bloqueada.dados.codigo, 'limite');
    assert.ok(Number(bloqueada.headers.get('retry-after')) >= 1);

    // Limite é por conta: Bia não é bloqueada.
    assert.equal((await bia.del('/api/sessoes/outras')).status, 200);
  } finally {
    await limitado.fechar();
  }
});
