// Controle de comparecimento / no-show nas salas (/escola): permissões, janela, métricas, horas efetivas e histórico 90d.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { ensaios, usuarios } from '../../server/db/schema.js';
import { FUSO_BRASILIA, instanteDe } from '../../shared/tempo.js';
import { expedientePadraoSemana } from '../../shared/escola-agenda.js';
import { anuncioMusico, iniciar, novaConta, publicar, type AppTeste } from './apoio.js';

const MIN = 60_000;
const DIA = 86_400_000;

async function promoverAdmin(app: AppTeste, id: number) {
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, id));
}

async function prepararCenario(app: AppTeste) {
  const admin = await novaConta(app, { nome: 'Admin Comp', email: 'adm.comp@gr.com' });
  await promoverAdmin(app, admin.id!);
  const gest = await novaConta(app, { nome: 'Marina Gestora', email: 'marina.comp@escola.com' });
  const outraGest = await novaConta(app, { nome: 'Carlos Outro', email: 'carlos.outra@escola.com' });
  const esc = (await admin.post('/api/admin/escolas', {
    nome: 'Escola Som Vivo', regiao: 'Plano Piloto', gestorEmail: gest.email
  })).dados;
  await admin.post('/api/admin/escolas', {
    nome: 'Outra Escola', regiao: 'Águas Claras', gestorEmail: outraGest.email
  });

  const sala = (await gest.post(`/api/escola/${esc.id}/salas`, {
    nome: 'Sala 1 · Ensaio',
    capacidade: 6,
    equipamentos: 'Bateria + PA',
    expediente: expedientePadraoSemana()
  })).dados;

  const aluna = await novaConta(app, { nome: 'Lia Aluna', email: 'lia.comp@ex.com', instrumentos: ['Guitarra'] });
  await gest.post(`/api/escola/${esc.id}/alunos/vincular`, { email: aluna.email });
  const banda = await publicar(aluna, anuncioMusico({ titulo: 'Banda Comparecimento' }));

  return { admin, gest, outraGest, esc, sala, aluna, banda };
}

test('permissões, validação de estado, janela de tempo e registro sem Aviso à banda', async () => {
  const app = await iniciar();
  app.relogio.t = instanteDe('2026-12-15', '10:00', { fuso: FUSO_BRASILIA });
  try {
    const { admin, gest, outraGest, esc, sala, aluna, banda } = await prepararCenario(app);
    const dataReserva = instanteDe('2026-12-16', '14:00', { fuso: FUSO_BRASILIA }); // quarta 14:00–16:00

    const r = await aluna.post('/api/ensaios', {
      anuncioId: banda.id, titulo: 'Ensaio Quarta', dataInicio: dataReserva, duracaoMin: 120, salaId: sala.id
    });
    assert.equal(r.status, 201);
    const ensaioId = r.dados.id as number;

    // Sem sessão → 401
    const anon = app.cliente();
    const semSessao = await anon.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'compareceu'
    });
    assert.equal(semSessao.status, 401);

    // Aluno comum e gestor de outra escola → 403
    assert.equal((await aluna.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, { comparecimento: 'compareceu' })).status, 403);
    assert.equal((await outraGest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, { comparecimento: 'compareceu' })).status, 403);

    // Reserva ainda pendente → 400
    app.relogio.t = dataReserva + 10 * MIN;
    const pendenteResp = await gest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'compareceu'
    });
    assert.equal(pendenteResp.status, 400);
    assert.match(pendenteResp.dados.erro, /aprovadas/i);

    // Aprova a reserva (voltando o relógio antes do início)
    app.relogio.t = instanteDe('2026-12-15', '11:00', { fuso: FUSO_BRASILIA });
    assert.equal((await gest.post(`/api/escola/${esc.id}/reservas/${ensaioId}/aprovar`)).status, 200);

    // 31 minutos antes do início → compareceu recusado (400)
    app.relogio.t = dataReserva - 31 * MIN;
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'compareceu'
    })).status, 400);

    // 30 minutos antes do início → compareceu liberado (200), mas nao_compareceu ainda recusado (400)
    app.relogio.t = dataReserva - 30 * MIN;
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'nao_compareceu'
    })).status, 400);

    const okRegistro = await gest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'compareceu',
      observacao: 'Pegaram a chave cedo'
    });
    assert.equal(okRegistro.status, 200);
    assert.equal(okRegistro.dados.comparecimento, 'compareceu');
    assert.equal(okRegistro.dados.comparecimentoObs, 'Pegaram a chave cedo');
    assert.equal(okRegistro.dados.comparecimentoEm, app.relogio.t);

    // Entrada inválida → 400
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'talvez'
    })).status, 400);

    // No horário exato de início → nao_compareceu liberado e NÃO gera Aviso à banda
    const avisosAntes = (await aluna.get('/api/avisos')).dados.length;
    app.relogio.t = dataReserva;
    const faltaResp = await gest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'nao_compareceu',
      observacao: 'Não apareceram sem avisar'
    });
    assert.equal(faltaResp.status, 200);
    assert.equal(faltaResp.dados.comparecimento, 'nao_compareceu');
    assert.equal(faltaResp.dados.comparecimentoObs, 'Não apareceram sem avisar');
    const avisosDepois = (await aluna.get('/api/avisos')).dados.length;
    assert.equal(avisosDepois, avisosAntes, 'registrar falta não deve enviar Aviso à banda');

    // Admin supergestor também consegue corrigir e limpar registro (mantendo auditoria de quem/quando limpou)
    app.relogio.t = dataReserva + 5 * MIN;
    const limpa = await admin.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: null
    });
    assert.equal(limpa.status, 200);
    assert.equal(limpa.dados.comparecimento, null);
    assert.equal(limpa.dados.comparecimentoObs, null);
    assert.equal(limpa.dados.comparecimentoEm, app.relogio.t);

    // Reserva recusada → 400
    const rRec = await aluna.post('/api/ensaios', {
      anuncioId: banda.id, titulo: 'Ensaio Recusado',
      dataInicio: instanteDe('2026-12-17', '14:00', { fuso: FUSO_BRASILIA }), duracaoMin: 120, salaId: sala.id
    });
    assert.equal(rRec.status, 201);
    assert.equal((await gest.post(`/api/escola/${esc.id}/reservas/${rRec.dados.id}/recusar`, {
      justificativa: 'Horário reservado para manutenção elétrica.'
    })).status, 200);
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/${rRec.dados.id}/comparecimento`, {
      comparecimento: 'compareceu'
    })).status, 400);

    // Reserva cancelada → 404
    assert.equal((await aluna.del(`/api/ensaios/${ensaioId}`)).status, 200);
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/${ensaioId}/comparecimento`, {
      comparecimento: 'compareceu'
    })).status, 404);

    // Reserva inexistente → 404
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/999999/comparecimento`, {
      comparecimento: 'compareceu'
    })).status, 404);
  } finally {
    await app.fechar();
  }
});

test('métricas de visão geral, horas efetivas por sala, histórico 90 dias e limpeza ao remarcar', async () => {
  const app = await iniciar();
  app.relogio.t = instanteDe('2026-12-10', '09:00', { fuso: FUSO_BRASILIA });
  try {
    const { gest, esc, sala, aluna, banda } = await prepararCenario(app);

    // 3 reservas aprovadas no mesmo mês (dez/2026), cada uma de 2h (120 min)
    const d1 = instanteDe('2026-12-11', '14:00', { fuso: FUSO_BRASILIA }); // sex 14-16
    const d2 = instanteDe('2026-12-12', '14:00', { fuso: FUSO_BRASILIA }); // sab 14-16
    const d3 = instanteDe('2026-12-14', '14:00', { fuso: FUSO_BRASILIA }); // seg 14-16
    const d4 = instanteDe('2026-12-18', '14:00', { fuso: FUSO_BRASILIA }); // sex 14-16 (pendente futura)

    const e1 = (await aluna.post('/api/ensaios', { anuncioId: banda.id, titulo: 'Ensaio 1', dataInicio: d1, duracaoMin: 120, salaId: sala.id })).dados.id;
    const e2 = (await aluna.post('/api/ensaios', { anuncioId: banda.id, titulo: 'Ensaio 2', dataInicio: d2, duracaoMin: 120, salaId: sala.id })).dados.id;
    const e3 = (await aluna.post('/api/ensaios', { anuncioId: banda.id, titulo: 'Ensaio 3', dataInicio: d3, duracaoMin: 120, salaId: sala.id })).dados.id;
    await gest.post(`/api/escola/${esc.id}/reservas/${e1}/aprovar`);
    await gest.post(`/api/escola/${esc.id}/reservas/${e2}/aprovar`);
    await gest.post(`/api/escola/${esc.id}/reservas/${e3}/aprovar`);

    // Avança para depois dos 3 ensaios encerrarem (15/12 às 10:00)
    app.relogio.t = instanteDe('2026-12-15', '10:00', { fuso: FUSO_BRASILIA });

    // Antes de registrar: 3 sem registro, taxa null, horas efetivas = reservadas = 6h
    const visaoAntes = (await gest.get(`/api/escola/${esc.id}/visao-geral?mes=2026-12`)).dados;
    assert.equal(visaoAntes.metricas.ensaiosAprovadosMes, 3);
    assert.equal(visaoAntes.metricas.ensaiosSemRegistroMes, 3);
    assert.equal(visaoAntes.metricas.taxaComparecimentoMes, null);
    assert.equal(visaoAntes.metricas.horasReservadasMes, 6);
    assert.equal(visaoAntes.metricas.horasEfetivasMes, 6);
    assert.equal(visaoAntes.pendentesComparecimento, 3);

    // Registra e1 = compareceu, e2 = nao_compareceu, e3 fica sem registro
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/${e1}/comparecimento`, { comparecimento: 'compareceu' })).status, 200);
    assert.equal((await gest.patch(`/api/escola/${esc.id}/reservas/${e2}/comparecimento`, { comparecimento: 'nao_compareceu', observacao: 'Bolo' })).status, 200);

    // Cria nova reserva pendente (d4) para verificar o alerta de faltas recentes (90d)
    const e4 = (await aluna.post('/api/ensaios', { anuncioId: banda.id, titulo: 'Pedido Novo', dataInicio: d4, duracaoMin: 120, salaId: sala.id })).dados.id;

    const visao = (await gest.get(`/api/escola/${esc.id}/visao-geral?mes=2026-12`)).dados;
    assert.equal(visao.metricas.ensaiosCompareceramMes, 1);
    assert.equal(visao.metricas.ensaiosNaoCompareceramMes, 1);
    assert.equal(visao.metricas.ensaiosSemRegistroMes, 1);
    assert.equal(visao.metricas.taxaComparecimentoMes, 50);
    assert.equal(visao.metricas.horasReservadasMes, 6);
    assert.equal(visao.metricas.horasEfetivasMes, 4);
    assert.equal(visao.pendentesComparecimento, 1);
    assert.equal(visao.usoPorSala[0].horasMes, 6);
    assert.equal(visao.usoPorSala[0].horasEfetivasMes, 4);
    assert.equal(visao.usoPorSala[0].compareceramMes, 1);
    assert.equal(visao.usoPorSala[0].faltasMes, 1);

    const pend = visao.pendentes.find((p: any) => p.id === e4);
    assert.equal(pend.faltasRecentesBanda, 1);

    const bandas = (await gest.get(`/api/escola/${esc.id}/bandas`)).dados;
    assert.equal(bandas[0].faltasRecentes90d, 1);

    // Falta com mais de 90 dias não conta no histórico recente
    await app.db.orm.update(ensaios)
      .set({ dataInicio: app.relogio.t - 95 * DIA })
      .where(eq(ensaios.id, e2));
    const bandasDepois90d = (await gest.get(`/api/escola/${esc.id}/bandas`)).dados;
    assert.equal(bandasDepois90d[0].faltasRecentes90d, 0);

    // Remarcar ensaio e1 (alterar dataInicio) volta para pendente e limpa comparecimento
    const novaData = instanteDe('2026-12-19', '14:00', { fuso: FUSO_BRASILIA });
    assert.equal((await aluna.patch(`/api/ensaios/${e1}`, { dataInicio: novaData })).status, 200);
    const reservasPosEdit = (await gest.get(`/api/escola/${esc.id}/reservas?status=todas`)).dados;
    const e1Editado = reservasPosEdit.find((r: any) => r.id === e1);
    assert.equal(e1Editado.status, 'pendente');
    assert.equal(e1Editado.comparecimento, null);
    assert.equal(e1Editado.comparecimentoObs, null);
  } finally {
    await app.fechar();
  }
});
