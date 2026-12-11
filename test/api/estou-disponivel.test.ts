// Estou disponível (ticket 12, ADR 0006): a oferta do músico, quem a vê e o convite da Banda.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, anuncioMusico, type AppTeste, type ClienteTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

const oferta = (extra: Record<string, unknown> = {}) => ({
  instrumentos: ['Bateria'], nivel: 'Iniciante', regiao: 'Ceilândia', frase: 'Toco há um ano, quero banda de rock.', ...extra
});

test('o músico publica, edita, pausa, retoma e retira a oferta; há uma só por pessoa', async () => {
  const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Bateria'] });
  assert.equal((await rui.get('/api/estou-disponivel')).dados, null);

  const publicada = await rui.put('/api/estou-disponivel', oferta());
  assert.equal(publicada.status, 200);
  assert.deepEqual(
    { ...publicada.dados, confirmadoEm: undefined, criadoEm: undefined, expiraEm: undefined },
    { instrumentos: ['Bateria'], nivel: 'Iniciante', regiao: 'Ceilândia', disponibilidade: [], frase: 'Toco há um ano, quero banda de rock.',
      pausado: false, expirada: false, pedirConfirmacao: false, confirmadoEm: undefined, criadoEm: undefined, expiraEm: undefined }
  );
  assert.equal(publicada.dados.confirmadoEm, app.relogio.t);

  // publicar de novo edita a mesma oferta
  const editada = await rui.put('/api/estou-disponivel', oferta({ instrumentos: ['Bateria', 'Percussão'], nivel: 'Intermediário', regiao: 'Taguatinga', frase: '' }));
  assert.equal(editada.status, 200);
  assert.deepEqual(editada.dados.instrumentos, ['Bateria', 'Percussão']);
  assert.equal(editada.dados.regiao, 'Taguatinga');
  assert.equal(editada.dados.frase, '');
  assert.equal(editada.dados.criadoEm, publicada.dados.criadoEm);

  const pausada = await rui.post('/api/estou-disponivel/pausa', { pausado: true });
  assert.equal(pausada.dados.pausado, true);
  assert.equal((await rui.get('/api/estou-disponivel')).dados.pausado, true);
  assert.equal((await rui.post('/api/estou-disponivel/pausa', { pausado: false })).dados.pausado, false);
  assert.equal((await rui.post('/api/estou-disponivel/pausa', {})).status, 400);

  assert.equal((await rui.del('/api/estou-disponivel')).status, 200);
  assert.equal((await rui.get('/api/estou-disponivel')).dados, null);
  assert.equal((await rui.post('/api/estou-disponivel/pausa', { pausado: true })).status, 404);
  assert.equal((await rui.post('/api/estou-disponivel/confirmar')).status, 404);
});

test('valores fora do catálogo, mais de 3 instrumentos, frase longa ou sem Região e Nível dão 400; sem conta dá 401', async () => {
  const ana = await novaConta(app, { nome: 'Ana' });
  for (const ruim of [
    oferta({ instrumentos: ['Kazoo'] }),
    oferta({ instrumentos: [] }),
    oferta({ instrumentos: ['Voz', 'Baixo', 'Guitarra', 'Teclado'] }),
    oferta({ nivel: 'Qualquer nível' }),
    oferta({ nivel: undefined }),
    oferta({ regiao: 'Asa Norte' }),
    oferta({ regiao: undefined }),
    oferta({ frase: 'x'.repeat(141) })
  ]) {
    assert.equal((await ana.put('/api/estou-disponivel', ruim)).status, 400, JSON.stringify(ruim));
  }
  assert.equal((await ana.get('/api/estou-disponivel')).dados, null);
  assert.equal((await app.cliente().put('/api/estou-disponivel', oferta())).status, 401);
  assert.equal((await app.cliente().get('/api/estou-disponivel')).status, 401);
});

test('depois de 23 dias a oferta pede confirmação; com 30 dias conta como expirada até "Ainda estou procurando"', async () => {
  const caio = await novaConta(app, { nome: 'Caio' });
  await caio.put('/api/estou-disponivel', oferta());
  app.avancar(22);
  assert.equal((await caio.get('/api/estou-disponivel')).dados.pedirConfirmacao, false);
  app.avancar(1);
  const aos23 = (await caio.get('/api/estou-disponivel')).dados;
  assert.equal(aos23.pedirConfirmacao, true);
  assert.equal(aos23.expirada, false);
  app.avancar(7);
  const aos30 = (await caio.get('/api/estou-disponivel')).dados;
  assert.equal(aos30.expirada, true);
  assert.equal(aos30.pedirConfirmacao, true);

  const confirmada = (await caio.post('/api/estou-disponivel/confirmar')).dados;
  assert.equal(confirmada.expirada, false);
  assert.equal(confirmada.pedirConfirmacao, false);
  assert.equal(confirmada.confirmadoEm, app.relogio.t);
});


// Cenário da Vaga de Bateria de uma Banda do Gama, com músicos em várias situações.
async function cenarioDaVaga() {
  const admin = await novaConta(app, { nome: 'Responsável' });
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, admin.id!));

  const teo = await novaConta(app, { nome: 'Teo', instrumentos: ['Bateria'] });
  await teo.put('/api/estou-disponivel', oferta({ regiao: 'Gama' }));
  app.avancar(31); // a oferta do Teo expira

  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const banda = await publicar(lia, anuncioMusico({ titulo: 'Trio do Gama', regiao: 'Gama', vagas: ['Voz', 'Bateria'] }));
  const vagaDe = (nome: string) => banda.vagasAbertas.find((v: any) => v.instrumento === nome).id as number;

  const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Bateria'] });
  await rui.put('/api/estou-disponivel', oferta({ regiao: 'Ceilândia' }));
  app.avancar(0.1);
  const gil = await novaConta(app, { nome: 'Gil', instrumentos: ['Percussão'] });
  await gil.put('/api/estou-disponivel', oferta({ instrumentos: ['Percussão', 'Bateria'], regiao: 'Taguatinga', nivel: 'Experiente' }));
  app.avancar(0.1);
  const caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Bateria'] });
  await caio.put('/api/estou-disponivel', oferta({ regiao: 'Gama' }));
  app.avancar(0.1);
  await rui.post('/api/estou-disponivel/confirmar'); // Rui confirmou por último

  const ana = await novaConta(app, { nome: 'Ana', instrumentos: ['Baixo'] });
  await ana.put('/api/estou-disponivel', oferta({ instrumentos: ['Baixo'], regiao: 'Gama' }));
  const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Bateria'] });
  await bia.put('/api/estou-disponivel', oferta({ regiao: 'Gama' }));
  await bia.post('/api/estou-disponivel/pausa', { pausado: true });
  const dani = await novaConta(app, { nome: 'Dani', instrumentos: ['Bateria'] });
  await dani.put('/api/estou-disponivel', oferta({ regiao: 'Gama' }));
  await dani.post('/api/bloqueios', { usuarioId: lia.id });
  const edu = await novaConta(app, { nome: 'Edu', instrumentos: ['Bateria'] });
  await edu.put('/api/estou-disponivel', oferta({ regiao: 'Gama' }));
  await lia.post('/api/bloqueios', { usuarioId: edu.id });
  const fabi = await novaConta(app, { nome: 'Fabi', instrumentos: ['Bateria'] });
  await fabi.put('/api/estou-disponivel', oferta({ regiao: 'Gama' }));
  assert.equal((await admin.post(`/api/admin/usuarios/${fabi.id}/suspender`)).status, 200);

  // Integrante da Banda (pelo Link da banda) com oferta de Bateria, e a própria Líder também disponível
  const { token } = (await lia.post(`/api/anuncios/${banda.id}/convite-banda`)).dados;
  const ivo = await novaConta(app, { nome: 'Ivo', instrumentos: ['Bateria'] });
  assert.equal((await ivo.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Bateria' })).status, 200);
  await ivo.put('/api/estou-disponivel', oferta({ regiao: 'Gama' }));
  await lia.put('/api/estou-disponivel', oferta({ instrumentos: ['Bateria', 'Guitarra'], regiao: 'Gama' }));

  // Candidato da Banda e Líder de outra Banda, sem Vaga de Bateria
  const caca = await novaConta(app, { nome: 'Cacá', instrumentos: ['Voz'] });
  await caca.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [vagaDe('Voz')] });
  const leo = await novaConta(app, { nome: 'Leo', instrumentos: ['Baixo'] });
  const outra = await publicar(leo, anuncioMusico({ titulo: 'Duo de Voz', regiao: 'Gama', vagas: ['Voz'] }));

  return { lia, banda, vagaDe, rui, gil, caio, ana, bia, dani, edu, fabi, teo, ivo, caca, leo, outra };
}

const nomes = (r: { dados: { usuario: { nome: string } }[] }) => r.dados.map(m => m.usuario.nome);
const disponiveis = (c: ClienteTeste, banda: number, vaga: number) => c.get(`/api/anuncios/${banda}/vagas/${vaga}/disponiveis`);

test('só a Líder com Vaga aberta naquele instrumento vê a oferta, da mesma Região primeiro e depois por confirmação', async () => {
  const s = await cenarioDaVaga();
  const r = await disponiveis(s.lia, s.banda.id, s.vagaDe('Bateria'));
  assert.equal(r.status, 200);
  // Caio é do Gama, como a Banda; Rui confirmou depois de Gil. Pausada, expirada, bloqueio nos dois sentidos,
  // conta suspensa, outro instrumento, Integrante da Banda e a própria Líder ficam de fora.
  assert.deepEqual(nomes(r), ['Caio', 'Rui', 'Gil']);
  const caio = r.dados[0];
  assert.deepEqual(
    { ...caio, usuario: caio.usuario.nome, confirmadoEm: undefined },
    { usuario: 'Caio', instrumentos: ['Bateria'], nivel: 'Iniciante', regiao: 'Gama', disponibilidade: [], frase: 'Toco há um ano, quero banda de rock.', confirmadoEm: undefined, contatoId: null }
  );

  // A Vaga de Voz não traz ninguém de Bateria
  assert.deepEqual(nomes(await disponiveis(s.lia, s.banda.id, s.vagaDe('Voz'))), []);

  // Integrante, Candidato, Líder de outra Banda e visitante não veem
  assert.equal((await disponiveis(s.ivo, s.banda.id, s.vagaDe('Bateria'))).status, 403);
  assert.equal((await disponiveis(s.caca, s.banda.id, s.vagaDe('Bateria'))).status, 403);
  assert.equal((await disponiveis(s.leo, s.banda.id, s.vagaDe('Bateria'))).status, 403);
  assert.equal((await app.cliente().get(`/api/anuncios/${s.banda.id}/vagas/${s.vagaDe('Bateria')}/disponiveis`)).status, 401);
  // Líder sem Vaga compatível: na Banda dele só há Voz
  assert.deepEqual(nomes(await disponiveis(s.leo, s.outra.id, s.outra.vagasAbertas[0].id)), []);
  // Vaga de outra Banda ou inexistente
  assert.equal((await disponiveis(s.lia, s.banda.id, s.outra.vagasAbertas[0].id)).status, 404);

  // Vaga fechada: ninguém aparece; reaberta, volta
  await s.lia.patch(`/api/anuncios/${s.banda.id}/vagas/${s.vagaDe('Bateria')}`, { aberta: false });
  assert.deepEqual(nomes(await disponiveis(s.lia, s.banda.id, s.vagaDe('Bateria'))), []);
  await s.lia.patch(`/api/anuncios/${s.banda.id}/vagas/${s.vagaDe('Bateria')}`, { aberta: true });

  // A oferta da Bia, retomada, volta a aparecer; a do Teo, confirmada, também
  await s.bia.post('/api/estou-disponivel/pausa', { pausado: false });
  app.avancar(0.01);
  await s.teo.post('/api/estou-disponivel/confirmar');
  assert.deepEqual(nomes(await disponiveis(s.lia, s.banda.id, s.vagaDe('Bateria'))), ['Teo', 'Bia', 'Caio', 'Rui', 'Gil']);
  // Retirada some
  await s.teo.del('/api/estou-disponivel');
  assert.ok(!nomes(await disponiveis(s.lia, s.banda.id, s.vagaDe('Bateria'))).includes('Teo'));
});

test('não há lista pública nem busca: a oferta só aparece na Vaga, e a Líder vê o perfil de quem está na lista', async () => {
  const s = await cenarioDaVaga();
  // A Líder com Vaga compatível vê o perfil; a Líder sem Vaga compatível, não
  assert.equal((await s.lia.get(`/api/perfis/${s.rui.id}`)).status, 200);
  assert.equal((await s.leo.get(`/api/perfis/${s.rui.id}`)).status, 404);
  assert.equal((await s.lia.get(`/api/perfis/${s.bia.id}`)).status, 404, 'oferta pausada não abre o perfil');
  // Nada de rota de listagem de pessoas
  assert.equal((await s.lia.get('/api/estou-disponivel/todos')).status, 404);
  assert.equal((await app.cliente().get('/api/disponiveis')).status, 404);
});


const convidar = (c: ClienteTeste, banda: number, vaga: number, usuarioId: unknown) =>
  c.post(`/api/anuncios/${banda}/vagas/${vaga}/convidar`, { usuarioId });

test('convidar cria a Candidatura já aprovada, com a Conversa aberta e um Aviso; convidar de novo não duplica', async () => {
  const s = await cenarioDaVaga();
  const bateria = s.vagaDe('Bateria');
  await s.rui.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/rui', keys: { p256dh: 'p', auth: 'a' } });
  app.enviados.length = 0;

  const r = await convidar(s.lia, s.banda.id, bateria, s.rui.id);
  assert.equal(r.status, 200);
  const { contatoId } = r.dados;
  await app.aguardarPush();
  assert.equal(app.enviados.length, 1);
  assert.match(app.enviados[0].titulo, /Convite · Trio do Gama/);
  assert.equal(app.enviados[0].url, `/conversa/${contatoId}`);

  const avisos = (await s.rui.get('/api/avisos')).dados;
  assert.deepEqual(avisos.map((a: any) => [a.tipo, a.resumo, a.contatoId, a.titulo]), [['decisao', 'convidado', contatoId, 'Trio do Gama']]);

  const conv = (await s.rui.get('/api/conversas/' + contatoId)).dados;
  assert.equal(conv.origem, 'convite');
  assert.equal(conv.decisao, 'aprovado');
  assert.equal(conv.estadoCandidatura, 'aprovado');
  assert.deepEqual(conv.ativos, ['Bateria']);
  assert.deepEqual(conv.eventos.map((e: any) => [e.tipo, e.de, e.instrumentos]), [['convite', s.lia.id, ['Bateria']]]);
  assert.equal((await s.rui.get('/api/conversas')).dados[0].origem, 'convite');

  // A Líder vê o convidado entre os Candidatos, marcado pela origem, e a lista da Vaga aponta a Conversa
  const cands = (await s.lia.get(`/api/anuncios/${s.banda.id}/interessados`)).dados;
  const doRui = cands.find((c: any) => c.contatoId === contatoId);
  assert.equal(doRui.origem, 'convite');
  assert.equal(doRui.decisao, 'aprovado');
  assert.equal((await disponiveis(s.lia, s.banda.id, bateria)).dados.find((m: any) => m.usuario.nome === 'Rui').contatoId, contatoId);

  // Convidar de novo: mesma Candidatura, nenhum Aviso a mais
  const deNovo = await convidar(s.lia, s.banda.id, bateria, s.rui.id);
  assert.equal(deNovo.status, 200);
  assert.equal(deNovo.dados.contatoId, contatoId);
  assert.equal((await s.rui.get('/api/avisos')).dados.length, 1);
  assert.equal((await s.lia.get(`/api/anuncios/${s.banda.id}/interessados`)).dados.filter((c: any) => c.usuario.id === s.rui.id).length, 1);

  // O músico responde na Conversa, e o resto do fluxo é o da Candidatura (Efetivar)
  assert.equal((await s.rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Topo! Quando é o ensaio?' })).status, 200);
  assert.equal((await s.lia.post(`/api/anuncios/${s.banda.id}/efetivar/${contatoId}`)).status, 200);
  const integrantes = (await s.lia.get(`/api/anuncios/${s.banda.id}`)).dados.integrantes;
  assert.ok(integrantes.some((i: any) => i.nome === 'Rui' && i.instrumento === 'Bateria'));
});

test('convidar reaproveita a Candidatura que o músico já tinha no Anúncio', async () => {
  const s = await cenarioDaVaga();
  const { contatoId } = (await s.gil.post(`/api/anuncios/${s.banda.id}/interesse`, { vagas: [s.vagaDe('Voz')] })).dados;
  const r = await convidar(s.lia, s.banda.id, s.vagaDe('Bateria'), s.gil.id);
  assert.equal(r.status, 200);
  assert.equal(r.dados.contatoId, contatoId);
  const conv = (await s.gil.get('/api/conversas/' + contatoId)).dados;
  assert.equal(conv.origem, 'candidatura');
  assert.equal(conv.decisao, 'aprovado');
  assert.deepEqual(conv.ativos, ['Voz', 'Bateria']);
  assert.equal((await s.gil.get('/api/conversas')).dados.length, 1);
});

test('o músico encerra o convite com "Não tenho interesse", e a Banda não convida de novo', async () => {
  const s = await cenarioDaVaga();
  const { contatoId } = (await convidar(s.lia, s.banda.id, s.vagaDe('Bateria'), s.caio.id)).dados;
  assert.equal((await s.caio.post(`/api/conversas/${contatoId}/encerrar`)).status, 200);
  assert.equal((await s.lia.get('/api/conversas/' + contatoId)).dados.encerrado, 'outro');
  assert.equal((await s.lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Tem certeza?' })).status, 409);
  assert.equal((await convidar(s.lia, s.banda.id, s.vagaDe('Bateria'), s.caio.id)).status, 409);
});

test('só a Líder convida, e só quem está disponível para aquela Vaga; Bloqueio e suspensão impedem o convite', async () => {
  const s = await cenarioDaVaga();
  const bateria = s.vagaDe('Bateria');
  // Quem não é Líder
  assert.equal((await convidar(s.ivo, s.banda.id, bateria, s.rui.id)).status, 403);
  assert.equal((await convidar(s.caca, s.banda.id, bateria, s.rui.id)).status, 403);
  assert.equal((await app.cliente().post(`/api/anuncios/${s.banda.id}/vagas/${bateria}/convidar`, { usuarioId: s.rui.id })).status, 401);
  // Bloqueio nos dois sentidos
  assert.equal((await convidar(s.lia, s.banda.id, bateria, s.dani.id)).status, 403);
  assert.equal((await convidar(s.lia, s.banda.id, bateria, s.edu.id)).status, 403);
  // Conta suspensa, oferta pausada, expirada, de outro instrumento ou sem oferta
  for (const c of [s.fabi, s.bia, s.teo, s.ana, s.caca]) {
    assert.equal((await convidar(s.lia, s.banda.id, bateria, c.id)).status, 404, c.email);
  }
  // Rui não está disponível para Voz
  assert.equal((await convidar(s.lia, s.banda.id, s.vagaDe('Voz'), s.rui.id)).status, 404);
  // Integrante da Banda e a própria Líder
  assert.equal((await convidar(s.lia, s.banda.id, bateria, s.ivo.id)).status, 400);
  assert.equal((await convidar(s.lia, s.banda.id, bateria, s.lia.id)).status, 400);
  // Vaga fechada, de outra Banda e corpo inválido
  await s.lia.patch(`/api/anuncios/${s.banda.id}/vagas/${bateria}`, { aberta: false });
  assert.equal((await convidar(s.lia, s.banda.id, bateria, s.rui.id)).status, 400);
  assert.equal((await convidar(s.lia, s.banda.id, s.outra.vagasAbertas[0].id, s.rui.id)).status, 404);
  assert.equal((await convidar(s.lia, s.banda.id, s.vagaDe('Voz'), 'Rui')).status, 400);
  // Nada disso criou Candidatura
  assert.deepEqual((await s.lia.get(`/api/anuncios/${s.banda.id}/interessados`)).dados.map((c: any) => c.usuario.nome), ['Cacá']);
});
