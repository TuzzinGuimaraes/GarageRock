// Alerta de vaga nova (ticket 13): "Avise-me de vagas" no perfil, quem recebe o Aviso quando uma Vaga abre e o
// limite de um push de vagas a cada 24 horas por pessoa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { iniciar, novaConta, type AppTeste, type ClienteTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

const ligar = (c: ClienteTeste, ligado: unknown = true) => c.put('/api/perfil/alerta-vagas', { ligado });

test('"Avise-me de vagas" começa desligado e só liga com Região e Nível no perfil', async () => {
  const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Bateria'] });
  assert.equal((await rui.get('/api/perfil')).dados.alertaVagas, false);
  assert.equal((await rui.get('/api/sessao')).dados.usuario.alertaVagas, false);

  const semRegiao = await ligar(rui);
  assert.equal(semRegiao.status, 400);
  assert.equal(semRegiao.dados.codigo, 'perfil_incompleto');
  await rui.put('/api/perfil/localizacao', { regiao: 'Gama' });
  assert.equal((await ligar(rui)).status, 400, 'sem Nível');
  await rui.put('/api/perfil/localizacao', { nivel: 'Iniciante' });

  const ligado = await ligar(rui);
  assert.equal(ligado.status, 200);
  assert.deepEqual(ligado.dados, { alertaVagas: true });
  assert.equal((await rui.get('/api/perfil')).dados.alertaVagas, true);
  assert.equal((await rui.get('/api/sessao')).dados.usuario.alertaVagas, true);

  assert.equal((await ligar(rui, 'sim')).status, 400);
  assert.equal((await ligar(rui, false)).dados.alertaVagas, false);
  assert.equal((await rui.get('/api/perfil')).dados.alertaVagas, false);
  assert.equal((await app.cliente().put('/api/perfil/alerta-vagas', { ligado: true })).status, 401);
});

test('apagar a Região ou o Nível do perfil desliga o alerta', async () => {
  const ana = await novaConta(app, { nome: 'Ana', instrumentos: ['Baixo'] });
  await ana.put('/api/perfil/localizacao', { regiao: 'Gama', nivel: 'Experiente' });
  await ligar(ana);
  await ana.put('/api/perfil/localizacao', { regiao: 'Taguatinga' });
  assert.equal((await ana.get('/api/perfil')).dados.alertaVagas, true, 'trocar a Região mantém o alerta');
  await ana.put('/api/perfil/localizacao', { regiao: null });
  assert.equal((await ana.get('/api/perfil')).dados.alertaVagas, false);
});


// Músico com perfil completo e, por padrão, com o alerta ligado.
async function musico(nome: string, instrumentos: string[], regiao: string, nivel: string, { alerta = true } = {}) {
  const c = await novaConta(app, { nome, instrumentos });
  await c.put('/api/perfil/localizacao', { regiao, nivel });
  if (alerta) assert.equal((await ligar(c)).status, 200);
  return c;
}

const banda = (titulo: string, vagas: unknown[], extra: Record<string, unknown> = {}) => ({
  titulo, estilos: ['Rock'], regiao: 'Gama', vagas, formacao: [{ instrumento: 'Guitarra', nome: 'Lia' }],
  descricao: 'Guitarra já toca, queremos rock autoral.', objetivo: 'Repertório autoral', frequencia: 'Semanal', ...extra
});

async function publicarBanda(lider: ClienteTeste, dados: Record<string, unknown>) {
  const r = await lider.post('/api/anuncios', dados);
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  const d = (await lider.get('/api/anuncios/' + r.dados.id)).dados;
  return { id: d.id as number, vaga: (instrumento: string) => d.vagas.find((v: any) => v.instrumento === instrumento).id as number };
}

const avisosDeVaga = async (c: ClienteTeste) =>
  ((await c.get('/api/avisos')).dados as any[]).filter(a => a.tipo === 'vaga').map(a => `${a.titulo}: ${a.vaga.instrumento} · ${a.vaga.nivel}`);

test('ao publicar, só quem tem o alerta ligado, toca o instrumento, é da Região e tem Nível compatível recebe o Aviso', async () => {
  const lia = await musico('Lia', ['Guitarra', 'Bateria'], 'Gama', 'Iniciante');
  const rui = await musico('Rui', ['Bateria'], 'Gama', 'Iniciante');
  const gil = await musico('Gil', ['Bateria', 'Baixo'], 'Gama', 'Experiente');
  const ana = await musico('Ana', ['Bateria'], 'Gama', 'Iniciante', { alerta: false });
  const caio = await musico('Caio', ['Bateria'], 'Ceilândia', 'Iniciante');
  const bia = await musico('Bia', ['Voz'], 'Gama', 'Iniciante');
  const dani = await musico('Dani', ['Bateria'], 'Gama', 'Iniciante');
  await dani.post('/api/bloqueios', { usuarioId: lia.id });
  const edu = await musico('Edu', ['Bateria'], 'Gama', 'Iniciante');
  await lia.post('/api/bloqueios', { usuarioId: edu.id });
  const fabi = await musico('Fabi', ['Bateria'], 'Gama', 'Iniciante');
  const admin = await novaConta(app, { nome: 'Responsável' });
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, admin.id!));
  assert.equal((await admin.post(`/api/admin/usuarios/${fabi.id}/suspender`)).status, 200);

  const trio = await publicarBanda(lia, banda('Trio do Gama', [{ instrumento: 'Bateria', nivel: 'Iniciante' }, { instrumento: 'Baixo' }]));

  // Rui: Bateria para iniciante. Gil é Experiente: só a Vaga de Baixo, que aceita Qualquer nível.
  assert.deepEqual(await avisosDeVaga(rui), ['Trio do Gama: Bateria · Iniciante']);
  assert.deepEqual(await avisosDeVaga(gil), ['Trio do Gama: Baixo · Qualquer nível']);
  const aviso = ((await rui.get('/api/avisos')).dados as any[])[0];
  assert.deepEqual(
    { tipo: aviso.tipo, anuncioId: aviso.anuncioId, contatoId: aviso.contatoId, de: aviso.de.id, lido: aviso.lido, vaga: aviso.vaga.id, aberta: aviso.vaga.aberta, regiao: aviso.regiao },
    { tipo: 'vaga', anuncioId: trio.id, contatoId: null, de: lia.id, lido: false, vaga: trio.vaga('Bateria'), aberta: true, regiao: 'Gama' }
  );
  assert.equal((await rui.get('/api/avisos/contagem')).dados.naoLidos, 1);
  // Alerta desligado, outra Região, outro instrumento, Bloqueio nos dois sentidos, conta suspensa e quem publicou
  for (const c of [ana, caio, bia, dani, edu, lia]) assert.deepEqual(await avisosDeVaga(c), [], c.email);
  // A conta suspensa, reativada depois, não encontra o Aviso da Vaga que abriu durante a suspensão
  assert.equal((await admin.post(`/api/admin/usuarios/${fabi.id}/reativar`)).status, 200);
  assert.equal((await fabi.post('/api/entrar', { email: fabi.email, senha: 'senha-segura' })).status, 200);
  assert.deepEqual(await avisosDeVaga(fabi), []);
});

test('Banda sem Região, Banda fechada e Formação em aberto não disparam alerta', async () => {
  const leo = await musico('Leo', ['Baixo'], 'Taguatinga', 'Intermediário');
  const teo = await musico('Teo', ['Teclado'], 'Taguatinga', 'Intermediário');
  await publicarBanda(leo, banda('Sem Região', ['Teclado'], { regiao: null, formacao: [{ instrumento: 'Baixo', nome: 'Leo' }] }));
  await publicarBanda(leo, banda('Fechada', [], { regiao: 'Taguatinga', fechada: true, formacao: [] }));
  await publicarBanda(leo, banda('Do zero', [], { regiao: 'Taguatinga', formacaoAberta: true, formacao: [] }));
  assert.deepEqual(await avisosDeVaga(teo), []);
});


test('Vaga nova avisa quem é compatível, menos os Integrantes da Banda e quem já tem Candidatura no Anúncio', async () => {
  const lia = await musico('Lia', ['Guitarra'], 'Samambaia', 'Experiente');
  const caca = await musico('Cacá', ['Voz', 'Teclado'], 'Samambaia', 'Intermediário');
  const trio = await publicarBanda(lia, banda('Trio de Samambaia', ['Voz'], { regiao: 'Samambaia' }));
  const duda = await musico('Duda', ['Teclado'], 'Samambaia', 'Intermediário');
  const ivo = await musico('Ivo', ['Teclado'], 'Samambaia', 'Intermediário');
  const { token } = (await lia.post(`/api/anuncios/${trio.id}/convite-banda`)).dados;
  assert.equal((await ivo.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Teclado' })).status, 200);
  assert.deepEqual(await avisosDeVaga(caca), ['Trio de Samambaia: Voz · Qualquer nível']);
  assert.equal((await caca.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [trio.vaga('Voz')] })).status, 200);

  assert.equal((await lia.post(`/api/anuncios/${trio.id}/vagas`, { instrumento: 'Teclado', nivel: 'Intermediário' })).status, 200);
  assert.deepEqual(await avisosDeVaga(duda), ['Trio de Samambaia: Teclado · Intermediário']);
  assert.deepEqual(await avisosDeVaga(ivo), []);
  assert.deepEqual(await avisosDeVaga(caca), ['Trio de Samambaia: Voz · Qualquer nível'], 'só o Aviso da publicação');
});

test('Vaga reaberta e Anúncio que volta ao Mural depois de pausa ou expiração avisam de novo; Anúncio pausado, não', async () => {
  const lia = await musico('Lia', ['Guitarra'], 'Guará', 'Experiente');
  const gil = await musico('Gil', ['Baixo'], 'Guará', 'Iniciante');
  const trio = await publicarBanda(lia, banda('Trio do Guará', ['Baixo', 'Voz'], { regiao: 'Guará' }));
  const baixo = trio.vaga('Baixo');
  assert.equal((await avisosDeVaga(gil)).length, 1);

  // Fechar não avisa; reabrir no mesmo dia também não: a mesma Vaga não repete o Aviso para a mesma pessoa em 24 horas
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${baixo}`, { aberta: false });
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${baixo}`, { aberta: true });
  assert.equal((await avisosDeVaga(gil)).length, 1);
  // Um dia depois, fechar e reabrir avisa
  app.avancar(1.01);
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${baixo}`, { aberta: false });
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${baixo}`, { aberta: true });
  assert.equal((await avisosDeVaga(gil)).length, 2);
  // Reabrir o que já está aberto não avisa
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${baixo}`, { aberta: true });
  assert.equal((await avisosDeVaga(gil)).length, 2);

  // Pausado: a Vaga nova não está no Mural e não avisa; ao retomar, avisa a Vaga nova, e a de Baixo, avisada hoje, não
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: true });
  await lia.post(`/api/anuncios/${trio.id}/vagas`, { instrumento: 'Baixo', nivel: 'Iniciante' });
  assert.equal((await avisosDeVaga(gil)).length, 2);
  await lia.post(`/api/anuncios/${trio.id}/pausa`, { pausado: false });
  assert.deepEqual(await avisosDeVaga(gil), [
    'Trio do Guará: Baixo · Iniciante', 'Trio do Guará: Baixo · Qualquer nível', 'Trio do Guará: Baixo · Qualquer nível'
  ]);

  // Expirado (37 dias sem confirmar) e confirmado: volta ao Mural e avisa as duas Vagas
  app.avancar(38);
  await lia.post(`/api/anuncios/${trio.id}/confirmar`);
  assert.equal((await avisosDeVaga(gil)).length, 5);
  // Confirmar no prazo não é Vaga nova
  await lia.post(`/api/anuncios/${trio.id}/confirmar`);
  assert.equal((await avisosDeVaga(gil)).length, 5);
});

test('o limite de 24 horas é por Vaga e por pessoa: outra Vaga e outra pessoa recebem o Aviso', async () => {
  const lia = await musico('Lia', ['Guitarra'], 'Lago Sul', 'Experiente');
  const gil = await musico('Gil', ['Baixo', 'Voz'], 'Lago Sul', 'Iniciante');
  const trio = await publicarBanda(lia, banda('Trio do Lago', ['Baixo', 'Voz'], { regiao: 'Lago Sul' }));
  assert.equal((await avisosDeVaga(gil)).length, 2);
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${trio.vaga('Baixo')}`, { aberta: false });
  const ivo = await musico('Ivo', ['Baixo'], 'Lago Sul', 'Iniciante');
  await lia.patch(`/api/anuncios/${trio.id}/vagas/${trio.vaga('Baixo')}`, { aberta: true });
  assert.equal((await avisosDeVaga(gil)).length, 2, 'Gil já foi avisado desta Vaga hoje');
  assert.deepEqual(await avisosDeVaga(ivo), ['Trio do Lago: Baixo · Qualquer nível'], 'Ivo ainda não');
});


const HORA = 3_600_000;

test('várias Vagas de uma vez dão um Aviso por Vaga e um só push; o push de vagas sai no máximo uma vez a cada 24 horas', async () => {
  const leo = await musico('Leo', ['Baixo'], 'Paranoá', 'Experiente');
  const nina = await musico('Nina', ['Bateria', 'Percussão', 'Voz'], 'Paranoá', 'Iniciante');
  await nina.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/nina', keys: { p256dh: 'p', auth: 'a' } });
  const daNina = () => app.enviados.filter(e => e.endpoint === 'https://push.exemplo/nina');

  await publicarBanda(leo, banda('Paranoá Rock', ['Bateria', 'Percussão', 'Voz'], { regiao: 'Paranoá', formacao: [] }));
  await app.aguardarPush();
  assert.equal((await avisosDeVaga(nina)).length, 3);
  assert.deepEqual(daNina().map(e => [e.titulo, e.url]), [['3 Vagas novas para você', '/mural']]);
  await nina.post('/api/avisos/lidos', {});

  // Uma hora depois, outra Vaga: o Aviso sai, o push não
  app.relogio.t += HORA;
  const duo = await publicarBanda(leo, banda('Duo do Paranoá', ['Voz'], { regiao: 'Paranoá', formacao: [] }));
  await app.aguardarPush();
  assert.equal((await avisosDeVaga(nina)).length, 4);
  assert.equal(daNina().length, 1);

  // 24 horas depois do primeiro push, a Vaga seguinte manda push com as Vagas ainda não lidas
  app.relogio.t += 23 * HORA;
  await leo.post(`/api/anuncios/${duo.id}/vagas`, { instrumento: 'Bateria' });
  await app.aguardarPush();
  assert.equal((await avisosDeVaga(nina)).length, 5);
  assert.deepEqual(daNina().map(e => e.titulo), ['3 Vagas novas para você', '2 Vagas novas para você']);
});

test('desligar o alerta para os Avisos novos de vaga, sem perder os outros Avisos', async () => {
  const leo = await musico('Leo', ['Baixo'], 'Varjão', 'Experiente');
  const rui = await musico('Rui', ['Bateria', 'Voz'], 'Varjão', 'Iniciante');
  await rui.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/rui-varjao', keys: { p256dh: 'p', auth: 'a' } });
  const trio = await publicarBanda(leo, banda('Trio do Varjão', ['Bateria'], { regiao: 'Varjão', formacao: [] }));
  assert.equal((await avisosDeVaga(rui)).length, 1);

  assert.equal((await ligar(rui, false)).status, 200);
  await leo.post(`/api/anuncios/${trio.id}/vagas`, { instrumento: 'Voz' });
  app.avancar(2);
  const outra = await publicarBanda(leo, banda('Outra do Varjão', ['Bateria'], { regiao: 'Varjão', formacao: [] }));
  await app.aguardarPush();
  assert.deepEqual(await avisosDeVaga(rui), ['Trio do Varjão: Bateria · Qualquer nível'], 'o Aviso antigo continua');
  assert.equal(app.enviados.filter(e => e.endpoint === 'https://push.exemplo/rui-varjao' && /Vaga/.test(e.titulo)).length, 1);

  // Os outros Avisos seguem chegando: a Candidatura aprovada vira Aviso e push
  const { contatoId } = (await rui.post(`/api/anuncios/${outra.id}/interesse`, { vagas: [outra.vaga('Bateria')] })).dados;
  await leo.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' });
  await app.aguardarPush();
  assert.deepEqual(((await rui.get('/api/avisos')).dados as any[]).map(a => [a.tipo, a.resumo]), [['decisao', 'aprovado'], ['vaga', 'Bateria']]);
  assert.match(app.enviados.at(-1)!.titulo, /Candidatura aprovada/);
});
