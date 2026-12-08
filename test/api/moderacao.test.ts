import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, type AppTeste, type ClienteTeste } from './apoio.js';

let app: AppTeste, lia: ClienteTeste, rui: ClienteTeste, ana: ClienteTeste, admin: ClienteTeste, trio: any, contatoId: number, msgs: any[];

before(async () => {
  app = await iniciar();
  lia = await novaConta(app, { nome: 'Lia' });
  rui = await novaConta(app, { nome: 'Rui' });
  ana = await novaConta(app, { nome: 'Ana' });
  admin = await novaConta(app, { nome: 'Responsável' });
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, admin.id!));
  trio = await publicar(lia);
  contatoId = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [trio.vagasAbertas[0].id] })).dados.contatoId;
  await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi Rui, bem-vindo' });
  await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Mensagem ofensiva' });
  await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Segredo que não foi anexado' });
  msgs = (await lia.get('/api/conversas/' + contatoId)).dados.eventos.filter((e: any) => e.tipo === 'mensagem');
});
after(() => app.fechar());

test('rotas de moderação recusam quem não é admin, no servidor', async () => {
  for (const c of [lia, rui]) {
    assert.equal((await c.get('/api/admin/denuncias')).status, 403);
    assert.equal((await c.post(`/api/admin/anuncios/${trio.id}/remover`)).status, 403);
    assert.equal((await c.post(`/api/admin/usuarios/${ana.id}/suspender`)).status, 403);
  }
  assert.equal((await app.cliente().get('/api/admin/denuncias')).status, 401);
});

test('denunciar mensagem: admin vê a mensagem, remetente, motivo e só o contexto escolhido', async () => {
  assert.equal((await ana.post('/api/denuncias', { alvoTipo: 'mensagem', alvoId: msgs[1].id, motivo: 'assedio' })).status, 404);
  assert.equal((await lia.post('/api/denuncias', { alvoTipo: 'mensagem', alvoId: msgs[0].id, motivo: 'assedio' })).status, 400);
  const r = await lia.post('/api/denuncias', { alvoTipo: 'mensagem', alvoId: msgs[1].id, motivo: 'assedio', detalhe: 'Me ofendeu', contexto: [msgs[0].id] });
  assert.equal(r.status, 200);
  assert.equal((await lia.post('/api/denuncias', { alvoTipo: 'mensagem', alvoId: msgs[1].id, motivo: 'assedio' })).status, 409);
  const [d] = (await admin.get('/api/admin/denuncias')).dados;
  assert.equal(d.registro.mensagem.texto, 'Mensagem ofensiva');
  assert.equal(d.registro.remetente.nome, 'Rui');
  assert.equal(d.motivo, 'Assédio ou ofensa');
  assert.deepEqual(d.registro.contexto.map((m: any) => m.texto), ['Oi Rui, bem-vindo']);
  assert.ok(!JSON.stringify(d).includes('Segredo'));
  assert.equal((await admin.get('/api/conversas/' + contatoId)).status, 404);
});

test('denúncia isolada não pune; suspensão revoga sessões e tira anúncios do mural', async () => {
  await rui.post('/api/denuncias', { alvoTipo: 'perfil', alvoId: lia.id, motivo: 'menoridade' });
  assert.equal((await lia.get('/api/perfil')).status, 200);
  assert.ok((await app.cliente().get('/api/anuncios')).dados.some((a: any) => a.id === trio.id));
  const fila = (await admin.get('/api/admin/denuncias')).dados;
  assert.equal(fila.find((x: any) => x.alvoTipo === 'perfil').motivo, 'Suspeita de menoridade');
  assert.equal((await admin.post(`/api/admin/usuarios/${lia.id}/suspender`)).status, 200);
  assert.equal((await lia.get('/api/perfil')).status, 401);
  assert.equal((await lia.post('/api/entrar', { email: lia.email, senha: 'senha-segura' })).status, 403);
  assert.ok(!(await app.cliente().get('/api/anuncios')).dados.some((a: any) => a.id === trio.id));
  await admin.post(`/api/admin/usuarios/${lia.id}/reativar`);
  assert.equal((await lia.post('/api/entrar', { email: lia.email, senha: 'senha-segura' })).status, 200);
});

test('admin remove anúncio denunciado e resolve a denúncia', async () => {
  await ana.post('/api/denuncias', { alvoTipo: 'anuncio', alvoId: trio.id, motivo: 'golpe' });
  const d = (await admin.get('/api/admin/denuncias')).dados.find((x: any) => x.alvoTipo === 'anuncio');
  assert.equal((await admin.post(`/api/admin/anuncios/${trio.id}/remover`)).status, 200);
  assert.equal((await app.cliente().get('/api/anuncios/' + trio.id)).status, 404);
  assert.equal((await lia.patch(`/api/anuncios/${trio.id}/vagas/${trio.vagasAbertas[0].id}`, { aberta: true })).status, 400);
  assert.equal((await admin.post(`/api/admin/denuncias/${d.id}/resolver`, { resolucao: 'Anúncio removido' })).status, 200);
  assert.ok((await admin.get('/api/admin/denuncias?estado=resolvida')).dados.some((x: any) => x.id === d.id));
});
