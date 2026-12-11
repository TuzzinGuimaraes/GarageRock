// Lembrete na véspera (ticket 15): a rotina de hora em hora, protegida por segredo, avisa quem foi chamado para os
// Ensaios das próximas 24 horas, uma vez só. Servidor em UTC, como na Vercel.
process.env.TZ = 'UTC';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, anuncioMusico, type AppTeste, type ClienteTeste } from './apoio.js';

const SEGREDO = 'segredo-da-rotina-de-teste';
const HORA = 3_600_000;

let app: AppTeste;
before(async () => { app = await iniciar({ env: { ROTINA_SEGREDO: SEGREDO } }); });
after(() => app.fechar());

async function rotina(segredo: string | null = SEGREDO, { headers = {}, body }: { headers?: Record<string, string>; body?: string } = {}) {
  const r = await fetch(app.base + '/api/rotina', {
    method: 'POST',
    headers: { ...(segredo === null ? {} : { authorization: `Bearer ${segredo}` }), ...headers },
    body
  });
  return { status: r.status, dados: await r.json() as { ensaios: number; lembretes: number; ocorrencias: number } };
}

async function comPush(c: ClienteTeste, nome: string) {
  await c.post('/api/push/assinatura', { endpoint: `https://push.exemplo/${nome}`, keys: { p256dh: 'p', auth: 'a' } });
  return c;
}
const pushesPara = (nome: string) => app.enviados.filter(e => e.endpoint === `https://push.exemplo/${nome}`);
const lembretesDe = async (c: ClienteTeste) => ((await c.get('/api/avisos')).dados as any[]).filter(a => a.evento === 'lembrete');

async function bandaFechada(lider: ClienteTeste, titulo: string) {
  const r = await lider.post('/api/anuncios', anuncioMusico({ titulo, fechada: true, vagas: [] }));
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  const { token } = (await lider.post(`/api/anuncios/${r.dados.id}/convite-banda`)).dados;
  return { id: r.dados.id as number, entrar: (c: ClienteTeste, instrumento = 'Guitarra') => c.post(`/api/convite-banda/${token}/entrar`, { instrumento }) };
}

const marcar = async (c: ClienteTeste, anuncioId: number, dataInicio: number, titulo = 'Ensaio de quinta', extra: Record<string, unknown> = {}) => {
  const r = await c.post('/api/ensaios', { anuncioId, titulo, dataInicio, duracaoMin: 120, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.dados));
  return r.dados.id as number;
};

test('sem ROTINA_SEGREDO configurado a rotina responde 503, com ou sem cabeçalho', async () => {
  const semSegredo = await iniciar();
  try {
    for (const authorization of [`Bearer ${SEGREDO}`, 'Bearer ', undefined]) {
      const r = await fetch(semSegredo.base + '/api/rotina', { method: 'POST', headers: authorization ? { authorization } : {} });
      assert.equal(r.status, 503, String(authorization));
    }
  } finally {
    await semSegredo.fechar();
  }
});

test('segredo errado ou ausente dá 401; o certo dá 200 mesmo sem corpo JSON, e GET não roda a rotina', async () => {
  assert.equal((await rotina(null)).status, 401);
  assert.equal((await rotina('errado')).status, 401);
  assert.equal((await rotina(SEGREDO + 'x')).status, 401);
  assert.equal((await rotina('')).status, 401);
  const semBearer = await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: SEGREDO } });
  assert.equal(semBearer.status, 401);
  const certo = await rotina();
  assert.equal(certo.status, 200);
  assert.deepEqual(Object.keys(certo.dados).sort(), ['ensaios', 'errosLimpos', 'lembretes', 'ocorrencias', 'tentativasLimpas']);
  const comJson = await rotina(SEGREDO, { headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(comJson.status, 200);
  assert.equal((await fetch(app.base + '/api/rotina', { headers: { authorization: `Bearer ${SEGREDO}` } })).status, 404);
});

test('o lembrete sai uma vez só, como Aviso e push, para Integrantes e Candidatos chamados, menos Não vou e ex-Integrante', async () => {
  const lia = await comPush(await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] }), 'lia');
  const bia = await comPush(await novaConta(app, { nome: 'Bia', instrumentos: ['Baixo'] }), 'bia');
  const duda = await comPush(await novaConta(app, { nome: 'Duda', instrumentos: ['Voz'] }), 'duda');
  const edu = await comPush(await novaConta(app, { nome: 'Edu', instrumentos: ['Teclado'] }), 'edu');
  const gil = await comPush(await novaConta(app, { nome: 'Gil', instrumentos: ['Percussão'] }), 'gil');
  const nina = await comPush(await novaConta(app, { nome: 'Nina', instrumentos: ['Bateria'] }), 'nina');
  const ivo = await comPush(await novaConta(app, { nome: 'Ivo', instrumentos: ['Bateria'] }), 'ivo');

  // Banda com Vaga de Bateria: Nina é chamada para o tryout; Ivo é Candidato aprovado, mas não foi chamado.
  const criada = await lia.post('/api/anuncios', anuncioMusico({ titulo: 'Trio da Véspera', vagas: ['Bateria'] }));
  const banda = criada.dados.id as number;
  const det = (await lia.get('/api/anuncios/' + banda)).dados;
  const bateria = det.vagasAbertas.find((v: any) => v.instrumento === 'Bateria').id;
  const cNina = (await nina.post(`/api/anuncios/${banda}/interesse`, { vagas: [bateria] })).dados.contatoId;
  const cIvo = (await ivo.post(`/api/anuncios/${banda}/interesse`, { vagas: [bateria] })).dados.contatoId;
  await lia.post(`/api/conversas/${cNina}/decisao`, { decisao: 'aprovado' });
  await lia.post(`/api/conversas/${cIvo}/decisao`, { decisao: 'aprovado' });
  const { token } = (await lia.post(`/api/anuncios/${banda}/convite-banda`)).dados;
  for (const [c, inst] of [[bia, 'Baixo'], [duda, 'Voz'], [edu, 'Teclado']] as const) {
    assert.equal((await c.post(`/api/convite-banda/${token}/entrar`, { instrumento: inst })).status, 200);
  }

  // 08:00 UTC de 02/12 = 05:00 em Brasília, 20 horas depois do relógio do teste.
  const inicio = app.relogio.t + 20 * HORA;
  const ensaio = await marcar(lia, banda, inicio, 'Ensaio de quinta', { candidatos: [{ contatoId: cNina, instrumentos: ['Bateria'] }] });
  assert.equal((await duda.post(`/api/ensaios/${ensaio}/presenca`, { status: 'recusado' })).status, 200);
  // Edu sai da Banda; Gil entra depois de o Ensaio ser marcado.
  const vinculoEdu = (await edu.get('/api/vinculos')).dados.find((v: any) => v.anuncioId === banda).id;
  assert.equal((await edu.del(`/api/vinculos/${vinculoEdu}`)).status, 200);
  assert.equal((await gil.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Percussão' })).status, 200);
  await app.aguardarPush();
  app.enviados.length = 0;

  const r = await rotina();
  assert.equal(r.status, 200);
  assert.deepEqual({ ensaios: r.dados.ensaios, lembretes: r.dados.lembretes, ocorrencias: r.dados.ocorrencias }, { ensaios: 1, lembretes: 4, ocorrencias: 0 });
  await app.aguardarPush();

  // 09:00 em Brasília no relógio do teste: o Ensaio das 05:00 de 02/12 é amanhã.
  const quando = 'amanhã às 05:00';
  const url = `/ensaios?ensaio=${ensaio}`;
  for (const [c, nome] of [[bia, 'bia'], [gil, 'gil'], [nina, 'nina']] as const) {
    const avisos = await lembretesDe(c);
    assert.equal(avisos.length, 1, nome);
    assert.equal(avisos[0].tipo, 'ensaio');
    assert.equal(avisos[0].resumo, `"Ensaio de quinta" começa ${quando}`);
    assert.equal(avisos[0].url, url);
    assert.equal(avisos[0].titulo, 'Trio da Véspera');
    assert.equal(avisos[0].ensaio.id, ensaio);
    assert.equal(avisos[0].ensaio.meuStatus, 'pendente', nome);
    assert.deepEqual(pushesPara(nome).map(e => [e.titulo, e.corpo, e.url]),
      [['Lembrete · Trio da Véspera', `"Ensaio de quinta" começa ${quando}. Você vai?`, url]], nome);
  }
  assert.equal((await lembretesDe(nina))[0].contatoId, cNina);
  // Lia marcou e já está confirmada: recebe o lembrete sem a pergunta.
  assert.equal((await lembretesDe(lia)).length, 1);
  assert.deepEqual(pushesPara('lia').map(e => e.corpo), [`"Ensaio de quinta" começa ${quando}.`]);
  for (const [c, nome] of [[duda, 'duda'], [edu, 'edu'], [ivo, 'ivo']] as const) {
    assert.equal((await lembretesDe(c)).length, 0, nome);
    assert.equal(pushesPara(nome).length, 0, nome);
  }

  // Gil, que entrou depois, responde a Presença a partir do lembrete.
  assert.equal((await gil.post(`/api/ensaios/${ensaio}/presenca`, { status: 'confirmado' })).status, 200);
  assert.equal((await lembretesDe(gil))[0].ensaio.meuStatus, 'confirmado');

  // Uma segunda chamada não repete nada.
  app.enviados.length = 0;
  const r2 = (await rotina()).dados;
  assert.deepEqual({ ensaios: r2.ensaios, lembretes: r2.lembretes, ocorrencias: r2.ocorrencias }, { ensaios: 0, lembretes: 0, ocorrencias: 0 });
  await app.aguardarPush();
  assert.equal(app.enviados.length, 0);
  assert.equal((await lembretesDe(bia)).length, 1);
});

test('Ensaio fora das 24 horas, já começado ou cancelado não recebe; marcado em cima da hora recebe na próxima chamada', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Baixo'] });
  const b = await bandaFechada(lia, 'Banda da Janela');
  await b.entrar(bia, 'Baixo');
  await rotina(); // limpa o que outros testes deixaram na janela
  const t = app.relogio.t;

  const depois = await marcar(lia, b.id, t + 25 * HORA, 'Daqui a 25 horas');
  const comecou = await marcar(lia, b.id, t - HORA, 'Começou há uma hora');
  const cancelado = await marcar(lia, b.id, t + 5 * HORA, 'Cancelado');
  assert.equal((await lia.del(`/api/ensaios/${cancelado}`)).status, 200);
  const rSem = (await rotina()).dados;
  assert.deepEqual({ ensaios: rSem.ensaios, lembretes: rSem.lembretes, ocorrencias: rSem.ocorrencias }, { ensaios: 0, lembretes: 0, ocorrencias: 0 });

  const emCima = await marcar(lia, b.id, t + 2 * HORA, 'Em cima da hora');
  const rEmCima = (await rotina()).dados;
  assert.deepEqual({ ensaios: rEmCima.ensaios, lembretes: rEmCima.lembretes, ocorrencias: rEmCima.ocorrencias }, { ensaios: 1, lembretes: 2, ocorrencias: 0 });
  assert.deepEqual((await lembretesDe(bia)).map(a => a.ensaio.id), [emCima]);

  // Duas horas depois, o de 25 horas entra na janela.
  app.relogio.t += 2 * HORA;
  const rDepois = (await rotina()).dados;
  assert.deepEqual({ ensaios: rDepois.ensaios, lembretes: rDepois.lembretes, ocorrencias: rDepois.ocorrencias }, { ensaios: 1, lembretes: 2, ocorrencias: 0 });
  assert.deepEqual((await lembretesDe(bia)).map(a => a.ensaio.id).sort(), [depois, emCima].sort());
  assert.equal((await lembretesDe(bia)).some(a => a.ensaio.id === comecou), false);
  app.relogio.t -= 2 * HORA;
});

test('duas chamadas ao mesmo tempo não duplicam, e muitos Ensaios saem numa chamada só, em lotes', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Baixo'] });
  const b = await bandaFechada(lia, 'Banda Cheia');
  await b.entrar(bia, 'Baixo');
  await rotina();
  const ids: number[] = [];
  for (let i = 0; i < 45; i++) ids.push(await marcar(lia, b.id, app.relogio.t + HORA + i * 20 * 60_000, `Ensaio ${i + 1}`));

  const [x, y] = await Promise.all([rotina(), rotina()]);
  assert.equal(x.status, 200);
  assert.equal(y.status, 200);
  assert.equal(x.dados.ensaios + y.dados.ensaios, 45);
  assert.equal(x.dados.lembretes + y.dados.lembretes, 90);
  const deBia = await lembretesDe(bia);
  assert.equal(deBia.length, 45);
  assert.deepEqual(deBia.map(a => a.ensaio.id).sort((m, n) => m - n), ids);
});

test('mudar a data de um Ensaio já lembrado faz o lembrete valer para a data nova', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Baixo'] });
  const b = await bandaFechada(lia, 'Banda Remarcada');
  await b.entrar(bia, 'Baixo');
  await rotina();
  const ensaio = await marcar(lia, b.id, app.relogio.t + 3 * HORA);
  assert.equal((await rotina()).dados.ensaios, 1);

  // Mudar só o título não repete o lembrete; mudar a data, sim.
  assert.equal((await lia.patch(`/api/ensaios/${ensaio}`, { titulo: 'Ensaio de quinta (sala 2)' })).status, 200);
  assert.equal((await rotina()).dados.ensaios, 0);
  assert.equal((await lia.patch(`/api/ensaios/${ensaio}`, { dataInicio: app.relogio.t + 6 * HORA })).status, 200);
  assert.equal((await rotina()).dados.ensaios, 1);
  assert.equal((await lembretesDe(bia)).length, 2);
});
