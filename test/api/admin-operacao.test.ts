// Operação do painel /admin: visão geral, editar/desativar escola, contas, senha temporária e erros (saúde).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { DIA, iniciar, novaConta, publicar, type AppTeste } from './apoio.js';

async function promoverAdmin(app: AppTeste, id: number) {
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, id));
}

test('rotas de operação /admin exigem autenticação (401) e papel admin (403 para comum e gestor)', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin GR', email: 'admin@gr.com' });
    await promoverAdmin(app, admin.id!);
    const comum = await novaConta(app, { nome: 'Comum', email: 'comum@gr.com' });
    const gestor = await novaConta(app, { nome: 'Gestor', email: 'gestor@escola.com' });
    const esc = (await admin.post('/api/admin/escolas', {
      nome: 'Escola Base',
      regiao: 'Plano Piloto',
      gestorEmail: gestor.email
    })).dados;
    const err = await app.servicos.observabilidade.registrar({
      origem: 'servidor',
      rota: '/api/teste',
      metodo: 'GET',
      status: 500,
      mensagem: 'Falha teste'
    });

    const anon = app.cliente();
    assert.equal((await anon.get('/api/admin/visao-geral')).status, 401);
    assert.equal((await anon.patch(`/api/admin/escolas/${esc.id}`, { ativa: false })).status, 401);
    assert.equal((await anon.get('/api/admin/contas')).status, 401);
    assert.equal((await anon.post(`/api/admin/contas/${comum.id}/senha-temporaria`)).status, 401);
    assert.equal((await anon.get('/api/admin/erros')).status, 401);
    assert.equal((await anon.del(`/api/admin/erros/${err!.id}`)).status, 401);

    for (const c of [comum, gestor]) {
      assert.equal((await c.get('/api/admin/visao-geral')).status, 403);
      assert.equal((await c.patch(`/api/admin/escolas/${esc.id}`, { ativa: false })).status, 403);
      assert.equal((await c.get('/api/admin/contas')).status, 403);
      assert.equal((await c.post(`/api/admin/contas/${comum.id}/senha-temporaria`)).status, 403);
      assert.equal((await c.get('/api/admin/erros')).status, 403);
      assert.equal((await c.del(`/api/admin/erros/${err!.id}`)).status, 403);
    }
  } finally {
    await app.fechar();
  }
});

test('visão geral global agrega usuários, escolas, denúncias abertas, erros 24h e janelas semanais', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-vg@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gestor = await novaConta(app, { nome: 'Gestora', email: 'gest-vg@escola.com' });
    const suspenso = await novaConta(app, { nome: 'Suspenso', email: 'susp-vg@gr.com' });

    const escAtiva = (await admin.post('/api/admin/escolas', {
      nome: 'Escola Ativa',
      regiao: 'Plano Piloto',
      gestorEmail: gestor.email
    })).dados;
    const escPausada = (await admin.post('/api/admin/escolas', {
      nome: 'Escola Pausada',
      regiao: 'Águas Claras'
    })).dados;
    await admin.patch(`/api/admin/escolas/${escPausada.id}`, { ativa: false });

    // Cadastra 1 aluno adulto e 1 juvenil (-18) na escola ativa.
    await gestor.post(`/api/escola/${escAtiva.id}/alunos`, {
      nome: 'Aluno Adulto',
      email: 'adulto@escola.com',
      instrumentos: ['Guitarra'],
      faixaEtaria: 'adulto'
    });
    await gestor.post(`/api/escola/${escAtiva.id}/alunos`, {
      nome: 'Aluno Juvenil',
      email: 'juvenil@escola.com',
      instrumentos: ['Bateria'],
      faixaEtaria: 'menor',
      responsavelNome: 'Carlos Responsável',
      responsavelContato: '(61) 99999-0000',
      consentimentoResponsavel: true
    });

    // Denúncia aberta + conta suspensa.
    const banda = await publicar(gestor);
    await suspenso.post('/api/denuncias', { alvoTipo: 'anuncio', alvoId: banda.id, motivo: 'golpe' });
    await admin.post(`/api/admin/usuarios/${suspenso.id}/suspender`);

    // 1 erro antigo (> 24h) e 1 erro recente (2 ocorrências nas últimas 24h).
    await app.servicos.observabilidade.registrar({
      origem: 'rotina',
      rota: '/api/rotina',
      metodo: 'POST',
      status: 500,
      mensagem: 'Erro antigo'
    });
    app.relogio.t += 2 * DIA;
    await app.servicos.observabilidade.registrar({
      origem: 'servidor',
      rota: '/api/anuncios/1',
      metodo: 'GET',
      status: 500,
      mensagem: 'Erro recente'
    });
    await app.servicos.observabilidade.registrar({
      origem: 'servidor',
      rota: '/api/anuncios/2',
      metodo: 'GET',
      status: 500,
      mensagem: 'Erro recente'
    });

    const vg8 = await admin.get('/api/admin/visao-geral?semanas=8');
    assert.equal(vg8.status, 200);
    assert.equal(vg8.dados.usuarios.total, 5);
    assert.equal(vg8.dados.usuarios.adultos, 4);
    assert.equal(vg8.dados.usuarios.menores, 1);
    assert.equal(vg8.dados.usuarios.suspensos, 1);
    assert.equal(vg8.dados.escolas.total, 2);
    assert.equal(vg8.dados.escolas.ativas, 1);
    assert.equal(vg8.dados.escolas.alunosVinculados, 2);
    assert.equal(vg8.dados.denunciasAbertas, 1);
    assert.equal(vg8.dados.erros24h.assinaturas, 1);
    assert.equal(vg8.dados.erros24h.ocorrencias, 2);
    assert.equal(vg8.dados.semanas.length, 8);
    assert.equal(vg8.dados.semanas[0].parcial, true);

    assert.equal((await admin.get('/api/admin/visao-geral?semanas=4')).dados.semanas.length, 4);
    assert.equal((await admin.get('/api/admin/visao-geral?semanas=16')).dados.semanas.length, 16);
    assert.equal((await admin.get('/api/admin/visao-geral?semanas=99')).status, 400);
    assert.equal((await admin.get('/api/admin/visao-geral?semanas=abc')).status, 400);
  } finally {
    await app.fechar();
  }
});

test('editar e desativar/reativar Escola parceira preserva histórico e pausa acesso do Gestor', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-esc@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gestor = await novaConta(app, { nome: 'Marina', email: 'marina-esc@escola.com' });

    const esc = (await admin.post('/api/admin/escolas', {
      nome: 'Escola Som',
      regiao: 'Plano Piloto',
      endereco: 'CLN 102',
      contato: '(61) 3333-1111',
      gestorEmail: gestor.email
    })).dados;

    // Edita dados cadastrais.
    const editada = await admin.patch(`/api/admin/escolas/${esc.id}`, {
      nome: 'Escola Som Brasília',
      regiao: 'Guará',
      endereco: 'QI 12 Bloco C',
      contato: '(61) 3333-2222'
    });
    assert.equal(editada.status, 200);
    assert.equal(editada.dados.nome, 'Escola Som Brasília');
    assert.equal(editada.dados.regiao, 'Guará');
    assert.equal(editada.dados.endereco, 'QI 12 Bloco C');
    assert.equal(editada.dados.contato, '(61) 3333-2222');
    assert.equal(editada.dados.ativa, true);

    // Corpo vazio falha (400) e ID inexistente retorna 404.
    assert.equal((await admin.patch(`/api/admin/escolas/${esc.id}`, {})).status, 400);
    assert.equal((await admin.patch('/api/admin/escolas/99999', { ativa: false })).status, 404);

    // Desativar pausa acesso do Gestor sem perder a escola da lista do Admin.
    const desativada = await admin.patch(`/api/admin/escolas/${esc.id}`, { ativa: false });
    assert.equal(desativada.status, 200);
    assert.equal(desativada.dados.ativa, false);
    assert.equal((await gestor.get('/api/escola/minhas')).dados.length, 0);
    assert.equal((await gestor.get(`/api/escola/${esc.id}/alunos`)).status, 403);
    assert.equal((await admin.get('/api/admin/escolas')).dados[0].ativa, false);

    // Reativar restaura acesso imediatamente.
    const reativada = await admin.patch(`/api/admin/escolas/${esc.id}`, { ativa: true });
    assert.equal(reativada.status, 200);
    assert.equal(reativada.dados.ativa, true);
    assert.equal((await gestor.get('/api/escola/minhas')).dados.length, 1);
    assert.equal((await gestor.get(`/api/escola/${esc.id}/alunos`)).status, 200);
  } finally {
    await app.fechar();
  }
});

test('contas: busca, filtros, paginação, senha temporária e bloqueios de segurança', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Artur Admin', email: 'artur@gr.com' });
    await promoverAdmin(app, admin.id!);
    const outroAdmin = await novaConta(app, { nome: 'Bia Admin', email: 'bia-adm@gr.com' });
    await promoverAdmin(app, outroAdmin.id!);
    const musico = await novaConta(app, { nome: 'Lucas Guitarra', email: 'lucas@exemplo.com' });
    const suspenso = await novaConta(app, { nome: 'Pedro Suspenso', email: 'pedro@exemplo.com' });
    const esc = (await admin.post('/api/admin/escolas', {
      nome: 'Escola Ritmo',
      regiao: 'Plano Piloto',
      gestorEmail: musico.email
    })).dados;
    await musico.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Enzo Juvenil',
      email: 'enzo@escola.com',
      instrumentos: ['Baixo'],
      faixaEtaria: 'menor',
      responsavelNome: 'Maria Mãe',
      responsavelContato: 'maria@exemplo.com',
      consentimentoResponsavel: true
    });
    await admin.post(`/api/admin/usuarios/${suspenso.id}/suspender`);

    // Lista geral + ausência de segredos.
    const todas = await admin.get('/api/admin/contas');
    assert.equal(todas.status, 200);
    assert.equal(todas.dados.total, 5);
    assert.equal(todas.dados.temMais, false);
    assert.ok(!JSON.stringify(todas.dados).includes('senhaHash'));
    assert.ok(!JSON.stringify(todas.dados).includes('scrypt$'));
    const lucasItem = todas.dados.contas.find((c: { id: number }) => c.id === musico.id);
    assert.equal(lucasItem.escolas.length, 1);
    assert.equal(lucasItem.escolas[0].nome, 'Escola Ritmo');
    assert.equal(lucasItem.escolas[0].papel, 'gestor');

    // Filtros.
    assert.equal((await admin.get('/api/admin/contas?filtro=admins')).dados.total, 2);
    assert.equal((await admin.get('/api/admin/contas?filtro=suspensas')).dados.total, 1);
    assert.equal((await admin.get('/api/admin/contas?filtro=menores')).dados.total, 1);
    assert.equal((await admin.get('/api/admin/contas?filtro=invalido')).status, 400);

    // Busca por nome/e-mail e paginação.
    const busca = await admin.get('/api/admin/contas?q=lucas');
    assert.equal(busca.dados.total, 1);
    assert.equal(busca.dados.contas[0].email, 'lucas@exemplo.com');
    const pag1 = await admin.get('/api/admin/contas?limite=2&offset=0');
    assert.equal(pag1.dados.contas.length, 2);
    assert.equal(pag1.dados.temMais, true);
    const pag2 = await admin.get('/api/admin/contas?limite=2&offset=4');
    assert.equal(pag2.dados.contas.length, 1);
    assert.equal(pag2.dados.temMais, false);

    // Senha temporária para músico revoga sessão atual e permite entrada com troca obrigatória.
    const st = await admin.post(`/api/admin/contas/${musico.id}/senha-temporaria`);
    assert.equal(st.status, 200);
    assert.match(st.dados.senhaTemporaria, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal((await musico.get('/api/perfil')).status, 401);
    const entrou = await musico.post('/api/entrar', { email: musico.email, senha: st.dados.senhaTemporaria });
    assert.equal(entrou.status, 200);
    assert.equal(entrou.dados.trocaDeSenhaObrigatoria, true);

    // Bloqueios de segurança: própria conta, conta suspensa, conta inexistente e suspender Admin.
    assert.equal((await admin.post(`/api/admin/contas/${admin.id}/senha-temporaria`)).status, 403);
    assert.equal((await admin.post(`/api/admin/contas/${suspenso.id}/senha-temporaria`)).status, 403);
    assert.equal((await admin.post('/api/admin/contas/99999/senha-temporaria')).status, 404);
    assert.equal((await admin.post(`/api/admin/usuarios/${admin.id}/suspender`)).status, 400);
    assert.equal((await admin.post(`/api/admin/usuarios/${outroAdmin.id}/suspender`)).status, 403);
  } finally {
    await app.fechar();
  }
});

test('saúde (erros_app): listar por origem, sem PII/usuarioId, e descartar erro', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-err@gr.com' });
    await promoverAdmin(app, admin.id!);
    const obs = app.servicos.observabilidade;

    const eServ = await obs.registrar({
      origem: 'servidor',
      requestId: 'req-serv-1',
      rota: '/api/ensaios/7',
      metodo: 'POST',
      status: 500,
      mensagem: 'Erro servidor',
      pilha: 'Error: Erro servidor\n  at ensaios.ts:10',
      usuarioId: admin.id!
    });
    await obs.registrar({
      origem: 'cliente',
      requestId: 'req-cli-1',
      rota: '/ensaios',
      metodo: 'CLIENTE',
      mensagem: 'TypeError no cliente'
    });
    await obs.registrar({
      origem: 'previa',
      rota: '/api/anuncios/1/imagem.png',
      metodo: 'GET',
      mensagem: 'Falha SVG'
    });

    const todos = await admin.get('/api/admin/erros');
    assert.equal(todos.status, 200);
    assert.equal(todos.dados.length, 3);
    assert.equal('usuarioId' in todos.dados[0], false);

    const soCliente = await admin.get('/api/admin/erros?origem=cliente');
    assert.equal(soCliente.status, 200);
    assert.equal(soCliente.dados.length, 1);
    assert.equal(soCliente.dados[0].origem, 'cliente');

    const soPrevia = await admin.get('/api/admin/erros?origem=previa');
    assert.equal(soPrevia.status, 200);
    assert.equal(soPrevia.dados.length, 1);

    assert.equal((await admin.get('/api/admin/erros?origem=invalida')).status, 400);

    // Descartar erro e confirmar 404 ao descartar novamente.
    assert.equal((await admin.del(`/api/admin/erros/${eServ!.id}`)).status, 200);
    assert.equal((await admin.del(`/api/admin/erros/${eServ!.id}`)).status, 404);
    assert.equal((await admin.del('/api/admin/erros/99999')).status, 404);
    assert.equal((await admin.get('/api/admin/erros')).dados.length, 2);
  } finally {
    await app.fechar();
  }
});
