// Testes de API: banda fechada, convite compartilhável da banda, efetivação de candidato, ensaios/tryouts, presença e anotações (pauta + pós-ensaio).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, anuncioMusico, DIA } from './apoio.js';

let a: Awaited<ReturnType<typeof iniciar>>;
before(async () => { a = await iniciar(); });
after(async () => { await a.fechar(); });

test('banda fechada fica fora do mural, gera link compartilhável e permite integrante agendar ensaio e pauta', async () => {
  const lider = await novaConta(a, { email: 'lider@e.com', nome: 'Líder', instrumentos: ['Bateria'] });
  const bia = await novaConta(a, { email: 'bia@e.com', nome: 'Bia', instrumentos: ['Guitarra'] });
  const estranho = await novaConta(a, { email: 'estranho@e.com', nome: 'Estranho', instrumentos: ['Baixo'] });

  // Cria banda fechada (sem vagas no mural)
  const criar = await lider.post('/api/anuncios', anuncioMusico({ titulo: 'Os Ruídos', fechada: true, vagas: [] }));
  assert.equal(criar.status, 200);
  const bandaId = criar.dados.id;

  // Não aparece no mural público
  const mural = await estranho.get('/api/anuncios');
  assert.equal(mural.dados.some((x: any) => x.id === bandaId), false);

  // Gera link compartilhável da banda e Bia entra como Guitarra
  const linkRes = await lider.post(`/api/anuncios/${bandaId}/convite-banda`);
  assert.equal(linkRes.status, 200);
  const token = linkRes.dados.token;

  const ver = await bia.get(`/api/convite-banda/${token}`);
  assert.equal(ver.status, 200);
  assert.equal(ver.dados.anuncio.titulo, 'Os Ruídos');
  assert.equal(ver.dados.jaIntegrante, false);

  const entrar = await bia.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Guitarra' });
  assert.equal(entrar.status, 200);

  // Bia agora vê a banda em meus-anuncios como integrante
  const bandasBia = await bia.get('/api/meus-anuncios');
  const minha = bandasBia.dados.find((b: any) => b.id === bandaId);
  assert.ok(minha);
  assert.equal(minha.meuPapel, 'integrante');

  // Estranho não pode agendar ensaio
  const negado = await estranho.post('/api/ensaios', {
    anuncioId: bandaId,
    titulo: 'Invasão',
    dataInicio: a.relogio.t + DIA,
    duracaoMin: 120
  });
  assert.equal(negado.status, 403);

  // Bia (integrante vinculada) agenda ensaio com pauta inicial
  const dataEnsaio = a.relogio.t + 2 * DIA;
  const ensRes = await bia.post('/api/ensaios', {
    anuncioId: bandaId,
    titulo: 'Ensaio semanal',
    dataInicio: dataEnsaio,
    duracaoMin: 120,
    localTexto: 'Estúdio 44',
    pautaInicial: 'Passar faixa 2 com metrônomo'
  });
  assert.equal(ensRes.status, 201);
  const ensaioId = ensRes.dados.id;

  // Líder recebeu aviso e tem 1 ensaio pendente
  const contLider = await lider.get('/api/avisos/contagem');
  assert.equal(contLider.dados.ensaiosPendentes, 1);

  const listaLider = await lider.get('/api/ensaios');
  const ens = listaLider.dados.find((e: any) => e.id === ensaioId);
  assert.ok(ens);
  assert.equal(ens.meuStatus, 'pendente');
  assert.equal(ens.notas.length, 1);
  assert.equal(ens.notas[0].momento, 'pauta');
  assert.equal(ens.notas[0].concluido, false);

  // Líder marca pauta como concluída e confirma presença
  const toggle = await lider.patch(`/api/ensaios/${ensaioId}/notas/${ens.notas[0].id}`, { concluido: true });
  assert.equal(toggle.status, 200);
  const pres = await lider.post(`/api/ensaios/${ensaioId}/presenca`, { status: 'confirmado' });
  assert.equal(pres.status, 200);

  // Adiciona anotação pós-ensaio
  const pos = await lider.post(`/api/ensaios/${ensaioId}/notas`, {
    momento: 'pos_ensaio',
    texto: 'Refrão ficou redondo com metrônomo!'
  });
  assert.equal(pos.status, 201);

  const listaDepois = await bia.get('/api/ensaios');
  const ensDepois = listaDepois.dados.find((e: any) => e.id === ensaioId);
  assert.equal(ensDepois.notas.find((n: any) => n.momento === 'pauta').concluido, true);
  assert.equal(ensDepois.notas.find((n: any) => n.momento === 'pos_ensaio').texto, 'Refrão ficou redondo com metrônomo!');
});

test('tryout com candidato aprovado aparece em Avisos e Conversa, confirma presença e efetiva na banda', async () => {
  const bandaDono = await novaConta(a, { email: 'dono@e.com', nome: 'Dono', instrumentos: ['Voz'] });
  const cand = await novaConta(a, { email: 'cand@e.com', nome: 'Lucas', instrumentos: ['Baixo', 'Teclado'] });

  const criar = await bandaDono.post('/api/anuncios', anuncioMusico({ titulo: 'Fúria Cinza', vagas: ['Baixo'] }));
  const anuncioId = criar.dados.id;
  const det = await cand.get(`/api/anuncios/${anuncioId}`);
  const vagaId = det.dados.vagasAbertas[0].id;

  const candidatar = await cand.post(`/api/anuncios/${anuncioId}/interesse`, { vagas: [vagaId] });
  const contatoId = candidatar.dados.contatoId;

  // Não pode convidar para tryout antes de aprovar
  const antesAprovar = await bandaDono.post('/api/ensaios', {
    anuncioId,
    titulo: 'Tryout cedo demais',
    dataInicio: a.relogio.t + DIA,
    duracaoMin: 90,
    candidatos: [{ contatoId, instrumentos: ['Baixo'] }]
  });
  assert.equal(antesAprovar.status, 400);

  // Aprova candidato e agenda tryout testando 2 instrumentos
  await bandaDono.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' });
  const semTryout = (await bandaDono.get(`/api/anuncios/${anuncioId}/interessados`)).dados.find((i: any) => i.contatoId === contatoId);
  assert.equal(semTryout.comTryout, false);
  const tryout = await bandaDono.post('/api/ensaios', {
    anuncioId,
    titulo: 'Tryout de Baixo e Teclado',
    dataInicio: a.relogio.t + 3 * DIA,
    duracaoMin: 120,
    localTexto: 'Estúdio Garagem',
    candidatos: [{ contatoId, instrumentos: ['Baixo', 'Teclado'] }]
  });
  assert.equal(tryout.status, 201);
  const ensaioId = tryout.dados.id;
  const comTryout = (await bandaDono.get(`/api/anuncios/${anuncioId}/interessados`)).dados.find((i: any) => i.contatoId === contatoId);
  assert.equal(comTryout.comTryout, true);

  // Candidato vê convite em Avisos (com objeto ensaio) e cartão na Conversa
  const avisosCand = await cand.get('/api/avisos');
  const avEnsaio = avisosCand.dados.find((x: any) => x.tipo === 'ensaio' && x.ensaioId === ensaioId);
  assert.ok(avEnsaio);
  assert.equal(avEnsaio.ensaio.meuStatus, 'pendente');
  assert.deepEqual(avEnsaio.ensaio.instrumentos, ['Baixo', 'Teclado']);

  const convCand = await cand.get(`/api/conversas/${contatoId}`);
  assert.equal(convCand.dados.proximoEnsaio.id, ensaioId);
  assert.equal(convCand.dados.proximoEnsaio.meuStatus, 'pendente');

  // Candidato confirma presença
  const okPres = await cand.post(`/api/ensaios/${ensaioId}/presenca`, { status: 'confirmado' });
  assert.equal(okPres.status, 200);
  const convDepois = await bandaDono.get(`/api/conversas/${contatoId}`);
  assert.equal(convDepois.dados.proximoEnsaio.status, 'confirmado');

  // Líder efetiva Lucas como integrante oficial da banda
  const ef = await bandaDono.post(`/api/anuncios/${anuncioId}/efetivar/${contatoId}`);
  assert.equal(ef.status, 200);

  const bandasLucas = await cand.get('/api/meus-anuncios');
  assert.equal(bandasLucas.dados.some((b: any) => b.id === anuncioId && b.meuPapel === 'integrante'), true);

  // Cancelamento remove da lista ativa
  const canc = await bandaDono.del(`/api/ensaios/${ensaioId}`);
  assert.equal(canc.status, 200);
  const aposCancelar = (await bandaDono.get(`/api/anuncios/${anuncioId}/interessados`)).dados.find((i: any) => i.contatoId === contatoId);
  assert.equal(aposCancelar?.comTryout ?? false, false);
  const listaAposCanc = await bandaDono.get('/api/ensaios');
  assert.equal(listaAposCanc.dados.some((e: any) => e.id === ensaioId), false);
});
