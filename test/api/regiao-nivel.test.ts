import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { anuncios } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, anuncioMusico, type AppTeste, type ClienteTeste } from './apoio.js';

let app: AppTeste, lia: ClienteTeste, rui: ClienteTeste, ana: ClienteTeste;
before(async () => {
  app = await iniciar();
  lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz'] });
  ana = await novaConta(app, { nome: 'Ana', instrumentos: ['Baixo'] });
});
after(() => app.fechar());

const ids = async (c: ClienteTeste, q = '') => (await c.get('/api/anuncios' + q)).dados.map((a: any) => a.id);

test('Região e Nível do perfil começam vazios, são gravados, lidos na sessão e no perfil, e podem ser limpos', async () => {
  assert.equal((await ana.get('/api/sessao')).dados.usuario.regiao, null);
  assert.equal((await ana.get('/api/perfil')).dados.nivel, null);

  const r = await ana.put('/api/perfil/localizacao', { regiao: 'Ceilândia', nivel: 'Iniciante' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados, { regiao: 'Ceilândia', nivel: 'Iniciante', alertaVagas: false });
  assert.equal((await ana.get('/api/sessao')).dados.usuario.regiao, 'Ceilândia');
  assert.equal((await ana.get('/api/sessao')).dados.usuario.nivel, 'Iniciante');
  assert.equal((await ana.get('/api/perfil')).dados.regiao, 'Ceilândia');

  // mandar só um campo não mexe no outro, e editar o resto do perfil não apaga nada
  await ana.put('/api/perfil/localizacao', { nivel: 'Experiente' });
  await ana.put('/api/perfil', { nome: 'Ana', instrumentos: ['Baixo'] });
  assert.deepEqual((await ana.get('/api/perfil')).dados, { ...(await ana.get('/api/perfil')).dados, regiao: 'Ceilândia', nivel: 'Experiente' });

  const limpa = await ana.put('/api/perfil/localizacao', { regiao: null });
  assert.deepEqual(limpa.dados, { regiao: null, nivel: 'Experiente', alertaVagas: false });
});

test('Região ou Nível fora da lista dão 400, e sem conta dá 401', async () => {
  assert.equal((await rui.put('/api/perfil/localizacao', { regiao: 'Asa Norte' })).status, 400);
  assert.equal((await rui.put('/api/perfil/localizacao', { regiao: 'ceilândia' })).status, 400);
  assert.equal((await rui.put('/api/perfil/localizacao', { nivel: 'Qualquer nível' })).status, 400);
  assert.equal((await rui.put('/api/perfil/localizacao', { nivel: 'Mestre' })).status, 400);
  assert.equal((await rui.get('/api/perfil')).dados.regiao, null);
  assert.equal((await app.cliente().put('/api/perfil/localizacao', { regiao: 'Gama' })).status, 401);
});

test('o Anúncio grava a Região da Banda e o Nível de cada Vaga, e a cidade vai como Brasília', async () => {
  const b = await publicar(lia, anuncioMusico({
    regiao: 'Taguatinga',
    vagas: [{ instrumento: 'Voz', nivel: 'Iniciante' }, 'Bateria', { instrumento: 'Teclado' }]
  }));
  assert.equal(b.regiao, 'Taguatinga');
  assert.deepEqual(b.vagasAbertas.map((v: any) => [v.instrumento, v.nivel]), [
    ['Voz', 'Iniciante'], ['Bateria', 'Qualquer nível'], ['Teclado', 'Qualquer nível']
  ]);
  const [linha] = await app.db.orm.select().from(anuncios).where(eq(anuncios.id, b.id));
  assert.equal(linha.cidade, 'Brasília');
  assert.equal((await app.cliente().get('/api/anuncios')).dados[0].regiao, 'Taguatinga');
  assert.equal(b.cidade, undefined);
});

test('Região e Nível da Anúncio e da Vaga só aceitam a lista fechada', async () => {
  assert.equal((await lia.post('/api/anuncios', anuncioMusico({ regiao: 'Asa Norte' }))).status, 400);
  assert.equal((await lia.post('/api/anuncios', anuncioMusico({ vagas: [{ instrumento: 'Voz', nivel: 'Mestre' }] }))).status, 400);
  assert.equal((await lia.post('/api/anuncios', anuncioMusico({ vagas: [{ instrumento: 'Kazoo' }] }))).status, 400);
});

test('editar a Banda muda a Região; adicionar Vaga aceita Nível; Nível ruim dá 400', async () => {
  const b = await publicar(lia, anuncioMusico({ titulo: 'Banda de edição', regiao: 'Gama' }));
  const novo = { ...anuncioMusico({ titulo: 'Banda de edição' }), regiao: 'Guará' };
  assert.equal((await lia.put('/api/anuncios/' + b.id, novo)).status, 200);
  assert.equal((await app.cliente().get('/api/anuncios/' + b.id)).dados.regiao, 'Guará');
  assert.equal((await lia.put('/api/anuncios/' + b.id, { ...novo, regiao: 'Marte' })).status, 400);

  assert.equal((await lia.post(`/api/anuncios/${b.id}/vagas`, { instrumento: 'Baixo', nivel: 'Experiente' })).status, 200);
  assert.equal((await lia.post(`/api/anuncios/${b.id}/vagas`, { instrumento: 'Piano' })).status, 200);
  assert.equal((await lia.post(`/api/anuncios/${b.id}/vagas`, { instrumento: 'Piano', nivel: 'Lenda' })).status, 400);
  const vagas = (await lia.get('/api/anuncios/' + b.id)).dados.vagas;
  assert.deepEqual(vagas.slice(-2).map((v: any) => [v.instrumento, v.nivel]), [['Baixo', 'Experiente'], ['Piano', 'Qualquer nível']]);
});

test('o Mural põe a mesma Região primeiro, sem tirar nenhum Anúncio nem quebrar a recência', async () => {
  const gama1 = await publicar(lia, anuncioMusico({ titulo: 'Gama 1', regiao: 'Gama' }));
  app.avancar(0.1);
  const antigo = await publicar(lia, anuncioMusico({ titulo: 'Sem Região (antigo)' }));
  app.avancar(0.1);
  const taga = await publicar(lia, anuncioMusico({ titulo: 'Taguatinga 2', regiao: 'Taguatinga' }));
  app.avancar(0.1);
  const gama2 = await publicar(lia, anuncioMusico({ titulo: 'Gama 2', regiao: 'Gama' }));

  const todos = await ids(app.cliente());
  assert.ok([gama1, antigo, taga, gama2].every(a => todos.includes(a.id)));

  const noGama = (await app.cliente().get('/api/anuncios?regiao=Gama')).dados as { id: number; regiao: string | null }[];
  assert.equal(noGama.length, todos.length, 'nada some');
  const quantosGama = noGama.filter(a => a.regiao === 'Gama').length;
  assert.ok(noGama.slice(0, quantosGama).every(a => a.regiao === 'Gama'), 'o Gama vem todo antes');
  assert.deepEqual(noGama.slice(0, 2).map(a => a.id), [gama2.id, gama1.id], 'mais recente primeiro dentro da Região');

  // o resto segue a recência de sempre, com o Anúncio antigo sem Região entre eles
  const resto = noGama.slice(quantosGama).map(a => a.id);
  assert.deepEqual(resto, todos.filter((id: number) => resto.includes(id)));
  assert.ok(resto.includes(antigo.id) && resto.includes(taga.id));
  assert.ok(resto.indexOf(taga.id) < resto.indexOf(antigo.id));
});

test('quem tem conta usa a Região do perfil, e o parâmetro de Região manda mais; Região inválida dá 400', async () => {
  const todos = (await app.cliente().get('/api/anuncios')).dados as { id: number; regiao: string | null }[];
  await rui.put('/api/perfil/localizacao', { regiao: 'Taguatinga' });
  const comPerfil = (await rui.get('/api/anuncios')).dados as { id: number; regiao: string | null }[];
  assert.equal(comPerfil.length, todos.length);
  const primeiraFora = comPerfil.findIndex(a => a.regiao !== 'Taguatinga');
  assert.ok(primeiraFora > 0);
  assert.ok(comPerfil.slice(primeiraFora).every(a => a.regiao !== 'Taguatinga'));
  const pelaEscolha = (await rui.get('/api/anuncios?regiao=Gama')).dados as { regiao: string | null }[];
  assert.equal(pelaEscolha[0].regiao, 'Gama');
  assert.equal((await app.cliente().get('/api/anuncios?regiao=Asa%20Norte')).status, 400);
  assert.equal((await app.cliente().get('/api/anuncios?regiao=')).status, 200);
});

test('a Região ordena junto com os filtros de instrumento e estilo', async () => {
  const r = (await app.cliente().get('/api/anuncios?regiao=Gama&instrumento=Voz&estilo=Rock')).dados as { regiao: string | null; estilos: string[]; vagasAbertas: { instrumento: string }[] }[];
  assert.ok(r.length > 0);
  assert.ok(r.every(a => a.estilos.includes('Rock') && a.vagasAbertas.some(v => v.instrumento === 'Voz')));
  assert.equal(r[0].regiao, 'Gama');
});

test('o Líder muda o Nível de uma Vaga existente; Nível fora da lista dá 400 em português; quem não é Líder, não muda', async () => {
  const b = await publicar(lia, anuncioMusico({ titulo: 'Banda do Nível', regiao: 'Gama', vagas: ['Voz'] }));
  const voz = b.vagasAbertas[0].id;
  const vagaNoMural = async () => (await app.cliente().get('/api/anuncios/' + b.id)).dados.vagasAbertas.map((v: any) => [v.instrumento, v.nivel]);

  assert.equal((await lia.patch(`/api/anuncios/${b.id}/vagas/${voz}`, { nivel: 'Iniciante' })).status, 200);
  assert.deepEqual(await vagaNoMural(), [['Voz', 'Iniciante']], 'a Vaga continua aberta, com o Nível novo');

  const ruim = await lia.patch(`/api/anuncios/${b.id}/vagas/${voz}`, { nivel: 'Lenda' });
  assert.equal(ruim.status, 400);
  assert.equal(ruim.dados.erro, 'Nível da vaga: escolha uma opção da lista.');
  const vazio = await lia.patch(`/api/anuncios/${b.id}/vagas/${voz}`, {});
  assert.equal(vazio.status, 400);
  assert.equal(vazio.dados.erro, 'Indique se a vaga fica aberta ou o Nível da vaga.');
  assert.equal((await rui.patch(`/api/anuncios/${b.id}/vagas/${voz}`, { nivel: 'Experiente' })).status, 403);
  assert.deepEqual(await vagaNoMural(), [['Voz', 'Iniciante']]);

  // Fechar e mudar o Nível de uma vez também vale.
  assert.equal((await lia.patch(`/api/anuncios/${b.id}/vagas/${voz}`, { aberta: false, nivel: 'Experiente' })).status, 200);
  assert.deepEqual((await lia.get('/api/anuncios/' + b.id)).dados.vagas.map((v: any) => [v.nivel, v.aberta]), [['Experiente', false]]);
});

test('Vaga com instrumento, Nível ou formato fora da lista dá 400 com a mensagem em português', async () => {
  const casos: [unknown[], string][] = [
    [[{ instrumento: 'Kazoo' }], 'Instrumentos: escolha opções da lista.'],
    [['Kazoo'], 'Instrumentos: escolha opções da lista.'],
    [[{ instrumento: 'Voz', nivel: 'Mestre' }], 'Nível da vaga: escolha uma opção da lista.'],
    [[42], 'Vagas: valor inválido.']
  ];
  for (const [vagas, erro] of casos) {
    const r = await lia.post('/api/anuncios', anuncioMusico({ vagas }));
    assert.equal(r.status, 400, JSON.stringify(vagas));
    assert.equal(r.dados.erro, erro, JSON.stringify(vagas));
  }
});
