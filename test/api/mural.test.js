import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioMusico, anuncioBanda } from './apoio.js';

let app, lia, rui;
before(async () => {
  app = await iniciar();
  lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz', 'Bateria'] });
});
after(() => app.fechar());

test('publicar exige conta e valida campos e links', async () => {
  assert.equal((await app.cliente().post('/api/anuncios', anuncioMusico())).status, 401);
  assert.equal((await lia.post('/api/anuncios', anuncioMusico({ vagas: [] }))).status, 400);
  assert.equal((await lia.post('/api/anuncios', anuncioMusico({ estilos: ['Inventado'] }))).status, 400);
  assert.equal((await lia.post('/api/anuncios', anuncioMusico({ referencias: [{ tipo: 'referencia', url: 'javascript:alert(1)' }] }))).status, 400);
  assert.equal((await lia.post('/api/anuncios', anuncioMusico({ referencias: [{ tipo: 'outro', url: 'https://x.com' }] }))).status, 400);
  assert.equal((await rui.post('/api/anuncios', anuncioBanda({ oferece: [] }))).status, 400);
});

test('visitante encontra anúncios por cidade, tipo, instrumento e estilo, mais recentes primeiro', async () => {
  const trio = await publicar(lia);
  app.avancar(0.1);
  const solo = await publicar(rui, anuncioBanda());
  app.avancar(0.1);
  const jam = await publicar(lia, anuncioMusico({ titulo: 'Jam de jazz', estilos: ['Jazz'], vagas: [], formacaoAberta: true, formacao: [] }));
  const visitante = app.cliente();
  const ids = async q => (await visitante.get('/api/anuncios' + q)).dados.map(a => a.id);
  assert.deepEqual(await ids(''), [jam.id, solo.id, trio.id]);
  assert.deepEqual(await ids('?cidade=recife'), [jam.id, trio.id]);
  assert.deepEqual(await ids('?cidade=OLINDA'), [solo.id]);
  assert.deepEqual(await ids('?tipo=banda'), [solo.id]);
  assert.deepEqual(await ids('?instrumento=Bateria'), [jam.id, solo.id, trio.id]); // formação em aberto aceita qualquer instrumento
  assert.deepEqual(await ids('?instrumento=Voz&tipo=musico'), [jam.id, trio.id]);
  assert.deepEqual(await ids('?estilo=Rock'), [trio.id]);
  assert.deepEqual((await visitante.get('/api/cidades')).dados, ['Olinda', 'Recife']);
});

test('detalhe público mostra formação e vagas; perfis só com conta', async () => {
  const [a] = (await app.cliente().get('/api/anuncios?estilo=Rock')).dados;
  assert.deepEqual(a.vagasAbertas.map(x => x.instrumento), ['Voz', 'Bateria']);
  assert.deepEqual(a.jaTem, ['Guitarra', 'Baixo']);
  const d = (await app.cliente().get('/api/anuncios/' + a.id)).dados;
  assert.equal(d.autor.nome, 'Lia');
  assert.equal(d.autor.instrumentos, undefined);
  assert.equal(d.referencias[0].tipo, 'gravacao');
  assert.equal(d.vagas, undefined, 'visitante não vê a gestão de vagas');
  assert.deepEqual((await rui.get('/api/anuncios/' + a.id)).dados.autor.instrumentos, ['Guitarra']);
});

test('o perfil de quem busca não esconde oportunidades', async () => {
  const todos = (await app.cliente().get('/api/anuncios')).dados.length;
  assert.equal((await rui.get('/api/anuncios')).dados.length, todos);
});

test('só o autor edita, e a edição vale para o mural', async () => {
  const [a] = (await app.cliente().get('/api/anuncios?estilo=Rock')).dados;
  const novo = { ...anuncioMusico(), titulo: 'Trio de garagem (novo)' };
  assert.equal((await rui.put('/api/anuncios/' + a.id, novo)).status, 403);
  assert.equal((await lia.put('/api/anuncios/' + a.id, novo)).status, 200);
  assert.equal((await app.cliente().get('/api/anuncios/' + a.id)).dados.titulo, 'Trio de garagem (novo)');
});
