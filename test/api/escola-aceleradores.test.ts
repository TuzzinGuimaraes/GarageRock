// Aceleradores da secretaria no /escola: lote CSV, validade 7 dias vs 30 min, Bandas da escola e relatório mensal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { iniciar, novaConta, type AppTeste } from './apoio.js';
import { expedientePadraoSemana } from '../../shared/escola-agenda.js';
import { instanteDe, FUSO_BRASILIA } from '../../shared/tempo.js';

async function promoverAdmin(app: AppTeste, id: number) {
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, id));
}

test('isolamento multi-escola e autorização nas novas rotas de aceleradores (401/403)', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-acel@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gestA = await novaConta(app, { nome: 'Gestora A', email: 'ga-acel@escola.com' });
    const gestB = await novaConta(app, { nome: 'Gestora B', email: 'gb-acel@escola.com' });
    const comum = await novaConta(app, { nome: 'Comum', email: 'comum-acel@gr.com' });

    const escA = (await admin.post('/api/admin/escolas', { nome: 'Escola A', regiao: 'Plano Piloto', gestorEmail: gestA.email })).dados;
    await admin.post('/api/admin/escolas', { nome: 'Escola B', regiao: 'Guará', gestorEmail: gestB.email });

    const anon = app.cliente();
    assert.equal((await anon.post(`/api/escola/${escA.id}/alunos/lote`, { linhas: [] })).status, 401);
    assert.equal((await anon.get(`/api/escola/${escA.id}/bandas`)).status, 401);
    assert.equal((await anon.post(`/api/escola/${escA.id}/bandas`, {})).status, 401);

    for (const c of [comum, gestB]) {
      assert.equal((await c.post(`/api/escola/${escA.id}/alunos/lote`, { linhas: [{ nome: 'X', email: 'x@e.com', instrumentos: ['Voz'] }] })).status, 403);
      assert.equal((await c.get(`/api/escola/${escA.id}/bandas`)).status, 403);
      assert.equal((await c.post(`/api/escola/${escA.id}/bandas`, { titulo: 'Banda X', estilos: ['Rock'], liderId: 1, integrantes: [{ usuarioId: 1, instrumento: 'Voz' }, { usuarioId: 2, instrumento: 'Baixo' }] })).status, 403);
      assert.equal((await c.get(`/api/escola/${escA.id}/visao-geral?mes=2026-12`)).status, 403);
    }

    // Escola inexistente retorna 404 para Admin (supergestor).
    assert.equal((await admin.post('/api/escola/99999/alunos/lote', { linhas: [{ nome: 'X', email: 'x@e.com', instrumentos: ['Voz'] }] })).status, 404);
    assert.equal((await admin.get('/api/escola/99999/bandas')).status, 404);
    assert.equal((await admin.post('/api/escola/99999/bandas', { titulo: 'Banda X', estilos: ['Rock'], liderId: 1, integrantes: [{ usuarioId: 1, instrumento: 'Voz' }, { usuarioId: 2, instrumento: 'Baixo' }] })).status, 404);
    assert.equal((await admin.get('/api/escola/99999/visao-geral?mes=2026-12')).status, 404);
  } finally {
    await app.fechar();
  }
});

test('cadastro em lote (CSV): parcial com novos, auto-vínculo, erros e validade de 7 dias no 1º acesso vs 30 min no reset', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-lote@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gest = await novaConta(app, { nome: 'Marina', email: 'marina-lote@escola.com' });
    const existente = await novaConta(app, { nome: 'Rui Existente', email: 'rui.ja@exemplo.com' });
    const suspenso = await novaConta(app, { nome: 'Pedro Suspenso', email: 'pedro.susp@exemplo.com' });
    await admin.post(`/api/admin/usuarios/${suspenso.id}/suspender`);

    const esc = (await admin.post('/api/admin/escolas', { nome: 'Escola Acorde', regiao: 'Plano Piloto', gestorEmail: gest.email })).dados;

    // Lote vazio ou >100 falha com 400.
    assert.equal((await gest.post(`/api/escola/${esc.id}/alunos/lote`, { linhas: [] })).status, 400);
    assert.equal((await gest.post(`/api/escola/${esc.id}/alunos/lote`, { linhas: Array.from({ length: 101 }, () => ({})) })).status, 400);

    const r = await gest.post(`/api/escola/${esc.id}/alunos/lote`, {
      linhas: [
        { linha: 2, nome: 'Lia Nova', email: 'lia.nova@escola.com', instrumentos: ['guitarra', 'Voz'], faixaEtaria: 'adulto' },
        { linha: 3, nome: 'Enzo Menor', email: 'enzo.lote@escola.com', instrumentos: ['bateria'], faixaEtaria: 'menor', responsavelNome: 'Cláudia Silva', responsavelContato: '(61) 99999-0000', consentimentoResponsavel: true },
        { linha: 4, nome: 'Rui', email: existente.email, instrumentos: ['Baixo'], faixaEtaria: 'adulto' },
        { linha: 5, nome: 'Menor Sem LGPD', email: 'sem.lgpd@escola.com', instrumentos: ['Piano'], faixaEtaria: 'menor', responsavelNome: 'Pai', responsavelContato: '123', consentimentoResponsavel: false },
        { linha: 6, nome: 'Duplicado', email: 'lia.nova@escola.com', instrumentos: ['Voz'], faixaEtaria: 'adulto' },
        { linha: 7, nome: 'Suspenso', email: suspenso.email, instrumentos: ['Voz'], faixaEtaria: 'adulto' },
        { linha: 8, nome: 'Email Ruim', email: 'nao-e-email', instrumentos: ['Voz'], faixaEtaria: 'adulto' },
        { linha: 9, nome: 'Faixa Typo', email: 'typo@escola.com', instrumentos: ['Voz'], faixaEtaria: 'menro' }
      ]
    });
    assert.equal(r.status, 201);
    assert.equal(r.dados.validadeDias, 7);
    assert.deepEqual(r.dados.resumo, { total: 8, criados: 2, vinculados: 1, erros: 5 });
    assert.equal(r.dados.linhas.find((l: { linha: number }) => l.linha === 9).status, 'erro');

    const liaLinha = r.dados.linhas.find((l: { linha: number }) => l.linha === 2);
    const enzoLinha = r.dados.linhas.find((l: { linha: number }) => l.linha === 3);
    const ruiLinha = r.dados.linhas.find((l: { linha: number }) => l.linha === 4);
    assert.equal(liaLinha.status, 'criado');
    assert.match(liaLinha.senhaTemporaria, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(enzoLinha.status, 'criado');
    assert.equal(ruiLinha.status, 'vinculado');
    assert.equal(ruiLinha.senhaTemporaria, undefined);

    // Senha de 1º acesso continua válida após 6 dias!
    app.avancar(6);
    const liaCli = app.cliente();
    const entrouLia = await liaCli.post('/api/entrar', { email: 'lia.nova@escola.com', senha: liaLinha.senhaTemporaria });
    assert.equal(entrouLia.status, 200);
    assert.equal(entrouLia.dados.trocaDeSenhaObrigatoria, true);
    await liaCli.post('/api/senha-nova', { senha: 'senha-definitiva', senha2: 'senha-definitiva' });

    // Após 8 dias da criação, a senha de 1º acesso do Enzo (não usada) expira.
    app.avancar(2);
    const enzoCli = app.cliente();
    assert.equal((await enzoCli.post('/api/entrar', { email: 'enzo.lote@escola.com', senha: enzoLinha.senhaTemporaria })).status, 400);

    // Reset de conta existente continua valendo 30 minutos (expira em 31 min).
    const alunos = (await gest.get(`/api/escola/${esc.id}/alunos`)).dados;
    const liaAluno = alunos.find((a: { email: string }) => a.email === 'lia.nova@escola.com');
    const reset = await gest.post(`/api/escola/${esc.id}/alunos/${liaAluno.usuarioId}/senha-temporaria`);
    assert.equal(reset.status, 200);
    app.relogio.t += 31 * 60_000;
    assert.equal((await app.cliente().post('/api/entrar', { email: 'lia.nova@escola.com', senha: reset.dados.senhaTemporaria })).status, 400);
  } finally {
    await app.fechar();
  }
});

test('escola monta Banda fechada com alunos (inclusive -18), fora do Mural público, com Aviso e isolamento', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-banda@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gest = await novaConta(app, { nome: 'Marina', email: 'marina-banda@escola.com' });
    const externo = await novaConta(app, { nome: 'Externo', email: 'externo@exemplo.com' });

    const esc = (await admin.post('/api/admin/escolas', { nome: 'Escola Acorde', regiao: 'Plano Piloto', gestorEmail: gest.email })).dados;

    const cLia = (await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Lia Guitarra', email: 'lia.b@escola.com', instrumentos: ['Guitarra'], faixaEtaria: 'adulto'
    })).dados;
    const cEnzo = (await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Enzo Bateria', email: 'enzo.b@escola.com', instrumentos: ['Bateria'], faixaEtaria: 'menor',
      responsavelNome: 'Carlos', responsavelContato: '(61) 99999-0000', consentimentoResponsavel: true
    })).dados;

    // Recusa externo (não vinculado à escola), <2 alunos ou líder fora da lista.
    assert.equal((await gest.post(`/api/escola/${esc.id}/bandas`, {
      titulo: 'Banda Inválida', estilos: ['Rock'], liderId: cLia.aluno.usuarioId,
      integrantes: [
        { usuarioId: cLia.aluno.usuarioId, instrumento: 'Guitarra' },
        { usuarioId: externo.id, instrumento: 'Voz' }
      ]
    })).status, 403);
    assert.equal((await gest.post(`/api/escola/${esc.id}/bandas`, {
      titulo: 'Só Um', estilos: ['Rock'], liderId: cLia.aluno.usuarioId,
      integrantes: [{ usuarioId: cLia.aluno.usuarioId, instrumento: 'Guitarra' }]
    })).status, 400);

    // Monta banda fechada com Enzo (-18) como Líder e Lia (18+) como Integrante!
    const criada = await gest.post(`/api/escola/${esc.id}/bandas`, {
      titulo: 'Turma Quinta 19h',
      estilos: ['Rock', 'Indie'],
      liderId: cEnzo.aluno.usuarioId,
      integrantes: [
        { usuarioId: cEnzo.aluno.usuarioId, instrumento: 'Bateria' },
        { usuarioId: cLia.aluno.usuarioId, instrumento: 'Guitarra' }
      ]
    });
    assert.equal(criada.status, 201);
    assert.equal(criada.dados.titulo, 'Turma Quinta 19h');
    assert.equal(criada.dados.fechada, true);
    assert.equal(criada.dados.contemMenores, true);
    assert.equal(criada.dados.totalIntegrantes, 2);
    assert.equal(criada.dados.lider.usuarioId, cEnzo.aluno.usuarioId);

    // Lista bandas da escola traz a banda criada.
    const lista = await gest.get(`/api/escola/${esc.id}/bandas`);
    assert.equal(lista.status, 200);
    assert.equal(lista.dados.length, 1);
    assert.equal(lista.dados[0].integrantesEscola.length, 2);

    // Banda fechada NUNCA aparece no Mural público.
    const mural = await app.cliente().get('/api/anuncios');
    assert.equal(mural.status, 200);
    assert.equal(mural.dados.some((a: { id: number }) => a.id === criada.dados.id), false);

    // Enzo (-18) entra no app, vê a banda em /api/meus-anuncios e recebe o Aviso.
    const enzoCli = app.cliente();
    await enzoCli.post('/api/entrar', { email: 'enzo.b@escola.com', senha: cEnzo.senhaTemporaria });
    await enzoCli.post('/api/senha-nova', { senha: 'senha-enzo-1', senha2: 'senha-enzo-1' });
    const minhasEnzo = await enzoCli.get('/api/meus-anuncios');
    assert.equal(minhasEnzo.status, 200);
    assert.equal(minhasEnzo.dados.length, 1);
    assert.equal(minhasEnzo.dados[0].meuPapel, 'lider');
    const avisosEnzo = await enzoCli.get('/api/avisos');
    assert.equal(avisosEnzo.dados.some((a: { evento: string }) => a.evento === 'banda-criada-escola'), true);
  } finally {
    await app.fechar();
  }
});

test('visão geral por mês (?mes=AAAA-MM) calcula métricas, usoPorSala e reservasMes do mês escolhido', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-mes@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gest = await novaConta(app, { nome: 'Marina', email: 'marina-mes@escola.com' });

    const esc = (await admin.post('/api/admin/escolas', { nome: 'Escola Mês', regiao: 'Plano Piloto', gestorEmail: gest.email })).dados;
    const sala = (await gest.post(`/api/escola/${esc.id}/salas`, {
      nome: 'Sala 1', capacidade: 5, equipamentos: 'Bateria', expediente: expedientePadraoSemana()
    })).dados;
    const cLia = (await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Lia', email: 'lia.m@escola.com', instrumentos: ['Guitarra'], faixaEtaria: 'adulto'
    })).dados;
    const cRui = (await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Rui', email: 'rui.m@escola.com', instrumentos: ['Baixo'], faixaEtaria: 'adulto'
    })).dados;
    const banda = (await gest.post(`/api/escola/${esc.id}/bandas`, {
      titulo: 'Duo Dezembro', estilos: ['Rock'], liderId: cLia.aluno.usuarioId,
      integrantes: [
        { usuarioId: cLia.aluno.usuarioId, instrumento: 'Guitarra' },
        { usuarioId: cRui.aluno.usuarioId, instrumento: 'Baixo' }
      ]
    })).dados;

    // Lia entra e agenda 1 ensaio de 2h em 04/12/2026 (mês inicial do relógio: dez/2026); gestora aprova.
    const liaCli = app.cliente();
    await liaCli.post('/api/entrar', { email: 'lia.m@escola.com', senha: cLia.senhaTemporaria });
    await liaCli.post('/api/senha-nova', { senha: 'senha-lia-1', senha2: 'senha-lia-1' });
    const dataDez = instanteDe('2026-12-04', '15:00', { fuso: FUSO_BRASILIA });
    const ensaio = (await liaCli.post('/api/ensaios', {
      anuncioId: banda.id, titulo: 'Ensaio Dez', dataInicio: dataDez, duracaoMin: 120, salaId: sala.id
    })).dados;
    await gest.post(`/api/escola/${esc.id}/reservas/${ensaio.id}/aprovar`);

    // Avança o relógio para 10/01/2027 (jan/2027).
    app.avancar(40);

    const vgJan = await gest.get(`/api/escola/${esc.id}/visao-geral`);
    assert.equal(vgJan.status, 200);
    assert.equal(vgJan.dados.mesIso, '2027-01');
    assert.equal(vgJan.dados.metricas.horasReservadasMes, 0);
    assert.equal(vgJan.dados.reservasMes.length, 0);

    const vgDez = await gest.get(`/api/escola/${esc.id}/visao-geral?mes=2026-12`);
    assert.equal(vgDez.status, 200);
    assert.equal(vgDez.dados.mesIso, '2026-12');
    assert.equal(vgDez.dados.metricas.ensaiosAprovadosMes, 1);
    assert.equal(vgDez.dados.metricas.horasReservadasMes, 2);
    assert.equal(vgDez.dados.usoPorSala[0].horasMes, 2);
    assert.equal(vgDez.dados.reservasMes.length, 1);
    assert.equal(vgDez.dados.reservasMes[0].titulo, 'Ensaio Dez');

    // Validações negativas: formato ruim, mês futuro, >12 meses atrás.
    assert.equal((await gest.get(`/api/escola/${esc.id}/visao-geral?mes=2026-13`)).status, 400);
    assert.equal((await gest.get(`/api/escola/${esc.id}/visao-geral?mes=2027-02`)).status, 400);
    assert.equal((await gest.get(`/api/escola/${esc.id}/visao-geral?mes=2025-11`)).status, 400);
  } finally {
    await app.fechar();
  }
});
