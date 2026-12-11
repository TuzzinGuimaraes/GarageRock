process.env.TZ = 'UTC';
// Enquete de ensaio ("Combinar horário", ticket 02): criação, votos, papéis (ADR 0002), confirmação atômica, cancelamento, Avisos/push e limite.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { ensaioEnquetes, ensaios } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, anuncioMusico, DIA, type AppTeste, type ClienteTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

const HORA = 3_600_000;

async function adicionarIntegrante(lider: ClienteTeste, bandaId: number, conta: ClienteTeste, instrumento = 'Baixo') {
  const { token } = (await lider.post(`/api/anuncios/${bandaId}/convite-banda`)).dados;
  const r = await conta.post(`/api/convite-banda/${token}/entrar`, { instrumento });
  assert.equal(r.status, 200);
}

test('valida 2 a 4 opções sem duplicatas, datas válidas e candidatos aprovados', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const banda = await publicar(lia, anuncioMusico({ vagas: ['Voz'] }));
  const cand = await novaConta(app, { nome: 'Duda', instrumentos: ['Voz'] });
  const { contatoId } = (await cand.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] })).dados;

  const d1 = app.relogio.t + 2 * DIA;
  const d2 = app.relogio.t + 3 * DIA;
  const d3 = app.relogio.t + 4 * DIA;
  const d4 = app.relogio.t + 5 * DIA;
  const d5 = app.relogio.t + 6 * DIA;

  // Menos de 2 opções
  assert.equal((await lia.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [d1] })).status, 400);
  // Mais de 4 opções
  assert.equal((await lia.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [d1, d2, d3, d4, d5] })).status, 400);
  // Datas duplicadas
  assert.equal((await lia.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [d1, d1] })).status, 400);
  // Data fora do intervalo permitido (muito antiga)
  assert.equal((await lia.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [app.relogio.t - 5 * DIA, d1] })).status, 400);
  // Candidato ainda pendente (não aprovado)
  assert.equal((await lia.post('/api/ensaios/enquetes', {
    anuncioId: banda.id, titulo: 'Tryout', opcoes: [d1, d2], candidatos: [{ contatoId, instrumentos: ['Voz'] }]
  })).status, 400);
  // Sem conta dá 401
  assert.equal((await app.cliente().post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [d1, d2] })).status, 401);
});

test('fluxo completo: abrir enquete (criador começa com posso), votar/alterar, confirmar gera Ensaio com votos posso confirmados, Avisos e push', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Baixo'] });
  const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Bateria'] });
  const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Voz'] });
  const banda = await publicar(lia, anuncioMusico({ titulo: 'Quarteto Cerrado', vagas: ['Voz'] }));

  await adicionarIntegrante(lia, banda.id, caio, 'Baixo');
  await adicionarIntegrante(lia, banda.id, rui, 'Bateria');

  // Bia se candidata e é aprovada para Tryout
  const { contatoId } = (await bia.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] })).dados;
  assert.equal((await lia.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' })).status, 200);

  // Assinaturas de push para Caio e Bia
  await caio.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/caio-enq', keys: { p256dh: 'p', auth: 'a' } });
  await bia.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/bia-enq', keys: { p256dh: 'p', auth: 'a' } });
  app.enviados.length = 0;

  // 22:00 UTC = 19:00 em Brasília (UTC-3)
  const op1 = Date.UTC(2026, 11, 5, 22, 0);
  const op2 = Date.UTC(2026, 11, 6, 18, 0); // 15:00 em Brasília

  const criada = await lia.post('/api/ensaios/enquetes', {
    anuncioId: banda.id,
    titulo: 'Tryout de Voz',
    duracaoMin: 90,
    localTexto: 'Estúdio Asa Norte',
    observacoes: 'Levar letra impressa',
    opcoes: [op1, op2],
    candidatos: [{ contatoId, instrumentos: ['Voz'] }]
  });
  assert.equal(criada.status, 201);
  const enqueteId = criada.dados.id as number;

  await app.aguardarPush();
  // Push pós-commit para Caio e Bia com hora de Brasília (19:00 e 15:00, não 22:00/18:00)
  const pushesAbertura = app.enviados.filter(p => p.url === '/ensaios');
  assert.equal(pushesAbertura.length, 2);
  assert.match(pushesAbertura[0].corpo, /05\/12 às 19:00/);
  assert.match(pushesAbertura[0].corpo, /06\/12 às 15:00/);

  // Aviso enquete-aberta chegou para Caio, Rui e Bia (não para Lia)
  const avisosCaio = (await caio.get('/api/avisos')).dados;
  assert.ok(avisosCaio.some((a: any) => a.tipo === 'ensaio' && a.evento === 'enquete-aberta' && a.url === '/ensaios' && /05\/12 às 19:00/.test(a.resumo)));
  const avisosBia = (await bia.get('/api/avisos')).dados;
  assert.ok(avisosBia.some((a: any) => a.tipo === 'ensaio' && a.evento === 'enquete-aberta'));

  // Lia (criadora) já começa votando "posso" nas duas opções
  const listaLia = (await lia.get('/api/ensaios/enquetes')).dados;
  const enqLia = listaLia.find((e: any) => e.id === enqueteId);
  assert.ok(enqLia);
  assert.equal(enqLia.podeEncerrar, true);
  assert.equal(enqLia.ehTryout, true);
  assert.equal(enqLia.opcoes.length, 2);
  assert.equal(enqLia.opcoes[0].posso, 1);
  assert.equal(enqLia.opcoes[0].meuVoto, 'posso');
  assert.equal(enqLia.opcoes[1].posso, 1);
  assert.equal(enqLia.opcoes[1].meuVoto, 'posso');

  const opcao1Id = enqLia.opcoes[0].id as number;
  const opcao2Id = enqLia.opcoes[1].id as number;

  // Caio vota nao_posso na op1 e posso na op2; depois muda op1 para posso e volta para nao_posso
  assert.equal((await caio.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: opcao1Id, voto: 'posso' })).status, 200);
  assert.equal((await caio.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: opcao1Id, voto: 'nao_posso' })).status, 200);
  assert.equal((await caio.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: opcao2Id, voto: 'posso' })).status, 200);
  // Bia (Candidata chamada) vota posso na op2
  assert.equal((await bia.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: opcao2Id, voto: 'posso' })).status, 200);
  // Rui não vota em nada (fica pendente ao confirmar)

  const listaCaio = (await caio.get('/api/ensaios/enquetes')).dados;
  const enqCaio = listaCaio.find((e: any) => e.id === enqueteId);
  assert.equal(enqCaio.podeEncerrar, false);
  assert.equal(enqCaio.opcoes[0].posso, 1);
  assert.equal(enqCaio.opcoes[0].naoPosso, 1);
  assert.equal(enqCaio.opcoes[0].meuVoto, 'nao_posso');
  assert.equal(enqCaio.opcoes[1].posso, 3);
  assert.equal(enqCaio.opcoes[1].meuVoto, 'posso');

  // Caio (não é criador nem Líder) não pode confirmar nem cancelar
  assert.equal((await caio.post(`/api/ensaios/enquetes/${enqueteId}/confirmar`, { opcaoId: opcao2Id })).status, 403);
  assert.equal((await caio.del(`/api/ensaios/enquetes/${enqueteId}`)).status, 403);
  // Bia (Candidata) também não pode confirmar nem cancelar
  assert.equal((await bia.post(`/api/ensaios/enquetes/${enqueteId}/confirmar`, { opcaoId: opcao2Id })).status, 403);
  assert.equal((await bia.del(`/api/ensaios/enquetes/${enqueteId}`)).status, 403);

  // Lia confirma a opção 2
  app.enviados.length = 0;
  const confirmada = await lia.post(`/api/ensaios/enquetes/${enqueteId}/confirmar`, { opcaoId: opcao2Id });
  assert.equal(confirmada.status, 200);
  const ensaioId = confirmada.dados.ensaioId as number;
  assert.ok(ensaioId > 0);

  await app.aguardarPush();
  assert.equal(app.enviados.length, 2, 'push de enquete confirmada para Caio e Bia');
  for (const p of app.enviados) {
    assert.equal(p.url, `/ensaios?ensaio=${ensaioId}`);
    assert.match(p.titulo, /Horário confirmado · Quarteto Cerrado/);
    assert.match(p.corpo, /Horário confirmado para "Tryout de Voz" \(06\/12 às 15:00\)/);
  }
  const avisosCaioConf = (await caio.get('/api/avisos')).dados;
  const avisoCaioConf = avisosCaioConf.find((a: any) => a.evento === 'enquete-confirmada');
  assert.ok(avisoCaioConf);
  assert.equal(avisoCaioConf.tipo, 'ensaio');
  assert.equal(avisoCaioConf.url, `/ensaios?ensaio=${ensaioId}`);
  assert.equal(avisoCaioConf.resumo, 'Horário confirmado para "Tryout de Voz" (06/12 às 15:00)');

  const avisosBiaConf = (await bia.get('/api/avisos')).dados;
  const avisoBiaConf = avisosBiaConf.find((a: any) => a.evento === 'enquete-confirmada');
  assert.ok(avisoBiaConf);
  assert.equal(avisoBiaConf.tipo, 'ensaio');
  assert.equal(avisoBiaConf.url, `/ensaios?ensaio=${ensaioId}`);
  assert.equal(avisoBiaConf.resumo, 'Horário confirmado para "Tryout de Voz" (06/12 às 15:00)');

  // Enquete some das abertas e guarda ensaio_id no banco
  assert.equal((await lia.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqueteId), false);
  const [enqDb] = await app.db.orm.select().from(ensaioEnquetes).where(eq(ensaioEnquetes.id, enqueteId));
  assert.equal(enqDb.estado, 'confirmada');
  assert.equal(enqDb.ensaioId, ensaioId);

  // Ensaio oficial criado na data da op2, com Lia, Caio e Bia já como "confirmado" e Rui como "pendente"
  const listaEnsaios = (await lia.get('/api/ensaios')).dados;
  const ensaio = listaEnsaios.find((e: any) => e.id === ensaioId);
  assert.ok(ensaio);
  assert.equal(ensaio.dataInicio, op2);
  assert.equal(ensaio.titulo, 'Tryout de Voz');
  assert.equal(ensaio.duracaoMin, 90);
  assert.equal(ensaio.localTexto, 'Estúdio Asa Norte');
  assert.equal(ensaio.observacoes, 'Levar letra impressa');
  const statusPor = new Map(ensaio.participantes.map((p: any) => [p.usuarioId, p.status]));
  assert.equal(statusPor.get(lia.id), 'confirmado');
  assert.equal(statusPor.get(caio.id), 'confirmado');
  assert.equal(statusPor.get(bia.id), 'confirmado');
  assert.equal(statusPor.get(rui.id), 'pendente');

  // Depois de confirmada, votar, confirmar de novo ou cancelar dá 409
  assert.equal((await caio.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: opcao1Id, voto: 'posso' })).status, 409);
  assert.equal((await lia.post(`/api/ensaios/enquetes/${enqueteId}/confirmar`, { opcaoId: opcao1Id })).status, 409);
  assert.equal((await lia.del(`/api/ensaios/enquetes/${enqueteId}`)).status, 409);
});

test('matriz de papéis: Integrante que entrou depois vota; ex-Integrante, vínculo aceito e Candidato não chamado levam 403', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Baixo'] });
  const novato = await novaConta(app, { nome: 'Novato', instrumentos: ['Teclado'] });
  const aceito = await novaConta(app, { nome: 'Aceito', instrumentos: ['Violão'] });
  const candNaoChamado = await novaConta(app, { nome: 'OutroCand', instrumentos: ['Voz'] });
  const estranho = await novaConta(app, { nome: 'Estranho', instrumentos: ['Bateria'] });

  const banda = await publicar(lia, anuncioMusico({
    vagas: ['Voz'],
    formacao: [{ instrumento: 'Violão', nome: 'Aceito' }]
  }));
  await adicionarIntegrante(lia, banda.id, caio, 'Baixo');

  // Vínculo "aceito" (ainda não confirmado pela Líder)
  const intId = banda.integrantes[0].id;
  const { token: conviteToken } = (await lia.post(`/api/anuncios/${banda.id}/integrantes/${intId}/convite`)).dados;
  assert.equal((await aceito.post(`/api/convites/${conviteToken}/aceitar`, { aparecer: true })).status, 200);

  // Candidato aprovado mas NÃO chamado para a enquete
  const { contatoId } = (await candNaoChamado.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] })).dados;
  await lia.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' });

  const d1 = app.relogio.t + 2 * DIA;
  const d2 = app.relogio.t + 3 * DIA;

  // Aceito, Candidato e Estranho não podem abrir enquete
  assert.equal((await aceito.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [d1, d2] })).status, 403);
  assert.equal((await candNaoChamado.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [d1, d2] })).status, 403);
  assert.equal((await estranho.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio', opcoes: [d1, d2] })).status, 403);

  // Caio (Integrante) abre a enquete
  const criada = await caio.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Ensaio da semana', opcoes: [d1, d2] });
  assert.equal(criada.status, 201);
  const enqueteId = criada.dados.id as number;
  const op1 = (await caio.get('/api/ensaios/enquetes')).dados.find((e: any) => e.id === enqueteId).opcoes[0].id;

  // Aceito, Candidato não chamado e Estranho não veem nem votam
  assert.equal((await aceito.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqueteId), false);
  assert.equal((await candNaoChamado.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqueteId), false);
  assert.equal((await estranho.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqueteId), false);
  assert.equal((await aceito.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: op1, voto: 'posso' })).status, 403);
  assert.equal((await candNaoChamado.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: op1, voto: 'posso' })).status, 403);
  assert.equal((await estranho.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: op1, voto: 'posso' })).status, 403);

  // Novato entra DEPOIS de a enquete ser aberta: passa a ver e pode votar!
  await adicionarIntegrante(lia, banda.id, novato, 'Teclado');
  assert.equal((await novato.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqueteId), true);
  assert.equal((await novato.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: op1, voto: 'posso' })).status, 200);
  // Novato não criou nem é Líder: podeEncerrar = false
  assert.equal((await novato.get('/api/ensaios/enquetes')).dados.find((e: any) => e.id === enqueteId).podeEncerrar, false);

  // Novato sai da Banda: deixa de ver e recebe 403 ao tentar votar
  const vinculosNovato = (await novato.get('/api/vinculos')).dados;
  await novato.del(`/api/vinculos/${vinculosNovato[0].id}`);
  assert.equal((await novato.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqueteId), false);
  assert.equal((await novato.post(`/api/ensaios/enquetes/${enqueteId}/voto`, { opcaoId: op1, voto: 'nao_posso' })).status, 403);

  // Líder (Lia) pode cancelar enquete aberta pelo Integrante (Caio); Caio recebe Aviso + push
  await caio.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/caio-canc', keys: { p256dh: 'p', auth: 'a' } });
  app.enviados.length = 0;
  assert.equal((await lia.del(`/api/ensaios/enquetes/${enqueteId}`)).status, 200);
  await app.aguardarPush();
  assert.equal(app.enviados.length, 1);
  assert.match(app.enviados[0].titulo, /Enquete cancelada/);
  const avisosCaio = (await caio.get('/api/avisos')).dados;
  assert.ok(avisosCaio.some((a: any) => a.evento === 'enquete-cancelada' && a.url === '/ensaios'));
  assert.equal((await caio.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqueteId), false);
});

test('Integrante (não-Líder) que abriu a enquete pode confirmá-la e cancelar outra própria', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Baixo'] });
  const banda = await publicar(lia, anuncioMusico({ titulo: 'Banda do Integrante' }));
  await adicionarIntegrante(lia, banda.id, caio, 'Baixo');

  const d1 = app.relogio.t + 2 * DIA;
  const d2 = app.relogio.t + 3 * DIA;

  // Caio (Integrante não-Líder) abre uma enquete e a confirma sozinho
  const { id: enqConfirmar } = (await caio.post('/api/ensaios/enquetes', {
    anuncioId: banda.id, titulo: 'Ensaio do Caio', opcoes: [d1, d2]
  })).dados;
  const listaCaio = (await caio.get('/api/ensaios/enquetes')).dados;
  const enq1 = listaCaio.find((e: any) => e.id === enqConfirmar);
  assert.equal(enq1.podeEncerrar, true);
  const confirmada = await caio.post(`/api/ensaios/enquetes/${enqConfirmar}/confirmar`, { opcaoId: enq1.opcoes[0].id });
  assert.equal(confirmada.status, 200);
  assert.ok(confirmada.dados.ensaioId > 0);
  const ensaiosLia = (await lia.get('/api/ensaios')).dados;
  assert.ok(ensaiosLia.some((e: any) => e.id === confirmada.dados.ensaioId && e.titulo === 'Ensaio do Caio'));

  // Caio abre outra enquete e a cancela
  const { id: enqCancelar } = (await caio.post('/api/ensaios/enquetes', {
    anuncioId: banda.id, titulo: 'Enquete cancelada pelo Caio', opcoes: [d1, d2]
  })).dados;
  assert.equal((await caio.del(`/api/ensaios/enquetes/${enqCancelar}`)).status, 200);
  assert.equal((await caio.get('/api/ensaios/enquetes')).dados.some((e: any) => e.id === enqCancelar), false);
});

test('confirmação concorrente é atômica e nunca duplica o Ensaio', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Baixo'] });
  const banda = await publicar(lia, anuncioMusico({ titulo: 'Banda Atômica' }));
  await adicionarIntegrante(lia, banda.id, caio, 'Baixo');

  const d1 = app.relogio.t + 2 * DIA;
  const d2 = app.relogio.t + 2 * DIA + 2 * HORA;
  const { id: enqueteId } = (await caio.post('/api/ensaios/enquetes', {
    anuncioId: banda.id, titulo: 'Ensaio Concorrente', opcoes: [d1, d2]
  })).dados;
  const enq = (await lia.get('/api/ensaios/enquetes')).dados.find((e: any) => e.id === enqueteId);

  // Líder e Criador tentam confirmar ao mesmo tempo
  const [r1, r2] = await Promise.all([
    lia.post(`/api/ensaios/enquetes/${enqueteId}/confirmar`, { opcaoId: enq.opcoes[0].id }),
    caio.post(`/api/ensaios/enquetes/${enqueteId}/confirmar`, { opcaoId: enq.opcoes[1].id })
  ]);
  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  // Apenas 1 Ensaio foi criado para esta banda
  const criados = await app.db.orm.select().from(ensaios).where(eq(ensaios.anuncioId, banda.id));
  assert.equal(criados.length, 1);
});

test('limite de taxa (429) vale na criação de enquetes', async () => {
  const appLimitado = await iniciar({ limites: { ensaio: 2 } });
  try {
    const lia = await novaConta(appLimitado, { nome: 'Lia', instrumentos: ['Guitarra'] });
    const banda = await publicar(lia, anuncioMusico());
    const d1 = appLimitado.relogio.t + 2 * DIA;
    const d2 = appLimitado.relogio.t + 3 * DIA;

    assert.equal((await lia.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Enq 1', opcoes: [d1, d2] })).status, 201);
    assert.equal((await lia.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Enq 2', opcoes: [d1, d2] })).status, 201);
    assert.equal((await lia.post('/api/ensaios/enquetes', { anuncioId: banda.id, titulo: 'Enq 3', opcoes: [d1, d2] })).status, 429);
  } finally {
    await appLimitado.fechar();
  }
});
