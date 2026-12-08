import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioMusico } from './apoio.js';

let app, lia, rui, ana, trio;
const vaga = nome => trio.vagasAbertas.find(v => v.instrumento === nome).id;
const espera = () => app.aguardarPush();

before(async () => { app = await iniciar(); });
after(() => app.fechar());
beforeEach(async () => {
  lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz', 'Bateria'] });
  ana = await novaConta(app, { nome: 'Ana', instrumentos: ['Baixo', 'Teclado'] });
  trio = await publicar(lia);
});

test('candidatura sem mensagem: autor recebe aviso de candidatura, sem mensagem fictícia', async () => {
  const r = await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz'), vaga('Bateria')] });
  assert.equal(r.status, 200);
  const avisos = (await lia.get('/api/avisos')).dados;
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].tipo, 'interesse');
  assert.equal(avisos[0].resumo, 'em Voz e Bateria');
  const conv = (await lia.get('/api/conversas/' + r.dados.contatoId)).dados;
  assert.equal(conv.eventos.filter(e => e.tipo === 'mensagem').length, 0);
  assert.deepEqual(conv.ativos, ['Voz', 'Bateria']);
  assert.equal(conv.estadoCandidatura, 'pendente');
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).status, 409);
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [] })).status, 400);
  assert.equal((await lia.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).status, 400, 'autor não se candidata ao próprio');
});

for (const primeiro of ['autora', 'candidato']) {
  test(`qualquer lado inicia a conversa (${primeiro} primeiro); mensagens não poluem Avisos e contam em Conversas`, async () => {
    const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
    const [a, b] = primeiro === 'autora' ? [lia, rui] : [rui, lia];
    assert.equal((await a.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Olá!' })).status, 200);
    assert.equal((await b.get('/api/avisos/contagem')).dados.conversasNaoLidas, 1);
    assert.equal((await b.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi, tudo bem?' })).status, 200);
    const msgsA = (await a.get('/api/conversas/' + contatoId)).dados.eventos.filter(e => e.tipo === 'mensagem');
    const msgsB = (await b.get('/api/conversas/' + contatoId)).dados.eventos.filter(e => e.tipo === 'mensagem');
    assert.deepEqual(msgsA.map(m => m.texto), ['Olá!', 'Oi, tudo bem?']);
    assert.deepEqual(msgsB, msgsA, 'os dois veem a mesma conversa');
    assert.deepEqual((await lia.get('/api/avisos')).dados.map(n => n.tipo), ['interesse'], 'mensagens não entram em Avisos');
    assert.deepEqual((await rui.get('/api/avisos')).dados, [], 'mensagens não entram em Avisos');
    assert.equal((await a.get('/api/avisos/contagem')).dados.conversasNaoLidas, 1);
    await a.post(`/api/conversas/${contatoId}/lida`, {});
    assert.equal((await a.get('/api/avisos/contagem')).dados.conversasNaoLidas, 0);
    assert.equal((await lia.get('/api/conversas')).dados.length, 1, 'uma conversa por anúncio e par');
  });
}

test('várias vagas, depois outra vaga: mesma conversa', async () => {
  const r1 = await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] });
  const r2 = await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Bateria')] });
  assert.equal(r1.dados.contatoId, r2.dados.contatoId);
});

test('formação em aberto: candidato informa instrumentos oferecidos sem escolher vaga', async () => {
  const jam = await publicar(lia, anuncioMusico({ titulo: 'Jam livre', vagas: [], formacaoAberta: true, formacao: [] }));
  assert.equal((await ana.post(`/api/anuncios/${jam.id}/interesse`, { vagas: [123] })).status, 400);
  const r = await ana.post(`/api/anuncios/${jam.id}/interesse`, { instrumentos: ['Baixo', 'Teclado'] });
  assert.equal(r.status, 200);
  const aviso = (await lia.get('/api/avisos')).dados[0];
  assert.equal(aviso.resumo, 'oferecendo Baixo e Teclado');
  const conv = (await lia.get('/api/conversas/' + r.dados.contatoId)).dados;
  assert.deepEqual(conv.instrumentosOferecidos, ['Baixo', 'Teclado']);
});

test('triagem: aprovar (sem fechar vaga), não selecionar (encerra chat e avisa) e reconsiderar', async () => {
  const c1 = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz'), vaga('Bateria')] })).dados.contatoId;
  const c2 = (await ana.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados.contatoId;

  // Só o autor pode decidir
  assert.equal((await rui.post(`/api/conversas/${c1}/decisao`, { decisao: 'aprovado' })).status, 403);
  assert.equal((await lia.post(`/api/conversas/${c1}/decisao`, { decisao: 'aprovado' })).status, 200);
  assert.equal((await lia.post(`/api/conversas/${c2}/decisao`, { decisao: 'aprovado' })).status, 200, 'múltiplos candidatos podem ser aprovados para a mesma vaga');

  // Vaga continua aberta
  const noMural = (await app.cliente().get('/api/anuncios')).dados.find(a => a.id === trio.id);
  assert.equal(noMural.vagasAbertas.length, 2);

  // Candidato vê estado claro e recebeu aviso
  assert.equal((await rui.get('/api/conversas/' + c1)).dados.estadoCandidatura, 'aprovado');
  const avRui = (await rui.get('/api/avisos')).dados;
  assert.equal(avRui[0].tipo, 'decisao');
  assert.equal(avRui[0].resumo, 'aprovado');

  // Recusar bloqueia novas mensagens e avisa candidato
  assert.equal((await lia.post(`/api/conversas/${c2}/decisao`, { decisao: 'recusado' })).status, 200);
  assert.equal((await ana.get('/api/conversas/' + c2)).dados.estadoCandidatura, 'recusado');
  assert.equal((await ana.post(`/api/conversas/${c2}/mensagens`, { texto: 'oi?' })).status, 409);
  assert.equal((await lia.post(`/api/conversas/${c2}/mensagens`, { texto: 'oi?' })).status, 409);
  assert.equal((await ana.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Bateria')] })).status, 409);
  assert.equal((await ana.get('/api/avisos')).dados[0].resumo, 'recusado');

  // Reconsiderar reabre
  assert.equal((await lia.post(`/api/conversas/${c2}/decisao`, { decisao: 'pendente' })).status, 200);
  assert.equal((await ana.post(`/api/conversas/${c2}/mensagens`, { texto: 'que bom!' })).status, 200);
  assert.equal((await ana.get('/api/avisos')).dados[0].resumo, 'reaberto');
});

test('retirar candidatura preserva histórico e atualiza estado', async () => {
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  await lia.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' });
  await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi Rui' });
  const antes = (await lia.get('/api/avisos')).dados.length;
  assert.equal((await rui.del(`/api/anuncios/${trio.id}/interesse`)).status, 200);
  assert.equal((await lia.get('/api/avisos')).dados.length, antes);
  const conv = (await rui.get('/api/conversas/' + contatoId)).dados;
  assert.deepEqual(conv.ativos, []);
  assert.equal(conv.estadoCandidatura, 'retirado');
  assert.ok(conv.eventos.some(e => e.tipo === 'retirada'));
  assert.equal(conv.eventos.filter(e => e.tipo === 'mensagem').length, 1);
  assert.equal((await rui.del(`/api/anuncios/${trio.id}/interesse`)).status, 400);
});

test('terceiros não leem conversa, candidatos nem enviam mensagem', async () => {
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  assert.equal((await ana.get('/api/conversas/' + contatoId)).status, 404);
  assert.equal((await ana.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'intrusa' })).status, 404);
  assert.equal((await ana.get(`/api/anuncios/${trio.id}/interessados`)).status, 403);
  assert.equal((await rui.get(`/api/anuncios/${trio.id}/interessados`)).status, 403);
  const lista = (await lia.get(`/api/anuncios/${trio.id}/interessados`)).dados;
  assert.equal(lista[0].usuario.nome, 'Rui');
  assert.equal((await app.cliente().get('/api/conversas/' + contatoId)).status, 401);
});

test('push vai para quem assinou (candidatura e mensagem) e GET /api/push/assinatura reflete a sessão', async () => {
  assert.equal((await lia.get('/api/push/assinatura')).dados.ativa, false);
  await lia.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/lia', keys: { p256dh: 'p', auth: 'a' } });
  assert.equal((await lia.get('/api/push/assinatura')).dados.ativa, true);
  app.enviados.length = 0;
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi Lia' });
  await espera();
  assert.equal(app.enviados.length, 2, 'candidatura + mensagem disparam push');
  assert.match(app.enviados[0].titulo, /Nova candidatura/);
  assert.match(app.enviados[1].titulo, /Trio de garagem · Rui/);
  await lia.del('/api/push/assinatura', { endpoint: 'https://push.exemplo/lia' });
  assert.equal((await lia.get('/api/push/assinatura')).dados.ativa, false);
});

test('encerrar contato: só quem encerrou reabre; bloqueio impede novos contatos', async () => {
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] })).dados;
  assert.equal((await lia.post(`/api/conversas/${contatoId}/encerrar`)).status, 200);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi?' })).status, 409);
  assert.equal((await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi?' })).status, 409);
  assert.equal((await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Bateria')] })).status, 409);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/reabrir`)).status, 403);
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: true });
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: false });
  assert.equal((await rui.get('/api/conversas/' + contatoId)).dados.encerrado, 'outro', 'reativar o anúncio não desfaz o encerramento');
  assert.equal((await lia.post(`/api/conversas/${contatoId}/reabrir`)).status, 200);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'voltei' })).status, 200);

  assert.equal((await lia.post('/api/bloqueios', { usuarioId: rui.id })).status, 200);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi' })).status, 403);
  assert.equal((await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'oi' })).status, 403);
  const outro = await publicar(lia, anuncioMusico({ vagas: ['Voz'], formacao: [], referencias: [] }));
  assert.equal((await rui.post(`/api/anuncios/${outro.id}/interesse`, { vagas: [outro.vagasAbertas[0].id] })).status, 403, 'em qualquer anúncio');
  assert.equal((await rui.get('/api/perfis/' + lia.id)).status, 404, 'quem bloqueou some para o bloqueado');
  assert.equal((await lia.del('/api/bloqueios/' + rui.id)).status, 200);
  assert.equal((await rui.post(`/api/anuncios/${outro.id}/interesse`, { vagas: [outro.vagasAbertas[0].id] })).status, 200);
});
