// Quem pode o quê na Banda: uma linha da tabela do ADR 0002 por teste, com o caso permitido e o negado,
// para Líder, Integrante, aceito (convite de formação sem confirmação), ex-Integrante, Candidato aprovado e estranho.
process.env.TZ = 'UTC';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, anuncioMusico, DIA, type AppTeste, type ClienteTeste } from './apoio.js';

let a: AppTeste;
before(async () => { a = await iniciar(); });
after(async () => { await a.fechar(); });

interface Cenario {
  bandaId: number;
  lider: ClienteTeste;
  integrante: ClienteTeste;
  aceito: ClienteTeste;
  ex: ClienteTeste;
  candidato: ClienteTeste;
  estranho: ClienteTeste;
  contatoId: number;
  vagaId: number;
  /** Quem não é nem Líder nem Integrante, na ordem em que os testes tentam. */
  semAcesso: [string, ClienteTeste][];
}

async function cenario(titulo: string): Promise<Cenario> {
  const [lider, integrante, aceito, ex, candidato, estranho] = await Promise.all(
    ['Lia', 'Ivo', 'Ana', 'Eli', 'Cadu', 'Edu'].map(nome => novaConta(a, { nome, instrumentos: ['Guitarra'] }))
  );
  const criar = await lider.post('/api/anuncios', anuncioMusico({ titulo, vagas: ['Voz'] }));
  assert.equal(criar.status, 200);
  const bandaId = criar.dados.id as number;

  const { token } = (await lider.post(`/api/anuncios/${bandaId}/convite-banda`)).dados;
  assert.equal((await integrante.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Guitarra' })).status, 200);
  assert.equal((await ex.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Baixo' })).status, 200);
  const vinculoEx = (await ex.get('/api/vinculos')).dados.find((v: any) => v.anuncioId === bandaId);
  assert.equal((await ex.del(`/api/vinculos/${vinculoEx.id}`)).status, 200);

  const detalhe = (await lider.get(`/api/anuncios/${bandaId}`)).dados;
  const baixo = detalhe.integrantes.find((i: any) => i.instrumento === 'Baixo' && i.estado === 'sem-conta');
  const convite = (await lider.post(`/api/anuncios/${bandaId}/integrantes/${baixo.id}/convite`)).dados.token;
  assert.equal((await aceito.post(`/api/convites/${convite}/aceitar`, { aparecer: true })).status, 200);

  const vagaId = detalhe.vagas[0].id as number;
  const cand = await candidato.post(`/api/anuncios/${bandaId}/interesse`, { vagas: [vagaId] });
  assert.equal(cand.status, 200);
  const contatoId = cand.dados.contatoId as number;
  assert.equal((await lider.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' })).status, 200);

  return {
    bandaId, lider, integrante, aceito, ex, candidato, estranho, contatoId, vagaId,
    semAcesso: [['aceito', aceito], ['ex-Integrante', ex], ['Candidato aprovado', candidato], ['estranho', estranho]]
  };
}

const negado = (papel: string, r: { status: number; dados: any }) => {
  assert.ok(r.status === 403 || r.status === 404, `${papel} deveria ser negado, veio ${r.status}: ${JSON.stringify(r.dados)}`);
  assert.equal(typeof r.dados.erro, 'string');
};

const marcar = (c: ClienteTeste, bandaId: number, extra: Record<string, unknown> = {}) =>
  c.post('/api/ensaios', { anuncioId: bandaId, titulo: 'Ensaio', dataInicio: a.relogio.t + 2 * DIA, duracaoMin: 90, ...extra });

test('ADR 0002 · Líder gerencia Vagas; ninguém mais', async () => {
  const c = await cenario('Papéis · Vagas');
  for (const [papel, quem] of [['Integrante', c.integrante] as [string, ClienteTeste], ...c.semAcesso]) {
    negado(papel, await quem.post(`/api/anuncios/${c.bandaId}/vagas`, { instrumento: 'Bateria' }));
    negado(papel, await quem.patch(`/api/anuncios/${c.bandaId}/vagas/${c.vagaId}`, { aberta: false }));
  }
  assert.equal((await c.lider.post(`/api/anuncios/${c.bandaId}/vagas`, { instrumento: 'Bateria' })).status, 200);
  assert.equal((await c.lider.patch(`/api/anuncios/${c.bandaId}/vagas/${c.vagaId}`, { aberta: true })).status, 200);
});

test('ADR 0002 · Líder decide Candidaturas e vê quem se candidatou; ninguém mais', async () => {
  const c = await cenario('Papéis · Candidaturas');
  for (const [papel, quem] of [['Integrante', c.integrante], ['aceito', c.aceito], ['ex-Integrante', c.ex], ['estranho', c.estranho]] as [string, ClienteTeste][]) {
    negado(papel, await quem.post(`/api/conversas/${c.contatoId}/decisao`, { decisao: 'recusado' }));
    negado(papel, await quem.get(`/api/anuncios/${c.bandaId}/interessados`));
  }
  // O próprio Candidato participa da Conversa, mas não decide a própria Candidatura.
  negado('Candidato aprovado', await c.candidato.post(`/api/conversas/${c.contatoId}/decisao`, { decisao: 'aprovado' }));
  negado('Candidato aprovado', await c.candidato.get(`/api/anuncios/${c.bandaId}/interessados`));
  assert.equal((await c.lider.get(`/api/anuncios/${c.bandaId}/interessados`)).status, 200);
  assert.equal((await c.lider.post(`/api/conversas/${c.contatoId}/decisao`, { decisao: 'recusado' })).status, 200);
});

test('ADR 0002 · Líder efetiva Candidato aprovado; ninguém mais', async () => {
  const c = await cenario('Papéis · Efetivar');
  for (const [papel, quem] of [['Integrante', c.integrante] as [string, ClienteTeste], ...c.semAcesso]) {
    negado(papel, await quem.post(`/api/anuncios/${c.bandaId}/efetivar/${c.contatoId}`));
  }
  assert.equal((await c.lider.post(`/api/anuncios/${c.bandaId}/efetivar/${c.contatoId}`)).status, 200);
  // Efetivado, o Candidato passa a ser Integrante e agenda ensaios.
  assert.equal((await marcar(c.candidato, c.bandaId)).status, 201);
});

test('ADR 0002 · Líder gera Convites de formação e confirma vínculo; ninguém mais', async () => {
  const c = await cenario('Papéis · Convites');
  const detalhe = (await c.lider.get(`/api/anuncios/${c.bandaId}`)).dados;
  const guitarra = detalhe.integrantes.find((i: any) => i.instrumento === 'Guitarra' && i.estado === 'sem-conta');
  const aceito = detalhe.integrantes.find((i: any) => i.estado === 'aceito');
  for (const [papel, quem] of [['Integrante', c.integrante] as [string, ClienteTeste], ...c.semAcesso]) {
    negado(papel, await quem.post(`/api/anuncios/${c.bandaId}/integrantes/${guitarra.id}/convite`));
    negado(papel, await quem.post(`/api/anuncios/${c.bandaId}/integrantes/${aceito.id}/confirmar`));
    negado(papel, await quem.post(`/api/anuncios/${c.bandaId}/integrantes`, { instrumento: 'Teclado', nome: 'Zé' }));
  }
  assert.equal((await c.lider.post(`/api/anuncios/${c.bandaId}/integrantes/${guitarra.id}/convite`)).status, 200);
  assert.equal((await c.lider.post(`/api/anuncios/${c.bandaId}/integrantes/${aceito.id}/confirmar`)).status, 200);
});

test('ADR 0002 · só o Líder gera o Link da banda', async () => {
  const c = await cenario('Papéis · Link da banda');
  for (const [papel, quem] of [['Integrante', c.integrante] as [string, ClienteTeste], ...c.semAcesso]) {
    negado(papel, await quem.post(`/api/anuncios/${c.bandaId}/convite-banda`));
  }
  assert.equal((await c.lider.post(`/api/anuncios/${c.bandaId}/convite-banda`)).status, 200);
});

test('ADR 0002 · Líder e Integrante marcam e editam Ensaio; ninguém mais', async () => {
  const c = await cenario('Papéis · Marcar e editar');
  for (const [papel, quem] of c.semAcesso) negado(papel, await marcar(quem, c.bandaId));
  const doLider = await marcar(c.lider, c.bandaId);
  assert.equal(doLider.status, 201);
  const doIntegrante = await marcar(c.integrante, c.bandaId, { titulo: 'Do Integrante' });
  assert.equal(doIntegrante.status, 201);

  for (const [papel, quem] of c.semAcesso) {
    negado(papel, await quem.patch(`/api/ensaios/${doLider.dados.id}`, { titulo: 'Invasão' }));
  }
  assert.equal((await c.integrante.patch(`/api/ensaios/${doLider.dados.id}`, { titulo: 'Editado pelo Integrante' })).status, 200);
  assert.equal((await c.lider.patch(`/api/ensaios/${doIntegrante.dados.id}`, { titulo: 'Editado pelo Líder' })).status, 200);
});

test('ADR 0002 · Líder e Integrante escrevem na Pauta e no Pós-ensaio; ninguém mais', async () => {
  const c = await cenario('Papéis · Anotações');
  const ensaio = (await marcar(c.lider, c.bandaId)).dados.id;
  for (const momento of ['pauta', 'pos_ensaio']) {
    for (const [papel, quem] of c.semAcesso) {
      negado(papel, await quem.post(`/api/ensaios/${ensaio}/notas`, { momento, texto: 'Invasão' }));
    }
    assert.equal((await c.lider.post(`/api/ensaios/${ensaio}/notas`, { momento, texto: 'Do Líder' })).status, 201);
    const nota = await c.integrante.post(`/api/ensaios/${ensaio}/notas`, { momento, texto: 'Do Integrante' });
    assert.equal(nota.status, 201);
    for (const [papel, quem] of c.semAcesso) {
      negado(papel, await quem.patch(`/api/ensaios/${ensaio}/notas/${nota.dados.id}`, { concluido: true }));
    }
    assert.equal((await c.integrante.patch(`/api/ensaios/${ensaio}/notas/${nota.dados.id}`, { concluido: true })).status, 200);
  }
});

test('ADR 0002 · cancelar Ensaio é de quem marcou ou do Líder', async () => {
  const c = await cenario('Papéis · Cancelar');
  const outro = await novaConta(a, { nome: 'Outro', instrumentos: ['Baixo'] });
  const { token } = (await c.lider.post(`/api/anuncios/${c.bandaId}/convite-banda`)).dados;
  assert.equal((await outro.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Baixo' })).status, 200);

  const doIntegrante = (await marcar(c.integrante, c.bandaId, { titulo: 'Do Integrante' })).dados.id;
  const doLider = (await marcar(c.lider, c.bandaId, { titulo: 'Do Líder' })).dados.id;

  // Integrante que não marcou: 403, e o Ensaio segue na agenda.
  const r = await outro.del(`/api/ensaios/${doIntegrante}`);
  assert.equal(r.status, 403);
  assert.equal((await outro.del(`/api/ensaios/${doLider}`)).status, 403);
  for (const [papel, quem] of c.semAcesso) negado(papel, await quem.del(`/api/ensaios/${doIntegrante}`));
  const lista = (await c.lider.get('/api/ensaios')).dados;
  assert.ok(lista.some((e: any) => e.id === doIntegrante) && lista.some((e: any) => e.id === doLider));

  // Quem marcou cancela o seu; o Líder cancela o de outra pessoa.
  assert.equal((await c.integrante.del(`/api/ensaios/${doIntegrante}`)).status, 200);
  assert.equal((await c.integrante.del(`/api/ensaios/${doLider}`)).status, 403);
  assert.equal((await c.lider.del(`/api/ensaios/${doLider}`)).status, 200);
  const outroEnsaio = (await marcar(c.integrante, c.bandaId, { titulo: 'Outro do Integrante' })).dados.id;
  assert.equal((await c.lider.del(`/api/ensaios/${outroEnsaio}`)).status, 200);
});

test('ADR 0002 · a tela recebe podeCancelar só para quem marcou e para o Líder', async () => {
  const c = await cenario('Papéis · podeCancelar');
  const outro = await novaConta(a, { nome: 'Outro', instrumentos: ['Baixo'] });
  const { token } = (await c.lider.post(`/api/anuncios/${c.bandaId}/convite-banda`)).dados;
  assert.equal((await outro.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Baixo' })).status, 200);
  const id = (await marcar(c.integrante, c.bandaId)).dados.id;
  const pode = async (quem: ClienteTeste) => (await quem.get('/api/ensaios')).dados.find((e: any) => e.id === id).podeCancelar;
  assert.equal(await pode(c.integrante), true);
  assert.equal(await pode(c.lider), true);
  assert.equal(await pode(outro), false);
});

test('ADR 0002 · Líder remove anotação de outra pessoa; Integrante só a própria', async () => {
  const c = await cenario('Papéis · Remover anotação');
  const outro = await novaConta(a, { nome: 'Outro', instrumentos: ['Baixo'] });
  const { token } = (await c.lider.post(`/api/anuncios/${c.bandaId}/convite-banda`)).dados;
  assert.equal((await outro.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Baixo' })).status, 200);
  const ensaio = (await marcar(c.lider, c.bandaId)).dados.id;
  const nova = async (quem: ClienteTeste) =>
    (await quem.post(`/api/ensaios/${ensaio}/notas`, { momento: 'pos_ensaio', texto: 'Anotação' })).dados.id as number;

  const doIntegrante = await nova(c.integrante);
  assert.equal((await outro.del(`/api/ensaios/${ensaio}/notas/${doIntegrante}`)).status, 403);
  for (const [papel, quem] of c.semAcesso) negado(papel, await quem.del(`/api/ensaios/${ensaio}/notas/${doIntegrante}`));
  assert.equal((await c.lider.del(`/api/ensaios/${ensaio}/notas/${doIntegrante}`)).status, 200);

  const propria = await nova(c.integrante);
  assert.equal((await c.integrante.del(`/api/ensaios/${ensaio}/notas/${propria}`)).status, 200);
});

test('ADR 0002 · Presença: Integrante (inclusive quem entrou depois) e Candidato chamado respondem; ninguém mais', async () => {
  const c = await cenario('Papéis · Presença');
  const cenaTryout = await marcar(c.lider, c.bandaId, { titulo: 'Tryout', candidatos: [{ contatoId: c.contatoId, instrumentos: ['Voz'] }] });
  assert.equal(cenaTryout.status, 201);
  const id = cenaTryout.dados.id;
  const responder = (quem: ClienteTeste) => quem.post(`/api/ensaios/${id}/presenca`, { status: 'confirmado' });

  for (const [papel, quem] of [['aceito', c.aceito], ['ex-Integrante', c.ex], ['estranho', c.estranho]] as [string, ClienteTeste][]) {
    negado(papel, await responder(quem));
  }
  assert.equal((await responder(c.lider)).status, 200);
  assert.equal((await responder(c.integrante)).status, 200);
  assert.equal((await responder(c.candidato)).status, 200);

  // Quem entra na Banda depois de o Ensaio ser marcado também responde.
  const tarde = await novaConta(a, { nome: 'Tarde', instrumentos: ['Baixo'] });
  const { token } = (await c.lider.post(`/api/anuncios/${c.bandaId}/convite-banda`)).dados;
  assert.equal((await tarde.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Baixo' })).status, 200);
  assert.equal((await responder(tarde)).status, 200);
});

test('ADR 0002 · Candidato aprovado sem chamada para o Tryout não responde Presença', async () => {
  const c = await cenario('Papéis · Presença sem chamada');
  const id = (await marcar(c.lider, c.bandaId)).dados.id;
  negado('Candidato aprovado', await c.candidato.post(`/api/ensaios/${id}/presenca`, { status: 'confirmado' }));
});

test('quem aceitou o convite de formação vê o Anúncio da Banda fechada, mas o estranho não', async () => {
  const lider = await novaConta(a, { nome: 'Lia' });
  const aceito = await novaConta(a, { nome: 'Ana', instrumentos: ['Baixo'] });
  const estranho = await novaConta(a, { nome: 'Edu' });
  const criar = await lider.post('/api/anuncios', anuncioMusico({ titulo: 'Banda fechada papéis', fechada: true, vagas: [] }));
  const id = criar.dados.id;
  const baixo = (await lider.get(`/api/anuncios/${id}`)).dados.integrantes.find((i: any) => i.instrumento === 'Baixo');
  const { token } = (await lider.post(`/api/anuncios/${id}/integrantes/${baixo.id}/convite`)).dados;
  assert.equal((await aceito.post(`/api/convites/${token}/aceitar`, { aparecer: true })).status, 200);
  assert.equal((await aceito.get(`/api/anuncios/${id}`)).status, 200);
  assert.equal((await estranho.get(`/api/anuncios/${id}`)).status, 404);
  assert.equal((await aceito.get('/api/meus-anuncios')).dados.some((b: any) => b.id === id), false);
});
