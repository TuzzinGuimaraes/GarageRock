// Módulo Avisos (ticket 15): os textos que a pessoa vê (Aviso e push) continuam os mesmos depois que o texto passou
// a ser montado na leitura, e Avisos gravados antes disso mostram o resumo que ficou no banco. Servidor em UTC.
process.env.TZ = 'UTC';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { desc, eq } from 'drizzle-orm';
import { avisos } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, anuncioMusico, type AppTeste, type ClienteTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

async function comPush(c: ClienteTeste, nome: string) {
  await c.post('/api/push/assinatura', { endpoint: `https://push.exemplo/${nome}`, keys: { p256dh: 'p', auth: 'a' } });
  return c;
}
const pushesDe = (nome: string) => app.enviados
  .filter(e => e.endpoint === `https://push.exemplo/${nome}`)
  .map(e => [e.titulo, e.corpo, e.url]);
const avisosDe = async (c: ClienteTeste) => ((await c.get('/api/avisos')).dados as any[]).map(a => [a.tipo, a.resumo]);

test('cada evento gera o mesmo Aviso e o mesmo push de antes, com a hora de Brasília', async () => {
  const lia = await comPush(await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] }), 'lia');
  const rui = await comPush(await novaConta(app, { nome: 'Rui', instrumentos: ['Voz', 'Bateria'] }), 'rui');
  const ana = await comPush(await novaConta(app, { nome: 'Ana', instrumentos: ['Baixo', 'Teclado'] }), 'ana');
  const caio = await comPush(await novaConta(app, { nome: 'Caio', instrumentos: ['Baixo'] }), 'caio');
  const bia = await comPush(await novaConta(app, { nome: 'Bia', instrumentos: ['Guitarra'] }), 'bia');
  const nina = await comPush(await novaConta(app, { nome: 'Nina', instrumentos: ['Bateria'] }), 'nina');
  const trio = await publicar(lia);
  const vaga = (nome: string) => trio.vagasAbertas.find((v: any) => v.instrumento === nome).id;
  app.enviados.length = 0;
  const passo = async (r: Promise<{ status: number; dados: any }>) => {
    const x = await r;
    assert.ok(x.status < 300, JSON.stringify(x.dados));
    await app.aguardarPush();
    return x.dados;
  };

  // Candidaturas e triagem
  const { contatoId: cRui } = await passo(rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz'), vaga('Bateria')] }));
  await passo(lia.post(`/api/conversas/${cRui}/decisao`, { decisao: 'aprovado' }));
  const { contatoId: cAna } = await passo(ana.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [vaga('Voz')] }));
  await passo(lia.post(`/api/conversas/${cAna}/decisao`, { decisao: 'recusado' }));
  await passo(lia.post(`/api/conversas/${cAna}/decisao`, { decisao: 'pendente' }));

  // Convite pelo Estou disponível
  await passo(nina.put('/api/estou-disponivel', { instrumentos: ['Bateria'], nivel: 'Iniciante', regiao: 'Gama', frase: '' }));
  const { contatoId: cNina } = await passo(lia.post(`/api/anuncios/${trio.id}/vagas/${vaga('Bateria')}/convidar`, { usuarioId: nina.id }));

  // Formação: Convite de formação aceito, Link da banda e Efetivar
  const baixo = trio.integrantes.find((i: any) => i.instrumento === 'Baixo');
  const { token: tConvite } = await passo(lia.post(`/api/anuncios/${trio.id}/integrantes/${baixo.id}/convite`));
  await passo(caio.post(`/api/convites/${tConvite}/aceitar`, { aparecer: true }));
  const { token: tLink } = await passo(lia.post(`/api/anuncios/${trio.id}/convite-banda`));
  await passo(bia.post(`/api/convite-banda/${tLink}/entrar`, { instrumento: 'Guitarra' }));
  await passo(lia.post(`/api/anuncios/${trio.id}/efetivar/${cRui}`));

  // Ensaio com tryout, Presença e cancelamento. 22:00 UTC de 05/12 = 19:00 em Brasília.
  const { id: ensaio } = await passo(lia.post('/api/ensaios', {
    anuncioId: trio.id, titulo: 'Ensaio de sábado', dataInicio: Date.UTC(2026, 11, 5, 22, 0), duracaoMin: 120,
    candidatos: [{ contatoId: cNina, instrumentos: ['Bateria'] }]
  }));
  await passo(bia.post(`/api/ensaios/${ensaio}/presenca`, { status: 'confirmado' }));
  await passo(rui.post(`/api/ensaios/${ensaio}/presenca`, { status: 'recusado' }));
  await passo(lia.del(`/api/ensaios/${ensaio}`));

  const quando = '05/12 às 19:00';
  assert.deepEqual(await avisosDe(lia), [
    ['ensaio', `avisou que não poderá ir em "Ensaio de sábado" (${quando})`],
    ['ensaio', `confirmou presença em "Ensaio de sábado" (${quando})`],
    ['convite', 'entrou na banda como Guitarra'],
    ['convite', 'aceitou o convite como Baixo'],
    ['interesse', 'em Voz'],
    ['interesse', 'em Voz e Bateria']
  ]);
  assert.deepEqual(pushesDe('lia'), [
    ['Nova candidatura · Trio de garagem', 'Rui se candidatou em Voz e Bateria', `/conversa/${cRui}`],
    ['Nova candidatura · Trio de garagem', 'Ana se candidatou em Voz', `/conversa/${cAna}`],
    ['Convite de formação aceito', 'Caio aceitou aparecer como Baixo em Trio de garagem. Confirme o vínculo.', `/meus-anuncios/${trio.id}`],
    ['Novo integrante em Trio de garagem', 'Bia entrou na banda como Guitarra.', `/meus-anuncios/${trio.id}`],
    ['Bia confirmou presença', `Trio de garagem · Ensaio de sábado (${quando})`, '/ensaios'],
    ['Rui avisou que não poderá ir', `Trio de garagem · Ensaio de sábado (${quando})`, '/ensaios']
  ]);

  assert.deepEqual(await avisosDe(rui), [
    ['ensaio', `cancelou "Ensaio de sábado" de ${quando}`],
    ['ensaio', `marcou "Ensaio de sábado" em ${quando}`],
    ['convite', 'adicionou você como integrante (Voz)'],
    ['decisao', 'aprovado']
  ]);
  assert.deepEqual(pushesDe('rui'), [
    ['Candidatura aprovada · Trio de garagem', 'A banda aprovou sua candidatura para avançar.', `/conversa/${cRui}`],
    ['Você entrou em Trio de garagem!', 'Lia adicionou você como integrante (Voz). Agora você vê a agenda e os ensaios da banda.', `/meus-anuncios/${trio.id}`],
    ['Novo ensaio · Trio de garagem', `Lia marcou "Ensaio de sábado" em ${quando}.`, '/ensaios'],
    ['Ensaio cancelado · Trio de garagem', `Lia cancelou "Ensaio de sábado" (${quando}).`, '/ensaios']
  ]);

  assert.deepEqual(await avisosDe(ana), [['decisao', 'reaberto'], ['decisao', 'recusado']]);
  assert.deepEqual(pushesDe('ana'), [
    ['Atualização · Trio de garagem', 'A banda seguiu com outro perfil desta vez.', `/conversa/${cAna}`],
    ['Candidatura reaberta · Trio de garagem', 'A banda colocou sua candidatura de volta em análise.', `/conversa/${cAna}`]
  ]);

  assert.deepEqual(await avisosDe(nina), [
    ['ensaio', `cancelou "Ensaio de sábado" de ${quando}`],
    ['ensaio', `convidou você para um tryout (Bateria) em ${quando}`],
    ['decisao', 'convidado']
  ]);
  assert.deepEqual(pushesDe('nina'), [
    ['Convite · Trio de garagem', 'Lia viu que você está disponível e convidou você para tocar Bateria. Responda na Conversa.', `/conversa/${cNina}`],
    ['Convite de tryout · Trio de garagem', `Trio de garagem convidou você para testar Bateria em ${quando}.`, '/avisos'],
    ['Ensaio cancelado · Trio de garagem', `Lia cancelou "Ensaio de sábado" (${quando}).`, '/ensaios']
  ]);

  assert.deepEqual(await avisosDe(bia), [
    ['ensaio', `cancelou "Ensaio de sábado" de ${quando}`],
    ['ensaio', `marcou "Ensaio de sábado" em ${quando}`]
  ]);
  assert.deepEqual(await avisosDe(caio), []);
  assert.deepEqual(pushesDe('caio'), []);
});

test('Aviso gravado antes do módulo, só com o resumo, continua mostrando o texto gravado', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Guitarra'] });
  const banda = await lia.post('/api/anuncios', anuncioMusico({ titulo: 'Banda Antiga', fechada: true, vagas: [] }));
  const { token } = (await lia.post(`/api/anuncios/${banda.dados.id}/convite-banda`)).dados;
  await bia.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Guitarra' });
  const { id: ensaio } = (await lia.post('/api/ensaios', {
    anuncioId: banda.dados.id, titulo: 'Ensaio novo', dataInicio: Date.UTC(2026, 11, 5, 22, 0), duracaoMin: 120
  })).dados;
  // Como gravava o código antigo: o texto pronto, com a hora errada de antes do ADR 0003, e nenhum evento.
  await app.db.executarSqlBruto(`
    INSERT INTO avisos (usuario_id, tipo, contato_id, anuncio_id, ensaio_id, de_id, resumo, criado_em)
    VALUES (${bia.id}, 'ensaio', NULL, ${banda.dados.id}, ${ensaio}, ${lia.id}, 'marcou "Ensaio antigo" em 05/12 às 22:00', ${app.relogio.t + 1})`);
  await app.db.executarSqlBruto(`
    INSERT INTO avisos (usuario_id, tipo, contato_id, anuncio_id, de_id, resumo, criado_em)
    VALUES (${bia.id}, 'convite', NULL, ${banda.dados.id}, ${lia.id}, 'adicionou você como integrante (Guitarra)', ${app.relogio.t + 2})`);

  const avisos = (await bia.get('/api/avisos')).dados as any[];
  assert.deepEqual(avisos.map(a => [a.tipo, a.resumo, a.titulo]), [
    ['convite', 'adicionou você como integrante (Guitarra)', 'Banda Antiga'],
    ['ensaio', 'marcou "Ensaio antigo" em 05/12 às 22:00', 'Banda Antiga'],
    ['ensaio', 'marcou "Ensaio novo" em 05/12 às 19:00', 'Banda Antiga']
  ]);
  assert.equal(avisos[1].ensaio.id, ensaio);
});

test('Aviso novo grava também o texto em `resumo`, para o código anterior não mostrar Avisos vazios', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz'] });
  const trio = await publicar(lia, anuncioMusico({ titulo: 'Trio do Resumo' }));
  const voz = trio.vagasAbertas.find((v: any) => v.instrumento === 'Voz').id;
  const { contatoId } = (await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [voz] })).dados;
  assert.equal((await lia.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' })).status, 200);

  // O código anterior lê só o `resumo` gravado, pelo tipo; a leitura de agora continua montando o texto pelo evento.
  const gravados = async (c: ClienteTeste) => (await app.db.orm.select({ tipo: avisos.tipo, resumo: avisos.resumo }).from(avisos)
    .where(eq(avisos.usuarioId, c.id!)).orderBy(desc(avisos.id))).map(a => [a.tipo, a.resumo]);
  assert.deepEqual(await gravados(lia), [['interesse', 'em Voz']]);
  assert.deepEqual(await gravados(rui), [['decisao', 'aprovado']]);
  assert.deepEqual(await avisosDe(lia), await gravados(lia));
});
