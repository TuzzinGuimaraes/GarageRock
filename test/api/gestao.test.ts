import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, type AppTeste, type ClienteTeste } from './apoio.ts';

let app: AppTeste, lia: ClienteTeste, rui: ClienteTeste, trio: any, contatoId: number;
const id = (n: string) => trio.vagasAbertas.find((v: any) => v.instrumento === n).id;
const noMural = async () => (await app.cliente().get('/api/anuncios')).dados.some((a: any) => a.id === trio.id);
const vagasNoMural = async () => (await app.cliente().get('/api/anuncios')).dados.find((a: any) => a.id === trio.id)?.vagasAbertas.map((v: any) => v.instrumento);

before(async () => {
  app = await iniciar();
  lia = await novaConta(app, { nome: 'Lia' });
  rui = await novaConta(app, { nome: 'Rui' });
  trio = await publicar(lia);
  contatoId = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [id('Voz'), id('Bateria')] })).dados.contatoId;
  await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Posso levar as baquetas?' });
});
after(() => app.fechar());

test('só o autor fecha vagas', async () => {
  assert.equal((await rui.patch(`/api/anuncios/${trio.id}/vagas/${id('Voz')}`, { aberta: false })).status, 403);
});

test('fechar uma de duas: o anúncio continua só com a outra; o interesse naquela vaga acaba', async () => {
  assert.equal((await lia.patch(`/api/anuncios/${trio.id}/vagas/${id('Voz')}`, { aberta: false })).status, 200);
  assert.deepEqual(await vagasNoMural(), ['Bateria']);
  assert.deepEqual((await rui.get('/api/conversas/' + contatoId)).dados.ativos, ['Bateria']);
});

test('fechar a última tira do mural; a conversa continua e candidato vê estado vaga-fechada', async () => {
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${id('Bateria')}`, { aberta: false });
  assert.equal(await noMural(), false);
  const conv = (await rui.get('/api/conversas/' + contatoId)).dados;
  assert.equal(conv.eventos.filter((e: any) => e.tipo === 'mensagem').length, 1);
  assert.equal(conv.estadoCandidatura, 'vaga-fechada');
  assert.equal((await rui.get('/api/anuncios/' + trio.id)).status, 200);
  assert.equal((await app.cliente().get('/api/anuncios/' + trio.id)).status, 404);
  assert.equal((await lia.get('/api/meus-anuncios')).dados[0].estado, 'sem-vagas');
});

test('reabrir volta ao mural sem republicar, sem aviso e sem reativar o interesse antigo', async () => {
  const avisosAntes = (await lia.get('/api/avisos')).dados.length;
  const publicadoEm = (await lia.get('/api/meus-anuncios')).dados[0].publicadoEm;
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${id('Voz')}`, { aberta: true });
  assert.deepEqual(await vagasNoMural(), ['Voz']);
  assert.equal((await lia.get('/api/meus-anuncios')).dados[0].publicadoEm, publicadoEm);
  assert.equal((await lia.get('/api/avisos')).dados.length, avisosAntes);
  assert.equal((await rui.get('/api/avisos')).dados.length, 0);
  assert.deepEqual((await rui.get('/api/conversas/' + contatoId)).dados.ativos, []);
  const novo = await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [id('Voz')] });
  assert.equal(novo.dados.contatoId, contatoId);
  assert.equal((await lia.get('/api/avisos')).dados.length, avisosAntes + 1);
});

test('pausar e retomar não reabrem vagas fechadas', async () => {
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: true });
  assert.equal(await noMural(), false);
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [id('Voz')] })).status, 400);
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: false });
  assert.deepEqual(await vagasNoMural(), ['Voz']);
});

test('30 dias sem atualizar pedem confirmação; pausado não pede; sem ela em 7 dias sai do mural até reativar', async () => {
  app.avancar(29);
  assert.equal((await lia.get('/api/meus-anuncios')).dados[0].confirmar, false);
  app.avancar(1.5);
  const meu = (await lia.get('/api/meus-anuncios')).dados[0];
  assert.equal(meu.confirmar, true);
  assert.equal(meu.estado, 'no-mural');
  assert.equal(await noMural(), true);
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: true });
  assert.equal((await lia.get('/api/meus-anuncios')).dados[0].confirmar, false);
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: false });
  app.avancar(7);
  assert.equal((await lia.get('/api/meus-anuncios')).dados[0].estado, 'expirado');
  assert.equal(await noMural(), false);
  assert.equal((await rui.get('/api/conversas/' + contatoId)).status, 200);
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/confirmar`)).status, 403);
  await lia.post(`/api/anuncios/${trio.id}/confirmar`);
  const depois = (await lia.get('/api/meus-anuncios')).dados[0];
  assert.equal(depois.estado, 'no-mural');
  assert.equal(depois.confirmar, false);
  assert.equal(await noMural(), true);
});
