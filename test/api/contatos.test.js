import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioBanda } from './apoio.js';

let app, lia, rui, ana, trio;
const vaga = nome => trio.vagasAbertas.find(v => v.instrumento === nome).id;
const espera = () => app.aguardarPush();

before(async () => { app = await iniciar(); });
after(() => app.fechar());
beforeEach(async () => {
  lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz', 'Bateria'] });
  ana = await novaConta(app, { nome: 'Ana' });
  trio = await publicar(lia);
});

test('interesse sem mensagem: autor recebe aviso de interesse, sem mensagem fictícia', async () => {
  const r = await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz'), vaga('Bateria')] });
  assert.equal(r.status, 200);
  const avisos = (await lia.get('/api/avisos')).dados;
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].tipo, 'interesse');
  assert.equal(avisos[0].resumo, 'Rui demonstrou interesse em Voz e Bateria');
  const conv = (await lia.get('/api/conversas/' + r.dados.contatoId)).dados;
  assert.equal(conv.eventos.filter(e => e.tipo === 'mensagem').length, 0);
  assert.deepEqual(conv.ativos, ['Voz', 'Bateria']);
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).status, 409);
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [] })).status, 400);
  assert.equal((await lia.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).status, 400, 'autor não se interessa no próprio');
});

for (const primeiro of ['autora', 'interessado']) {
  test(`qualquer lado inicia a conversa (${primeiro} primeiro) e cada um recebe só os avisos destinados a si`, async () => {
    const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
    const [a, b] = primeiro === 'autora' ? [lia, rui] : [rui, lia];
    assert.equal((await a.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Olá!' })).status, 200);
    assert.equal((await b.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi, tudo bem?' })).status, 200);
    const msgsA = (await a.get('/api/conversas/' + contatoId)).dados.eventos.filter(e => e.tipo === 'mensagem');
    const msgsB = (await b.get('/api/conversas/' + contatoId)).dados.eventos.filter(e => e.tipo === 'mensagem');
    assert.deepEqual(msgsA.map(m => m.texto), ['Olá!', 'Oi, tudo bem?']);
    assert.deepEqual(msgsB, msgsA, 'os dois veem a mesma conversa');
    const tipos = async c => (await c.get('/api/avisos')).dados.map(n => n.tipo).sort();
    assert.deepEqual(await tipos(lia), primeiro === 'autora' ? ['interesse', 'mensagem'] : ['interesse', 'mensagem']);
    assert.deepEqual(await tipos(rui), ['mensagem']);
    assert.equal((await lia.get('/api/conversas')).dados.length, 1, 'uma conversa por anúncio e par');
  });
}

test('várias vagas, depois outra vaga: mesma conversa', async () => {
  const r1 = await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] });
  const r2 = await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Bateria')] });
  assert.equal(r1.dados.contatoId, r2.dados.contatoId);
});

test('Procuro banda: interesse no anúncio sem escolher vaga, sem ter anúncio próprio', async () => {
  const solo = await publicar(rui, anuncioBanda());
  assert.equal((await ana.post(`/api/anuncios/${solo.id}/interesse`, { vagas: [123] })).status, 400);
  assert.equal((await ana.post(`/api/anuncios/${solo.id}/interesse`, {})).status, 200);
  assert.equal((await rui.get('/api/avisos')).dados[0].resumo, 'Ana demonstrou interesse no seu anúncio');
});

test('retirar interesse não gera aviso e preserva o histórico', async () => {
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi Rui' });
  const antes = (await lia.get('/api/avisos')).dados.length;
  assert.equal((await rui.del(`/api/anuncios/${trio.id}/interesse`)).status, 200);
  assert.equal((await lia.get('/api/avisos')).dados.length, antes);
  const conv = (await rui.get('/api/conversas/' + contatoId)).dados;
  assert.deepEqual(conv.ativos, []);
  assert.ok(conv.eventos.some(e => e.tipo === 'retirada'));
  assert.equal(conv.eventos.filter(e => e.tipo === 'mensagem').length, 1);
  assert.equal((await rui.del(`/api/anuncios/${trio.id}/interesse`)).status, 400);
});

test('terceiros não leem conversa, interessados nem enviam mensagem', async () => {
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  assert.equal((await ana.get('/api/conversas/' + contatoId)).status, 404);
  assert.equal((await ana.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'intrusa' })).status, 404);
  assert.equal((await ana.get(`/api/anuncios/${trio.id}/interessados`)).status, 403);
  assert.equal((await rui.get(`/api/anuncios/${trio.id}/interessados`)).status, 403);
  const lista = (await lia.get(`/api/anuncios/${trio.id}/interessados`)).dados;
  assert.equal(lista[0].usuario.nome, 'Rui');
  assert.equal((await app.cliente().get('/api/conversas/' + contatoId)).status, 401);
});

test('avisos geram push só para quem assinou', async () => {
  await lia.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/lia', keys: { p256dh: 'p', auth: 'a' } });
  app.enviados.length = 0;
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi Rui' });
  await espera();
  assert.equal(app.enviados.length, 1);
  assert.equal(app.enviados[0].titulo, 'Novo interesse');
  assert.equal(app.enviados[0].url, `/conversa/${contatoId}`);
  await lia.del('/api/push/assinatura', { endpoint: 'https://push.exemplo/lia' });
  await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi Lia' });
  await espera();
  assert.equal(app.enviados.length, 1, 'sem assinatura não há push, mas o aviso interno existe');
  assert.equal((await lia.get('/api/avisos')).dados[0].tipo, 'mensagem');
});

test('Não tenho interesse: só quem encerrou reabre; bloqueio impede novos contatos', async () => {
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  assert.equal((await lia.post(`/api/conversas/${contatoId}/encerrar`)).status, 200);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi?' })).status, 409);
  assert.equal((await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi?' })).status, 409);
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Bateria')] })).status, 409);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/reabrir`)).status, 403);
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: true });
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: false });
  assert.equal((await rui.get('/api/conversas/' + contatoId)).dados.encerrado, 'outro', 'reativar o anúncio não desfaz a recusa');
  assert.equal((await lia.post(`/api/conversas/${contatoId}/reabrir`)).status, 200);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'voltei' })).status, 200);

  assert.equal((await lia.post('/api/bloqueios', { usuarioId: rui.id })).status, 200);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi' })).status, 403);
  assert.equal((await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi' })).status, 403);
  const outro = await publicar(lia, { ...trio, tipo: 'musico', vagas: ['Voz'], formacao: [], referencias: [], estilos: ['Rock'] });
  assert.equal((await rui.post(`/api/anuncios/${outro.id}/interesse`, { vagas: [outro.vagasAbertas[0].id] })).status, 403, 'em qualquer anúncio');
  assert.equal((await rui.get('/api/perfis/' + lia.id)).status, 404, 'quem bloqueou some para o bloqueado');
  assert.equal((await lia.del('/api/bloqueios/' + rui.id)).status, 200);
  assert.equal((await rui.post(`/api/anuncios/${outro.id}/interesse`, { vagas: [outro.vagasAbertas[0].id] })).status, 200);
});
