// Ensaio que se repete e pendências na Pauta (ticket 16): a série semanal, a rotina que a estende, "Só este" e
// "Este e os próximos" para editar e cancelar, e os itens que ficaram do último Ensaio. Servidor em UTC, como na Vercel.
process.env.TZ = 'UTC';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, anuncioMusico, DIA, type AppTeste, type ClienteTeste } from './apoio.js';
import type { Banco } from '../../server/db/index.js';
import { criarAvisos } from '../../server/dominio/avisos.js';
import { criarBanda } from '../../server/dominio/banda.js';
import { criarEnsaios } from '../../server/dominio/ensaios.js';

const SEGREDO = 'segredo-da-rotina-de-teste';
const SEMANA = 7 * DIA;
// O relógio dos testes começa na terça, 01/12/2026, 12:00 UTC. Sexta, 04/12, 22:00 UTC = 19:00 em Brasília.
const SEXTA_19H = Date.UTC(2026, 11, 4, 22, 0);

async function cenario(t: TestContext) {
  const app = await iniciar({ env: { ROTINA_SEGREDO: SEGREDO } });
  t.after(() => app.fechar());
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Baixo'] });
  const caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Bateria'] });
  const r = await lia.post('/api/anuncios', anuncioMusico({ titulo: 'Trio da Semana', fechada: true, vagas: [] }));
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  const banda = r.dados.id as number;
  const { token } = (await lia.post(`/api/anuncios/${banda}/convite-banda`)).dados;
  for (const [c, instrumento] of [[bia, 'Baixo'], [caio, 'Bateria']] as const) {
    assert.equal((await c.post(`/api/convite-banda/${token}/entrar`, { instrumento })).status, 200);
  }
  const rotina = async () => {
    const x = await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: `Bearer ${SEGREDO}` } });
    assert.equal(x.status, 200);
    return await x.json() as { ensaios: number; lembretes: number; ocorrencias: number };
  };
  const ensaiosDe = async (c: ClienteTeste) => ((await c.get('/api/ensaios')).dados as any[]).filter(e => e.banda.id === banda);
  const marcar = async (c: ClienteTeste, dataInicio: number, extra: Record<string, unknown> = {}) => {
    const x = await c.post('/api/ensaios', { anuncioId: banda, titulo: 'Ensaio de sexta', dataInicio, duracaoMin: 120, localTexto: 'Estúdio 44', ...extra });
    assert.equal(x.status, 201, JSON.stringify(x.dados));
    return x.dados.id as number;
  };
  return { app, lia, bia, caio, banda, rotina, ensaiosDe, marcar };
}

async function comPush(app: AppTeste, c: ClienteTeste, nome: string) {
  await c.post('/api/push/assinatura', { endpoint: `https://push.exemplo/${nome}`, keys: { p256dh: 'p', auth: 'a' } });
}
const pushesDe = (app: AppTeste, nome: string) => app.enviados
  .filter(e => e.endpoint === `https://push.exemplo/${nome}`)
  .map(e => [e.titulo, e.corpo, e.url]);
const avisosDeEnsaio = async (c: ClienteTeste) => ((await c.get('/api/avisos')).dados as any[]).filter(a => a.tipo === 'ensaio');
const semanas = (inicio: number, n: number) => Array.from({ length: n }, (_, k) => inicio + k * SEMANA);

test('"Repetir toda semana" cria 8 ocorrências às 19:00 de Brasília, cada uma com a sua Presença, e um Aviso só', async t => {
  const { app, lia, bia, caio, ensaiosDe, marcar } = await cenario(t);
  await comPush(app, bia, 'bia');
  app.enviados.length = 0;

  const primeiro = await marcar(lia, SEXTA_19H, { repetir: true });
  await app.aguardarPush();

  const lista = await ensaiosDe(bia);
  assert.equal(lista.length, 8);
  assert.equal(lista[0].id, primeiro);
  // 22:00 UTC de cada sexta, de 04/12/2026 a 22/01/2027: Brasília não tem horário de verão.
  assert.deepEqual(lista.map(e => e.dataInicio), [4, 11, 18, 25, 32, 39, 46, 53].map(d => Date.UTC(2026, 11, d, 22, 0)));
  // As 8 vêm da mesma série, para a tela agrupá-las.
  assert.equal(new Set(lista.map(e => e.serieId)).size, 1);
  assert.equal(typeof lista[0].serieId, 'number');
  for (const e of lista) {
    assert.equal(e.repete, true);
    assert.equal(e.titulo, 'Ensaio de sexta');
    assert.equal(e.localTexto, 'Estúdio 44');
    assert.equal(e.duracaoMin, 120);
    assert.deepEqual(e.participantes.map((p: any) => [p.nome, p.status]), [['Bia', 'pendente'], ['Caio', 'pendente'], ['Lia', 'confirmado']]);
  }

  // A Presença é de cada ocorrência.
  assert.equal((await bia.post(`/api/ensaios/${lista[1].id}/presenca`, { status: 'confirmado' })).status, 200);
  assert.deepEqual((await ensaiosDe(bia)).map(e => e.meuStatus),
    ['pendente', 'confirmado', 'pendente', 'pendente', 'pendente', 'pendente', 'pendente', 'pendente']);

  // Um Aviso e um push para a série, não um por ocorrência.
  const avisos = (await avisosDeEnsaio(bia)).filter(a => a.evento !== 'presenca');
  assert.deepEqual(avisos.map(a => [a.evento, a.resumo, a.url]), [
    ['serie-marcada', 'marcou "Ensaio de sexta" toda sexta às 19:00, a partir de 04/12', `/ensaios?ensaio=${primeiro}`]
  ]);
  assert.deepEqual(pushesDe(app, 'bia'), [
    ['Novo ensaio · Trio da Semana', 'Lia marcou "Ensaio de sexta" toda sexta às 19:00, a partir de 04/12.', `/ensaios?ensaio=${primeiro}`]
  ]);
  assert.equal((await avisosDeEnsaio(caio)).length, 1);
  assert.equal((await avisosDeEnsaio(lia)).filter(a => a.evento !== 'presenca').length, 0);

  // Sem "Repetir toda semana", o Ensaio continua avulso.
  const avulso = await marcar(lia, SEXTA_19H + 3600_000, { titulo: 'Ensaio extra' });
  assert.equal((await ensaiosDe(lia)).find(e => e.id === avulso).repete, false);
  assert.equal((await ensaiosDe(lia)).find(e => e.id === avulso).serieId, null);
});

test('Tryout não se repete', async t => {
  const { app, lia } = await cenario(t);
  const nina = await novaConta(app, { nome: 'Nina', instrumentos: ['Voz'] });
  const banda = (await lia.post('/api/anuncios', anuncioMusico({ titulo: 'Trio do Tryout', vagas: ['Voz'] }))).dados.id;
  const vaga = (await lia.get('/api/anuncios/' + banda)).dados.vagasAbertas[0].id;
  const { contatoId } = (await nina.post(`/api/anuncios/${banda}/interesse`, { vagas: [vaga] })).dados;
  assert.equal((await lia.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' })).status, 200);

  const r = await lia.post('/api/ensaios', {
    anuncioId: banda, titulo: 'Tryout de sexta', dataInicio: SEXTA_19H, duracaoMin: 120, repetir: true,
    candidatos: [{ contatoId, instrumentos: ['Voz'] }]
  });
  assert.equal(r.status, 400);
  assert.match(r.dados.erro, /Tryout/);
  assert.equal(((await lia.get('/api/ensaios')).dados as any[]).length, 0);
});

test('a rotina mantém 8 ocorrências futuras em cada série ativa, sem duplicar, nem com duas chamadas ao mesmo tempo', async t => {
  const { app, lia, bia, rotina, ensaiosDe, marcar } = await cenario(t);
  await marcar(lia, SEXTA_19H, { repetir: true });
  assert.equal((await rotina()).ocorrencias, 0);

  // Uma semana e um dia depois, a primeira sexta já passou: entra a nona.
  app.avancar(8);
  assert.equal((await rotina()).ocorrencias, 1);
  assert.equal((await rotina()).ocorrencias, 0);
  let lista = await ensaiosDe(bia);
  assert.deepEqual(lista.map(e => e.dataInicio), semanas(SEXTA_19H, 9));
  assert.equal(lista.filter(e => e.dataInicio > app.relogio.t).length, 8);
  // A ocorrência nova chega como as outras: Bia pendente, quem marcou já vai, e nenhum Aviso a mais.
  assert.deepEqual(lista[8].participantes.map((p: any) => [p.nome, p.status]), [['Bia', 'pendente'], ['Caio', 'pendente'], ['Lia', 'confirmado']]);
  assert.equal((await avisosDeEnsaio(bia)).length, 1);

  // Duas semanas depois, duas chamadas ao mesmo tempo criam as duas que faltam, uma vez só.
  app.avancar(14);
  const [x, y] = await Promise.all([rotina(), rotina()]);
  assert.equal(x.ocorrencias + y.ocorrencias, 2);
  lista = await ensaiosDe(bia);
  assert.deepEqual(lista.map(e => e.dataInicio), semanas(SEXTA_19H, 11));
  assert.equal(lista.filter(e => e.dataInicio > app.relogio.t).length, 8);
  assert.deepEqual(lista.map(e => e.participantes.length), Array(11).fill(3));

  // A ocorrência cancelada com "Só este" não volta.
  const cancelada = lista[5];
  assert.equal((await lia.del(`/api/ensaios/${cancelada.id}`, { alcance: 'so-este' })).status, 200);
  assert.equal((await rotina()).ocorrencias, 0);
  assert.equal((await ensaiosDe(bia)).some(e => e.dataInicio === cancelada.dataInicio), false);
});

// A parte da rotina que estende as séries, sobre o mesmo banco do app, com o tempo e o banco escolhidos pelo teste.
function rotinaDasSeries(app: AppTeste, { db = app.db, tempoDasSeriesMs }: { db?: Banco; tempoDasSeriesMs?: number } = {}) {
  const agora = () => app.relogio.t;
  return criarEnsaios({ db, agora, banda: criarBanda({ db }), avisos: criarAvisos({ db, agora }), tempoDasSeriesMs });
}

test('com tempo para uma série por chamada, a rotina começa pela mais atrasada e nenhuma fica sem extensão', async t => {
  const { app, lia, bia, ensaiosDe, marcar } = await cenario(t);
  await marcar(lia, SEXTA_19H, { repetir: true });
  // Bia lidera outra Banda, com um Ensaio que se repete aos sábados, marcado depois.
  const duo = (await bia.post('/api/anuncios', anuncioMusico({ titulo: 'Duo de Sábado', fechada: true, vagas: [] }))).dados.id as number;
  const sabado = await bia.post('/api/ensaios', { anuncioId: duo, titulo: 'Ensaio de sábado', dataInicio: SEXTA_19H + DIA, duracaoMin: 120, repetir: true });
  assert.equal(sabado.status, 201);

  // A primeira sexta e o primeiro sábado já passaram: cada série precisa de mais uma ocorrência.
  app.avancar(8);
  const rotina = rotinaDasSeries(app, { tempoDasSeriesMs: 0 });
  assert.equal(await rotina.estenderSeries(), 1);
  assert.equal(await rotina.estenderSeries(), 1, 'a segunda chamada estende a outra série, não a que já está em dia');
  assert.equal(await rotina.estenderSeries(), 0);
  const futuras = (lista: any[]) => lista.filter(e => e.dataInicio > app.relogio.t).length;
  assert.equal(futuras(await ensaiosDe(lia)), 8);
  assert.equal(futuras(((await bia.get('/api/ensaios')).dados as any[]).filter(e => e.banda.id === duo)), 8);
});

test('a série substituída por "Este e os próximos" enquanto a rotina rodava não ganha ocorrência a mais', async t => {
  const { app, lia, bia, ensaiosDe, marcar } = await cenario(t);
  await marcar(lia, SEXTA_19H, { repetir: true });
  app.avancar(8);
  const segunda = (await ensaiosDe(lia))[1];
  // A rotina já leu a série como ativa; antes de estendê-la, a Líder refaz a série a partir da segunda sexta.
  let refeita = false;
  const db: Banco = Object.create(app.db, {
    transacao: {
      value: async <T>(fn: Parameters<Banco['transacao']>[0]) => {
        if (!refeita) {
          refeita = true;
          const r = await lia.patch(`/api/ensaios/${segunda.id}`, { localTexto: 'Estúdio 9', alcance: 'este-e-proximos' });
          assert.equal(r.status, 200, JSON.stringify(r.dados));
        }
        return app.db.transacao(fn) as Promise<T>;
      }
    }
  });
  assert.equal(await rotinaDasSeries(app, { db }).estenderSeries(), 0);
  assert.equal(refeita, true);
  // Uma ocorrência por sexta: a primeira, que já passou, e as 8 da série nova.
  const lista = await ensaiosDe(bia);
  assert.deepEqual(lista.map(e => e.dataInicio), semanas(SEXTA_19H, 9));
  assert.deepEqual(lista.slice(1).map(e => e.localTexto), Array(8).fill('Estúdio 9'));
});

test('editar "Só este" muda só a ocorrência; "Este e os próximos" abre uma série nova e o passado não muda', async t => {
  const { app, lia, bia, rotina, ensaiosDe, marcar } = await cenario(t);
  await marcar(lia, SEXTA_19H, { repetir: true });
  let lista = await ensaiosDe(bia);
  for (const e of lista.slice(0, 3)) assert.equal((await bia.post(`/api/ensaios/${e.id}/presenca`, { status: 'confirmado' })).status, 200);
  assert.equal((await lia.post(`/api/ensaios/${lista[2].id}/notas`, { momento: 'pauta', texto: 'Passar "Rua 7"' })).status, 201);
  const [k0, k1, k2] = lista;

  // Avulso não tem "Este e os próximos".
  const avulso = await marcar(lia, SEXTA_19H + DIA, { titulo: 'Ensaio extra' });
  assert.equal((await lia.patch(`/api/ensaios/${avulso}`, { titulo: 'Outro', alcance: 'este-e-proximos' })).status, 400);
  assert.equal((await lia.del(`/api/ensaios/${avulso}`)).status, 200);

  // Uma semana depois: a primeira sexta já passou.
  app.avancar(8);
  assert.equal((await lia.patch(`/api/ensaios/${k0.id}`, { titulo: 'Outro', alcance: 'este-e-proximos' })).status, 400);

  // Só este: muda o local da segunda sexta e mais nada.
  assert.equal((await bia.patch(`/api/ensaios/${k1.id}`, { localTexto: 'Sala 2', alcance: 'so-este' })).status, 200);
  lista = await ensaiosDe(bia);
  assert.deepEqual(lista.map(e => e.localTexto), ['Estúdio 44', 'Sala 2', ...Array(6).fill('Estúdio 44')]);
  assert.equal(lista[1].meuStatus, 'confirmado');
  assert.equal(lista[1].repete, true);

  // Este e os próximos, a partir da terceira: passa para sábado às 15:00 de Brasília (18:00 UTC).
  const sabado = Date.UTC(2026, 11, 19, 18, 0);
  const r = await bia.patch(`/api/ensaios/${k2.id}`, { titulo: 'Ensaio de sábado', dataInicio: sabado, alcance: 'este-e-proximos' });
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  lista = await ensaiosDe(bia);
  assert.equal(lista.length, 10);
  const [passado, segundo, ...novos] = lista;
  // O passado e a ocorrência anterior continuam como estavam, com a Presença de Bia.
  assert.deepEqual([passado.id, passado.dataInicio, passado.titulo, passado.meuStatus], [k0.id, SEXTA_19H, 'Ensaio de sexta', 'confirmado']);
  assert.deepEqual([segundo.id, segundo.dataInicio, segundo.localTexto, segundo.meuStatus], [k1.id, SEXTA_19H + SEMANA, 'Sala 2', 'confirmado']);
  // A série antiga acabou ali; a nova vai de sábado em sábado, com as Presenças de novo em aberto.
  assert.equal(segundo.repete, false);
  assert.equal(r.dados.id, novos[0].id);
  assert.deepEqual(novos.map(e => e.dataInicio), semanas(sabado, 8));
  for (const e of novos) {
    assert.deepEqual([e.titulo, e.localTexto, e.repete, e.meuStatus], ['Ensaio de sábado', 'Estúdio 44', true, 'pendente']);
  }
  // A Pauta da ocorrência substituída vai para a ocorrência nova que tomou o lugar dela.
  assert.deepEqual(novos[0].notas.map((n: any) => n.texto), ['Passar "Rua 7"']);
  assert.equal((await bia.get('/api/ensaios')).dados.some((e: any) => e.id === k2.id), false);

  // A série antiga não é mais estendida; a nova já tem as 8.
  assert.equal((await rotina()).ocorrencias, 0);
  assert.equal((await ensaiosDe(bia)).length, 10);
});

test('cancelar "Este e os próximos" avisa também quem entrou na Banda depois de a série ser marcada', async t => {
  const { app, lia, bia, banda, ensaiosDe, marcar } = await cenario(t);
  await marcar(lia, SEXTA_19H, { repetir: true });
  // Duda entra pelo Link da banda depois: as ocorrências já marcadas não têm a linha de Presença dela.
  const duda = await novaConta(app, { nome: 'Duda', instrumentos: ['Voz'] });
  const { token } = (await lia.post(`/api/anuncios/${banda}/convite-banda`)).dados;
  assert.equal((await duda.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Voz' })).status, 200);

  const lista = await ensaiosDe(bia);
  assert.equal((await lia.del(`/api/ensaios/${lista[2].id}`, { alcance: 'este-e-proximos' })).status, 200);
  for (const [c, nome] of [[bia, 'Bia'], [duda, 'Duda']] as const) {
    assert.deepEqual((await avisosDeEnsaio(c)).filter(a => a.evento === 'serie-cancelada').map(a => a.resumo),
      ['cancelou "Ensaio de sexta" (toda sexta às 19:00) a partir de 18/12'], nome);
  }
  assert.equal((await avisosDeEnsaio(lia)).filter(a => a.evento === 'serie-cancelada').length, 0, 'quem cancelou não se avisa');
});

test('cancelar "Só este" e "Este e os próximos": só quem marcou ou o Líder, e o passado não muda', async t => {
  const { app, lia, bia, caio, rotina, ensaiosDe, marcar } = await cenario(t);
  await comPush(app, caio, 'caio');
  await marcar(lia, SEXTA_19H, { repetir: true });
  const lista = await ensaiosDe(bia);

  // Bia é Integrante e não marcou: não cancela nem uma ocorrência nem a série.
  assert.equal((await bia.del(`/api/ensaios/${lista[2].id}`, { alcance: 'este-e-proximos' })).status, 403);
  assert.equal((await bia.del(`/api/ensaios/${lista[2].id}`, { alcance: 'so-este' })).status, 403);
  assert.equal((await ensaiosDe(bia)).length, 8);

  // Só este: a terceira sexta sai e as outras ficam.
  assert.equal((await lia.del(`/api/ensaios/${lista[2].id}`, { alcance: 'so-este' })).status, 200);
  assert.deepEqual((await ensaiosDe(bia)).map(e => e.id), lista.filter((_, i) => i !== 2).map(e => e.id));

  // Uma semana depois, Lia cancela a partir da quarta sexta.
  app.avancar(8);
  await app.aguardarPush();
  app.enviados.length = 0;
  assert.equal((await lia.del(`/api/ensaios/${lista[0].id}`, { alcance: 'este-e-proximos' })).status, 400);
  assert.equal((await lia.del(`/api/ensaios/${lista[3].id}`, { alcance: 'este-e-proximos' })).status, 200);
  await app.aguardarPush();
  const restantes = await ensaiosDe(bia);
  assert.deepEqual(restantes.map(e => e.id), [lista[0].id, lista[1].id]);
  assert.deepEqual(restantes.map(e => e.dataInicio), semanas(SEXTA_19H, 2));
  assert.equal(restantes[1].repete, false);
  // Um Aviso e um push para o cancelamento da série.
  assert.deepEqual((await avisosDeEnsaio(caio)).map(a => [a.evento, a.resumo]).slice(0, 2), [
    ['serie-cancelada', 'cancelou "Ensaio de sexta" (toda sexta às 19:00) a partir de 25/12'],
    ['ensaio-cancelado', 'cancelou "Ensaio de sexta" de 18/12 às 19:00']
  ]);
  assert.deepEqual(pushesDe(app, 'caio'), [
    ['Ensaio cancelado · Trio da Semana', 'Lia cancelou "Ensaio de sexta" (toda sexta às 19:00) a partir de 25/12.', '/ensaios']
  ]);
  // A série cancelada não volta com a rotina.
  app.avancar(30);
  assert.equal((await rotina()).ocorrencias, 0);
  assert.equal((await ensaiosDe(bia)).length, 2);

  // Quem marcou a série também cancela, mesmo sem ser Líder.
  await marcar(bia, SEXTA_19H + 6 * SEMANA, { repetir: true, titulo: 'Ensaio da Bia' });
  const daBia = (await ensaiosDe(bia)).filter(e => e.titulo === 'Ensaio da Bia');
  assert.equal(daBia.length, 8);
  assert.equal((await caio.del(`/api/ensaios/${daBia[0].id}`, { alcance: 'este-e-proximos' })).status, 403);
  assert.equal((await bia.del(`/api/ensaios/${daBia[0].id}`, { alcance: 'este-e-proximos' })).status, 200);
  assert.equal((await ensaiosDe(bia)).filter(e => e.titulo === 'Ensaio da Bia').length, 0);
});

test('os itens não concluídos da Pauta do último Ensaio aparecem no próximo e somem depois de trazidos', async t => {
  const { app, lia, bia, ensaiosDe, marcar } = await cenario(t);
  const fora = await novaConta(app, { nome: 'Fora', instrumentos: ['Voz'] });
  // O último Ensaio foi ontem, com um item feito e dois não.
  const ultimo = await marcar(lia, app.relogio.t - 20 * 3600_000, { titulo: 'Ensaio de ontem', pautaInicial: 'Fechar o arranjo de "Rua 7"' });
  const item = async (texto: string) => (await lia.post(`/api/ensaios/${ultimo}/notas`, { momento: 'pauta', texto })).dados.id as number;
  const feito = await item('Afinar em Ré');
  const solo = await item('Ensaiar o solo');
  await lia.post(`/api/ensaios/${ultimo}/notas`, { momento: 'pos_ensaio', texto: 'Foi bom' });
  assert.equal((await lia.patch(`/api/ensaios/${ultimo}/notas/${feito}`, { concluido: true })).status, 200);
  // O próximo é a primeira sexta de uma série; vale do mesmo jeito.
  const proximo = await marcar(lia, SEXTA_19H, { repetir: true });

  let lista = await ensaiosDe(bia);
  const doProximo = lista.find(e => e.id === proximo);
  assert.equal(doProximo.pendencias.ensaio.id, ultimo);
  assert.equal(doProximo.pendencias.ensaio.titulo, 'Ensaio de ontem');
  assert.deepEqual(doProximo.pendencias.itens.map((n: any) => n.texto), ['Fechar o arranjo de "Rua 7"', 'Ensaiar o solo']);
  // Só o próximo Ensaio da Banda mostra as pendências.
  assert.deepEqual(lista.filter(e => e.pendencias).map(e => e.id), [proximo]);
  const arranjo = doProximo.pendencias.itens[0].id;

  // Regras: o item tem de ser pendência deste Ensaio, e quem traz tem de ser Integrante.
  const seguinte = lista.find(e => e.dataInicio === SEXTA_19H + SEMANA).id;
  assert.equal((await bia.post(`/api/ensaios/${seguinte}/pendencias`, { notaId: arranjo })).status, 400);
  assert.equal((await bia.post(`/api/ensaios/${proximo}/pendencias`, { notaId: feito })).status, 400);
  assert.equal((await fora.post(`/api/ensaios/${proximo}/pendencias`, { notaId: arranjo })).status, 403);
  assert.equal((await bia.post(`/api/ensaios/${proximo}/pendencias`, { notaId: 'x' })).status, 400);

  // Um toque traz o item; trazer de novo não duplica.
  const r = await bia.post(`/api/ensaios/${proximo}/pendencias`, { notaId: arranjo });
  assert.equal(r.status, 201, JSON.stringify(r.dados));
  assert.equal((await bia.post(`/api/ensaios/${proximo}/pendencias`, { notaId: arranjo })).status, 201);
  lista = await ensaiosDe(bia);
  const depois = lista.find(e => e.id === proximo);
  assert.deepEqual(depois.notas.filter((n: any) => n.momento === 'pauta').map((n: any) => [n.texto, n.concluido, n.autorNome]),
    [['Fechar o arranjo de "Rua 7"', false, 'Bia']]);
  assert.deepEqual(depois.pendencias.itens.map((n: any) => n.texto), ['Ensaiar o solo']);
  // O item continua no último Ensaio, como estava.
  assert.deepEqual(lista.find(e => e.id === ultimo).notas.filter((n: any) => n.momento === 'pauta').map((n: any) => [n.texto, n.concluido]),
    [['Fechar o arranjo de "Rua 7"', false], ['Afinar em Ré', true], ['Ensaiar o solo', false]]);
  assert.equal((await bia.post(`/api/ensaios/${proximo}/pendencias`, { notaId: solo })).status, 201);
  assert.equal((await ensaiosDe(bia)).find(e => e.id === proximo).pendencias, null);

  // Passada a primeira sexta, o que não foi feito nela aparece na segunda.
  app.avancar(4);
  const naSegunda = (await ensaiosDe(lia)).find(e => e.id === seguinte);
  assert.deepEqual(naSegunda.pendencias.itens.map((n: any) => n.texto), ['Fechar o arranjo de "Rua 7"', 'Ensaiar o solo']);
  assert.equal(naSegunda.pendencias.ensaio.id, proximo);
});


test('"Este e os próximos" não traz de volta a ocorrência cancelada com "Só este" (feriado)', async t => {
  const { lia, bia, rotina, ensaiosDe, marcar } = await cenario(t);
  await marcar(lia, SEXTA_19H, { repetir: true });
  const lista = await ensaiosDe(bia);
  const feriado = lista[3].dataInicio;
  // A banda tira só a sexta de 25/12 e depois muda o local a partir da segunda sexta.
  assert.equal((await lia.del(`/api/ensaios/${lista[3].id}`, { alcance: 'so-este' })).status, 200);
  const r = await bia.patch(`/api/ensaios/${lista[1].id}`, { localTexto: 'Sala 2', alcance: 'este-e-proximos' });
  assert.equal(r.status, 200, JSON.stringify(r.dados));

  const depois = await ensaiosDe(bia);
  assert.deepEqual(depois.map(e => e.dataInicio), semanas(SEXTA_19H, 9).filter(d => d !== feriado));
  assert.deepEqual(depois.map(e => e.localTexto), ['Estúdio 44', ...Array(7).fill('Sala 2')]);
  // A rotina também não recria a sexta tirada.
  assert.equal((await rotina()).ocorrencias, 0);
  assert.equal((await ensaiosDe(bia)).some(e => e.dataInicio === feriado), false);
});

test('o selo de Ensaios conta a próxima ocorrência de cada série, não as 8', async t => {
  const { app, lia, bia, ensaiosDe, marcar } = await cenario(t);
  const selo = async () => (await bia.get('/api/avisos/contagem')).dados.ensaiosPendentes as number;
  await marcar(lia, SEXTA_19H, { repetir: true });
  assert.equal(await selo(), 1);
  // Ensaio avulso pendente continua contando à parte.
  const extra = await marcar(lia, SEXTA_19H + DIA, { titulo: 'Ensaio extra' });
  assert.equal(await selo(), 2);
  assert.equal((await bia.post(`/api/ensaios/${extra}/presenca`, { status: 'recusado' })).status, 200);
  assert.equal(await selo(), 1);

  // Respondida a próxima sexta, a série sai do selo, mesmo com as seguintes sem resposta.
  const lista = await ensaiosDe(bia);
  assert.equal((await bia.post(`/api/ensaios/${lista[0].id}/presenca`, { status: 'confirmado' })).status, 200);
  assert.equal(await selo(), 0);
  // Passada a primeira sexta, a segunda vira a próxima e volta a contar.
  app.avancar(4);
  assert.equal(await selo(), 1);
});
