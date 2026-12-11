// Disponibilidade de turnos (ticket 01): salvar, ler, limpar e validar nos perfis, Estou disponível e Anúncios.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioMusico, type AppTeste } from './apoio.js';

let app: AppTeste;
before(async () => { app = await iniciar(); });
after(() => app.fechar());

test('Perfil começa com disponibilidade vazia, salva/deduplica/limpa turnos e rejeita valor fora da lista', async () => {
  const ana = await novaConta(app, { nome: 'Ana', instrumentos: ['Voz'] });
  assert.deepEqual((await ana.get('/api/sessao')).dados.usuario.disponibilidade, []);
  assert.deepEqual((await ana.get('/api/perfil')).dados.disponibilidade, []);

  // Valor fora da lista dá 400
  const ruim = await ana.put('/api/perfil', {
    nome: 'Ana',
    instrumentos: ['Voz'],
    disponibilidade: ['Madrugada']
  });
  assert.equal(ruim.status, 400);

  // Salva turnos válidos e deduplica repetidos
  const ok = await ana.put('/api/perfil', {
    nome: 'Ana',
    instrumentos: ['Voz'],
    disponibilidade: ['Semana à noite', 'Sábado', 'Sábado']
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.dados.disponibilidade, ['Semana à noite', 'Sábado']);
  assert.deepEqual((await ana.get('/api/sessao')).dados.usuario.disponibilidade, ['Semana à noite', 'Sábado']);
  assert.deepEqual((await ana.get('/api/perfil')).dados.disponibilidade, ['Semana à noite', 'Sábado']);

  // Outro usuário que pode ver o perfil também vê a disponibilidade
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const banda = await publicar(lia, anuncioMusico({ vagas: ['Voz'] }));
  await ana.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] });
  const perfilPublico = await lia.get(`/api/perfis/${ana.id}`);
  assert.equal(perfilPublico.status, 200);
  assert.deepEqual(perfilPublico.dados.disponibilidade, ['Semana à noite', 'Sábado']);

  // Limpar turnos volta a []
  const limpo = await ana.put('/api/perfil', {
    nome: 'Ana',
    instrumentos: ['Voz'],
    disponibilidade: []
  });
  assert.equal(limpo.status, 200);
  assert.deepEqual(limpo.dados.disponibilidade, []);
});

test('Estou disponível salva, atualiza, valida e expõe disponibilidade na lista da Vaga', async () => {
  const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  const banda = await publicar(lia, anuncioMusico({
    titulo: 'Quarteto do Plano',
    regiao: 'Plano Piloto',
    vagas: ['Bateria'],
    disponibilidade: ['Semana à noite', 'Domingo']
  }));
  const vagaId = banda.vagasAbertas[0].id;

  const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Bateria'] });

  // Turno inválido dá 400
  const ruim = await rui.put('/api/estou-disponivel', {
    instrumentos: ['Bateria'],
    nivel: 'Iniciante',
    regiao: 'Plano Piloto',
    disponibilidade: ['Qualquer hora']
  });
  assert.equal(ruim.status, 400);

  // Salva sem enviar disponibilidade: padrão []
  const semTurnos = await rui.put('/api/estou-disponivel', {
    instrumentos: ['Bateria'],
    nivel: 'Iniciante',
    regiao: 'Plano Piloto'
  });
  assert.equal(semTurnos.status, 200);
  assert.deepEqual(semTurnos.dados.disponibilidade, []);

  // Atualiza com turnos válidos
  const comTurnos = await rui.put('/api/estou-disponivel', {
    instrumentos: ['Bateria'],
    nivel: 'Iniciante',
    regiao: 'Plano Piloto',
    disponibilidade: ['Semana (manhã/tarde)', 'Domingo']
  });
  assert.equal(comTurnos.status, 200);
  assert.deepEqual(comTurnos.dados.disponibilidade, ['Semana (manhã/tarde)', 'Domingo']);

  // Lista da Vaga retorna a disponibilidade do músico e a banda continua com a sua
  const lista = await lia.get(`/api/anuncios/${banda.id}/vagas/${vagaId}/disponiveis`);
  assert.equal(lista.status, 200);
  assert.equal(lista.dados.length, 1);
  assert.deepEqual(lista.dados[0].disponibilidade, ['Semana (manhã/tarde)', 'Domingo']);
});

test('Anúncio salva, edita, valida e expõe disponibilidade no Mural, detalhe e Meus anúncios sem esconder bandas', async () => {
  const caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Baixo'] });

  // Turno inválido ao publicar dá 400
  const ruim = await caio.post('/api/anuncios', anuncioMusico({ disponibilidade: ['Feriado'] }));
  assert.equal(ruim.status, 400);

  // Publica um anúncio com disponibilidade e outro sem (como anúncio antigo)
  const a1 = await publicar(caio, anuncioMusico({
    titulo: 'Banda de Sábado',
    disponibilidade: ['Sábado', 'Domingo']
  }));
  const a2 = await publicar(caio, anuncioMusico({
    titulo: 'Banda Sem Turno'
  }));

  assert.deepEqual(a1.disponibilidade, ['Sábado', 'Domingo']);
  assert.deepEqual(a2.disponibilidade, []);

  // Mural traz ambos (não esconde bandas sem turno nem de turno diferente)
  const mural = await caio.get('/api/anuncios');
  assert.equal(mural.status, 200);
  const m1 = mural.dados.find((a: any) => a.id === a1.id);
  const m2 = mural.dados.find((a: any) => a.id === a2.id);
  assert.deepEqual(m1.disponibilidade, ['Sábado', 'Domingo']);
  assert.deepEqual(m2.disponibilidade, []);

  // Meus anúncios também expõe disponibilidade
  const meus = await caio.get('/api/meus-anuncios');
  assert.deepEqual(meus.dados.find((a: any) => a.id === a1.id).disponibilidade, ['Sábado', 'Domingo']);

  // Editar anúncio atualiza e rejeita inválido
  const editRuim = await caio.put(`/api/anuncios/${a1.id}`, {
    ...anuncioMusico(),
    disponibilidade: ['Inválido']
  });
  assert.equal(editRuim.status, 400);

  const editOk = await caio.put(`/api/anuncios/${a1.id}`, {
    ...anuncioMusico({ titulo: 'Banda de Sábado' }),
    disponibilidade: ['Semana à noite']
  });
  assert.equal(editOk.status, 200);
  assert.deepEqual((await caio.get(`/api/anuncios/${a1.id}`)).dados.disponibilidade, ['Semana à noite']);
});
