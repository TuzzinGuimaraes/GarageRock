// Salas de ensaio, bloqueios, reservas com aprovação atômica, recusa com sugestões em 1 toque, agenda e métricas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { FUSO_BRASILIA, instanteDe } from '../../shared/tempo.js';
import { expedientePadraoSemana } from '../../shared/escola-agenda.js';
import { anuncioMusico, iniciar, novaConta, publicar, type AppTeste } from './apoio.js';

async function promoverAdmin(app: AppTeste, id: number) {
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, id));
}

async function prepararEscola(app: AppTeste) {
  const admin = await novaConta(app, { nome: 'Admin', email: 'admin.salas@gr.com' });
  await promoverAdmin(app, admin.id!);
  const gest = await novaConta(app, { nome: 'Marina Secretaria', email: 'marina.salas@escola.com' });
  const esc = (await admin.post('/api/admin/escolas', {
    nome: 'Acorde Brasília', regiao: 'Plano Piloto', gestorEmail: gest.email
  })).dados;
  return { admin, gest, esc };
}

test('CRUD de salas, bloqueios semanais/pontuais, acesso exclusivo a alunos vinculados e validações no agendamento', async () => {
  const app = await iniciar();
  try {
    const { gest, esc } = await prepararEscola(app);
    const aluna = await novaConta(app, { nome: 'Lia Aluna', email: 'lia.aluna@ex.com', instrumentos: ['Guitarra'] });
    const externo = await novaConta(app, { nome: 'João Externo', email: 'joao.ext@ex.com', instrumentos: ['Baixo'] });
    await gest.post(`/api/escola/${esc.id}/alunos/vincular`, { email: aluna.email });

    // Criar sala ativa e sala inativa
    const s1 = await gest.post(`/api/escola/${esc.id}/salas`, {
      nome: 'Sala 1 · Bateria',
      capacidade: 5,
      equipamentos: 'Bateria Mapex + 2 amps',
      expediente: expedientePadraoSemana()
    });
    assert.equal(s1.status, 201);
    const salaId = s1.dados.id;

    const s2 = await gest.post(`/api/escola/${esc.id}/salas`, {
      nome: 'Sala 2 · Revisão',
      capacidade: 3,
      equipamentos: 'Piano vertical',
      expediente: expedientePadraoSemana()
    });
    assert.equal(s2.status, 201);
    assert.equal((await gest.patch(`/api/escola/${esc.id}/salas/${s2.dados.id}`, { ativa: false })).status, 200);

    // Bloqueio semanal (Qua 18:00–20:00) e pontual (Sex 18/12 14:00–16:00)
    const bSem = await gest.post(`/api/escola/${esc.id}/salas/${salaId}/bloqueios`, {
      tipo: 'semanal', motivo: 'Aula de bateria', diaSemana: 3, horaInicioMin: 18 * 60, horaFimMin: 20 * 60
    });
    assert.equal(bSem.status, 201);
    const bPon = await gest.post(`/api/escola/${esc.id}/salas/${salaId}/bloqueios`, {
      tipo: 'pontual',
      motivo: 'Manutenção',
      inicioEm: instanteDe('2026-12-18', '14:00', { fuso: FUSO_BRASILIA }),
      fimEm: instanteDe('2026-12-18', '16:00', { fuso: FUSO_BRASILIA })
    });
    assert.equal(bPon.status, 201);

    // Aluna enxerga apenas a sala ativa; externo não vê nenhuma sala da escola
    const salasAluna = await aluna.get('/api/minhas-escolas/salas');
    assert.equal(salasAluna.status, 200);
    assert.equal(salasAluna.dados.length, 1);
    assert.equal(salasAluna.dados[0].id, salaId);
    assert.equal((await externo.get('/api/minhas-escolas/salas')).dados.length, 0);

    const bandaAluna = await publicar(aluna);
    const bandaExterno = await publicar(externo);
    const qua16 = instanteDe('2026-12-16', '16:00', { fuso: FUSO_BRASILIA });

    // Externo recebe 403 tentando reservar sala da escola
    assert.equal((await externo.post('/api/ensaios', {
      anuncioId: bandaExterno.id, titulo: 'Tentativa externa', dataInicio: qua16, duracaoMin: 120, salaId
    })).status, 403);

    // Recorrente em sala da escola → 400
    assert.equal((await aluna.post('/api/ensaios', {
      anuncioId: bandaAluna.id, titulo: 'Recorrente', dataInicio: qua16, duracaoMin: 120, salaId, repetir: true
    })).status, 400);

    // Fora do expediente (domingo) → 400
    const dom15 = instanteDe('2026-12-13', '15:00', { fuso: FUSO_BRASILIA });
    assert.equal((await aluna.post('/api/ensaios', {
      anuncioId: bandaAluna.id, titulo: 'Domingo', dataInicio: dom15, duracaoMin: 120, salaId
    })).status, 400);

    // Conflito com bloqueio semanal (Qua 17:00–19:00 bate em 18:00–20:00) → 409
    assert.equal((await aluna.post('/api/ensaios', {
      anuncioId: bandaAluna.id, titulo: 'Em cima da aula',
      dataInicio: instanteDe('2026-12-16', '17:00', { fuso: FUSO_BRASILIA }), duracaoMin: 120, salaId
    })).status, 409);

    // Conflito com bloqueio pontual (Sex 15:00–17:00 bate em 14:00–16:00) → 409
    assert.equal((await aluna.post('/api/ensaios', {
      anuncioId: bandaAluna.id, titulo: 'Em cima da manutenção',
      dataInicio: instanteDe('2026-12-18', '15:00', { fuso: FUSO_BRASILIA }), duracaoMin: 120, salaId
    })).status, 409);

    // Horário livre dentro do expediente (Qua 16:00–18:00) → 201 pendente + Aviso para gestora
    const ok = await aluna.post('/api/ensaios', {
      anuncioId: bandaAluna.id, titulo: 'Ensaio válido', dataInicio: qua16, duracaoMin: 120, salaId
    });
    assert.equal(ok.status, 201);
    const ensaiosAluna = await aluna.get('/api/ensaios');
    const reservado = ensaiosAluna.dados.find((e: any) => e.id === ok.dados.id);
    assert.equal(reservado.salaId, salaId);
    assert.equal(reservado.reservaStatus, 'pendente');

    const avisosGest = await gest.get('/api/avisos');
    assert.ok(avisosGest.dados.some((a: any) => a.evento === 'reserva-solicitada'));

    // Remover bloqueio pontual libera o horário
    assert.equal((await gest.del(`/api/escola/${esc.id}/bloqueios/${bPon.dados.id}`)).status, 200);
    const agoraLivre = await aluna.post('/api/ensaios', {
      anuncioId: bandaAluna.id, titulo: 'Agora livre',
      dataInicio: instanteDe('2026-12-18', '14:00', { fuso: FUSO_BRASILIA }), duracaoMin: 120, salaId
    });
    assert.equal(agoraLivre.status, 201);
  } finally {
    await app.fechar();
  }
});

test('aprovação atômica em concorrência, recusa com sugestões, aceite em 1 toque, edição volta pendente e cancelar libera', async () => {
  const app = await iniciar();
  try {
    const { gest, esc } = await prepararEscola(app);
    const lia = await novaConta(app, { nome: 'Lia', email: 'lia.r@ex.com' });
    const caio = await novaConta(app, { nome: 'Caio', email: 'caio.r@ex.com' });
    await gest.post(`/api/escola/${esc.id}/alunos/vincular`, { email: lia.email });
    await gest.post(`/api/escola/${esc.id}/alunos/vincular`, { email: caio.email });

    const sala = (await gest.post(`/api/escola/${esc.id}/salas`, {
      nome: 'Sala Principal', capacidade: 6, equipamentos: 'PA completo', expediente: expedientePadraoSemana()
    })).dados;

    const bandaLia = await publicar(lia, anuncioMusico({ titulo: 'Trio Lia', vagas: ['Voz'] }));
    const bandaCaio = await publicar(caio, anuncioMusico({ titulo: 'Quarteto Caio', estilos: ['Jazz'], vagas: ['Bateria'] }));

    const qua16 = instanteDe('2026-12-16', '16:00', { fuso: FUSO_BRASILIA });
    const qua1630 = instanteDe('2026-12-16', '16:30', { fuso: FUSO_BRASILIA });
    const e1 = (await lia.post('/api/ensaios', { anuncioId: bandaLia.id, titulo: 'Ensaio Lia', dataInicio: qua16, duracaoMin: 120, salaId: sala.id })).dados;
    const e2 = (await caio.post('/api/ensaios', { anuncioId: bandaCaio.id, titulo: 'Ensaio Caio', dataInicio: qua1630, duracaoMin: 120, salaId: sala.id })).dados;

    // Fila sinaliza conflito entre os dois pedidos pendentes
    const fila = await gest.get(`/api/escola/${esc.id}/reservas?status=pendente`);
    assert.equal(fila.dados.length, 2);
    assert.ok(fila.dados[0].conflitos.length >= 1);

    // Aprovação concorrente: só 1 aprova (200), a outra falha com 409!
    const [r1, r2] = await Promise.all([
      gest.post(`/api/escola/${esc.id}/reservas/${e1.id}/aprovar`),
      gest.post(`/api/escola/${esc.id}/reservas/${e2.id}/aprovar`)
    ]);
    assert.deepEqual([r1.status, r2.status].sort((a, b) => a - b), [200, 409]);
    const idAprovada = r1.status === 200 ? e1.id : e2.id;
    const idRestante = r1.status === 200 ? e2.id : e1.id;
    const clienteAprovado = r1.status === 200 ? lia : caio;
    const clienteRestante = r1.status === 200 ? caio : lia;

    // Recusar sem justificativa → 400
    assert.equal((await gest.post(`/api/escola/${esc.id}/reservas/${idRestante}/recusar`, { justificativa: 'curta' })).status, 400);

    // Recusar com justificativa + 2 sugestões livres
    const qui16 = instanteDe('2026-12-17', '16:00', { fuso: FUSO_BRASILIA });
    const sex16 = instanteDe('2026-12-18', '16:00', { fuso: FUSO_BRASILIA });
    const rec = await gest.post(`/api/escola/${esc.id}/reservas/${idRestante}/recusar`, {
      justificativa: 'A sala já foi confirmada para outra banda neste horário.',
      sugestoes: [
        { salaId: sala.id, dataInicio: qui16, duracaoMin: 120 },
        { salaId: sala.id, dataInicio: sex16, duracaoMin: 120 }
      ]
    });
    assert.equal(rec.status, 200);

    // Integrante vê recusa + sugestões no app e recebe Aviso
    const listaRest = await clienteRestante.get('/api/ensaios');
    const ensRec = listaRest.dados.find((x: any) => x.id === idRestante);
    assert.equal(ensRec.reservaStatus, 'recusada');
    assert.match(ensRec.reservaJustificativa, /outra banda/);
    assert.equal(ensRec.sugestoesHorario.length, 2);
    assert.ok((await clienteRestante.get('/api/avisos')).dados.some((a: any) => a.evento === 'reserva-recusada'));

    // Não-Integrante recebe 403 tentando aceitar sugestão de outra banda
    const sugId = ensRec.sugestoesHorario[0].id;
    const naoIntegrante = await clienteAprovado.post(`/api/ensaios/${idRestante}/sugestoes/${sugId}/aceitar`);
    assert.equal(naoIntegrante.status, 403);

    // Aceitar sugestão em 1 toque remarca e aprova atomicamente e avisa gestora com evento específico!
    const aceita = await clienteRestante.post(`/api/ensaios/${idRestante}/sugestoes/${sugId}/aceitar`);
    assert.equal(aceita.status, 200);
    const aposAceite = (await clienteRestante.get('/api/ensaios')).dados.find((x: any) => x.id === idRestante);
    assert.equal(aposAceite.reservaStatus, 'aprovada');
    assert.equal(aposAceite.dataInicio, qui16);
    assert.ok((await gest.get('/api/avisos')).dados.some((a: any) => a.evento === 'reserva-sugestao-aceita'));

    // Sugestão no passado → 400; status/semana inválidos → 400
    assert.equal((await gest.post(`/api/escola/${esc.id}/reservas/${idAprovada}/recusar`, {
      justificativa: 'Tentando sugerir data que já passou.',
      sugestoes: [{ salaId: sala.id, dataInicio: app.relogio.t - 3_600_000, duracaoMin: 120 }]
    })).status, 400);
    assert.equal((await gest.get(`/api/escola/${esc.id}/reservas?status=invalido`)).status, 400);
    assert.equal((await gest.get(`/api/escola/${esc.id}/agenda?semana=invalida`)).status, 400);

    // Gestor de outra escola recebe 403 em salas, bloqueios e reservas da Escola A
    const outraGest = await novaConta(app, { nome: 'Outra Gestora', email: 'outra.gest@escola.com' });
    assert.equal((await outraGest.get(`/api/escola/${esc.id}/salas`)).status, 403);
    assert.equal((await outraGest.post(`/api/escola/${esc.id}/salas/${sala.id}/bloqueios`, {
      tipo: 'semanal', motivo: 'Invasão', diaSemana: 1, horaInicioMin: 600, horaFimMin: 660
    })).status, 403);
    assert.equal((await outraGest.get(`/api/escola/${esc.id}/reservas`)).status, 403);

    // Editar título mantém aprovada; editar data/duração volta para pendente
    await clienteAprovado.patch(`/api/ensaios/${idAprovada}`, { titulo: 'Título novo' });
    assert.equal((await clienteAprovado.get('/api/ensaios')).dados.find((x: any) => x.id === idAprovada).reservaStatus, 'aprovada');

    const sab10 = instanteDe('2026-12-19', '10:00', { fuso: FUSO_BRASILIA });
    await clienteAprovado.patch(`/api/ensaios/${idAprovada}`, { dataInicio: sab10 });
    assert.equal((await clienteAprovado.get('/api/ensaios')).dados.find((x: any) => x.id === idAprovada).reservaStatus, 'pendente');

    // Cancelar o ensaio aprovado (idRestante em qui16) libera imediatamente o horário na sala
    await clienteRestante.del(`/api/ensaios/${idRestante}`);
    const novoNoMesmo = await clienteAprovado.post('/api/ensaios', {
      anuncioId: (r1.status === 200 ? bandaLia : bandaCaio).id,
      titulo: 'Aproveitando horário liberado',
      dataInicio: qui16, duracaoMin: 120, salaId: sala.id
    });
    assert.equal(novoNoMesmo.status, 201);

    // Aceitar sugestão cujo horário foi ocupado no meio tempo falha limpo com 409
    const sex18 = instanteDe('2026-12-18', '18:00', { fuso: FUSO_BRASILIA });
    const pedA = (await lia.post('/api/ensaios', { anuncioId: bandaLia.id, titulo: 'Pedido A', dataInicio: sex16, duracaoMin: 120, salaId: sala.id })).dados;
    await gest.post(`/api/escola/${esc.id}/reservas/${pedA.id}/recusar`, {
      justificativa: 'Ajuste de grade da tarde.',
      sugestoes: [{ salaId: sala.id, dataInicio: sex18, duracaoMin: 120 }]
    });
    const pedB = (await caio.post('/api/ensaios', { anuncioId: bandaCaio.id, titulo: 'Pedido B', dataInicio: sex18, duracaoMin: 120, salaId: sala.id })).dados;
    assert.equal((await gest.post(`/api/escola/${esc.id}/reservas/${pedB.id}/aprovar`)).status, 200);
    const sugOcupada = (await lia.get('/api/ensaios')).dados.find((x: any) => x.id === pedA.id).sugestoesHorario[0];
    assert.equal((await lia.post(`/api/ensaios/${pedA.id}/sugestoes/${sugOcupada.id}/aceitar`)).status, 409);
  } finally {
    await app.fechar();
  }
});

test('Visão geral (métricas + alunos em Estou disponível) e Agenda semanal Dom–Sáb', async () => {
  const app = await iniciar();
  try {
    const { gest, esc } = await prepararEscola(app);
    const bia = await novaConta(app, { nome: 'Bia Batera', email: 'bia.m@ex.com', instrumentos: ['Bateria'] });
    await gest.post(`/api/escola/${esc.id}/alunos/vincular`, { email: bia.email });
    await bia.put('/api/estou-disponivel', {
      instrumentos: ['Bateria'], nivel: 'Iniciante', regiao: 'Plano Piloto',
      disponibilidade: ['Sábado'], frase: 'Procuro banda de rock'
    });
    // Cadastra 1 aluno -18 também
    await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Enzo Juvenil', email: 'enzo.m@ex.com', instrumentos: ['Guitarra'],
      faixaEtaria: 'menor', responsavelNome: 'Mãe do Enzo', responsavelContato: '(61) 99999-0000',
      consentimentoResponsavel: true
    });

    const sala = (await gest.post(`/api/escola/${esc.id}/salas`, {
      nome: 'Sala 1', capacidade: 5, equipamentos: 'Bateria', expediente: expedientePadraoSemana()
    })).dados;
    const banda = await publicar(bia);
    const qua16 = instanteDe('2026-12-16', '16:00', { fuso: FUSO_BRASILIA });
    const e = (await bia.post('/api/ensaios', { anuncioId: banda.id, titulo: 'Ensaio métrica', dataInicio: qua16, duracaoMin: 120, salaId: sala.id })).dados;
    await gest.post(`/api/escola/${esc.id}/reservas/${e.id}/aprovar`);

    const vg = await gest.get(`/api/escola/${esc.id}/visao-geral`);
    assert.equal(vg.status, 200);
    assert.equal(vg.dados.metricas.totalAlunos, 2);
    assert.equal(vg.dados.metricas.alunosAdultos, 1);
    assert.equal(vg.dados.metricas.alunosMenores, 1);
    assert.equal(vg.dados.metricas.bandasComAlunos, 1);
    assert.equal(vg.dados.metricas.ensaiosAprovadosMes, 1);
    assert.equal(vg.dados.alunosDisponiveis.length, 1);
    assert.equal(vg.dados.alunosDisponiveis[0].nome, 'Bia Batera');

    const ag = await gest.get(`/api/escola/${esc.id}/agenda?semana=2026-12-16`);
    assert.equal(ag.status, 200);
    assert.equal(ag.dados.dias.length, 7);
    assert.equal(ag.dados.reservas.length, 1);
    assert.equal(ag.dados.reservas[0].id, e.id);
  } finally {
    await app.fechar();
  }
});
