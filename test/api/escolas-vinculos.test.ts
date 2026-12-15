// Escolas parceiras, vínculos multi-escola, Senha temporária pela escola e Contas juvenis (-18, ADR 0011).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, type AppTeste } from './apoio.js';
import { expedientePadraoSemana } from '../../shared/escola-agenda.js';

async function promoverAdmin(app: AppTeste, id: number) {
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, id));
}

test('Admin cria Escola parceira e nomeia primeiro Gestor; usuário comum recebe 403', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin GR', email: 'admin@gr.com' });
    await promoverAdmin(app, admin.id!);
    const comum = await novaConta(app, { nome: 'Comum', email: 'comum@gr.com' });
    const marina = await novaConta(app, { nome: 'Marina Secretaria', email: 'marina@escola.com' });

    assert.equal((await comum.get('/api/admin/escolas')).status, 403);
    assert.equal((await comum.post('/api/admin/escolas', { nome: 'Escola X', regiao: 'Plano Piloto' })).status, 403);

    const criada = await admin.post('/api/admin/escolas', {
      nome: 'Escola Acorde',
      regiao: 'Plano Piloto',
      endereco: 'SCLN 206 Bloco B',
      contato: '(61) 3347-8190',
      gestorEmail: marina.email
    });
    assert.equal(criada.status, 201);
    assert.equal(criada.dados.nome, 'Escola Acorde');
    assert.equal(criada.dados.regiao, 'Plano Piloto');

    const lista = await admin.get('/api/admin/escolas');
    assert.equal(lista.status, 200);
    assert.equal(lista.dados.length, 1);
    assert.equal(lista.dados[0].gestores.length, 1);
    assert.equal(lista.dados[0].gestores[0].email, 'marina@escola.com');

    // Marina agora aparece como gestora na sessão e em /api/escola/minhas.
    const sessaoMarina = await marina.get('/api/sessao');
    assert.equal(sessaoMarina.dados.usuario.ehGestorEscola, true);
    const minhas = await marina.get('/api/escola/minhas');
    assert.equal(minhas.status, 200);
    assert.equal(minhas.dados.length, 1);
    assert.equal(minhas.dados[0].nome, 'Escola Acorde');

    // Comum não gerencia nenhuma escola.
    assert.equal((await comum.get('/api/sessao')).dados.usuario.ehGestorEscola, false);
    assert.equal((await comum.get(`/api/escola/${criada.dados.id}/alunos`)).status, 403);
  } finally {
    await app.fechar();
  }
});

test('isolamento multi-escola e gestão de equipe (não remove último gestor)', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm2@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gestA = await novaConta(app, { nome: 'Gestora A', email: 'ga@escola.com' });
    const gestB = await novaConta(app, { nome: 'Gestora B', email: 'gb@escola.com' });
    const colega = await novaConta(app, { nome: 'Carlos', email: 'carlos@escola.com' });

    const escA = (await admin.post('/api/admin/escolas', { nome: 'Escola A', regiao: 'Plano Piloto', gestorEmail: gestA.email })).dados;
    const escB = (await admin.post('/api/admin/escolas', { nome: 'Escola B', regiao: 'Águas Claras', gestorEmail: gestB.email })).dados;

    // Gestora A não acessa nada da Escola B.
    assert.equal((await gestA.get(`/api/escola/${escB.id}/alunos`)).status, 403);
    assert.equal((await gestA.get(`/api/escola/${escB.id}/gestores`)).status, 403);
    assert.equal((await gestA.post(`/api/escola/${escB.id}/gestores`, { email: colega.email })).status, 403);

    // Não pode remover o último gestor da Escola A.
    const remUltimo = await gestA.del(`/api/escola/${escA.id}/gestores/${gestA.id}`);
    assert.equal(remUltimo.status, 400);

    // Adiciona segundo gestor e depois remove o segundo.
    const add = await gestA.post(`/api/escola/${escA.id}/gestores`, { email: colega.email });
    assert.equal(add.status, 201);
    const gestores = await gestA.get(`/api/escola/${escA.id}/gestores`);
    assert.equal(gestores.dados.length, 2);

    const rem = await gestA.del(`/api/escola/${escA.id}/gestores/${colega.id}`);
    assert.equal(rem.status, 200);
    assert.equal((await colega.get(`/api/escola/${escA.id}/alunos`)).status, 403);

    // Gestora A só enxerga a própria escola em /minhas.
    const minhasGestA = await gestA.get('/api/escola/minhas');
    assert.equal(minhasGestA.status, 200);
    assert.deepEqual(minhasGestA.dados.map((e: { nome: string }) => e.nome), ['Escola A']);

    // Admin sem vínculo explícito atua como supergestor de todas as escolas ativas (e leva 404 em escola inexistente).
    const minhasAdmin = await admin.get('/api/escola/minhas');
    assert.equal(minhasAdmin.status, 200);
    assert.deepEqual(minhasAdmin.dados.map((e: { nome: string }) => e.nome), ['Escola A', 'Escola B']);
    assert.equal((await admin.get('/api/escola/999999/visao-geral')).status, 404);
    const salaViaAdmin = await admin.post(`/api/escola/${escB.id}/salas`, {
      nome: 'Sala Admin B',
      capacidade: 4,
      equipamentos: 'Amplificadores',
      expediente: expedientePadraoSemana()
    });
    assert.equal(salaViaAdmin.status, 201);
    const visaoAdmin = await admin.get(`/api/escola/${escA.id}/visao-geral`);
    assert.equal(visaoAdmin.status, 200);
  } finally {
    await app.fechar();
  }
});

test('Gestor cadastra aluno 18+ (com Senha temporária), vincula existente, reseta senha com limite e respeita restrições', async () => {
  const app = await iniciar({ limites: { senhaTemporariaEscola: 4 } });
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm3@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gest = await novaConta(app, { nome: 'Secretaria', email: 'sec3@escola.com' });
    const existente = await novaConta(app, { nome: 'Caio Existente', email: 'caio@musico.com', instrumentos: ['Baixo'] });
    const externo = await novaConta(app, { nome: 'Fora da Escola', email: 'fora@musico.com' });
    const esc = (await admin.post('/api/admin/escolas', { nome: 'Acorde 3', regiao: 'Plano Piloto', gestorEmail: gest.email })).dados;

    // 1. Cadastrar novo aluno adulto 18+
    const cad = await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Lia Nova',
      email: 'lia.nova@escola.com',
      instrumentos: ['Guitarra', 'Voz'],
      faixaEtaria: 'adulto'
    });
    assert.equal(cad.status, 201);
    assert.match(cad.dados.senhaTemporaria, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(cad.dados.aluno.faixaEtaria, 'adulto');

    // Aluna entra com a Senha temporária e define senha própria.
    const cliLia = app.cliente();
    const ent = await cliLia.post('/api/entrar', { email: 'lia.nova@escola.com', senha: cad.dados.senhaTemporaria });
    assert.equal(ent.status, 200);
    assert.equal(ent.dados.trocaDeSenhaObrigatoria, true);
    const nova = await cliLia.post('/api/senha-nova', { senha: 'minha-senha-nova', senha2: 'minha-senha-nova' });
    assert.equal(nova.status, 200);

    // 2. Vincular conta existente pelo e-mail
    const vinc = await gest.post(`/api/escola/${esc.id}/alunos/vincular`, { email: existente.email });
    assert.equal(vinc.status, 201);
    assert.equal((await gest.get(`/api/escola/${esc.id}/alunos`)).dados.length, 2);

    // 3. Reset de senha: bloqueia externo e Admin (403)
    assert.equal((await gest.post(`/api/escola/${esc.id}/alunos/${externo.id}/senha-temporaria`)).status, 404);
    await gest.post(`/api/escola/${esc.id}/alunos/vincular`, { email: admin.email });
    assert.equal((await gest.post(`/api/escola/${esc.id}/alunos/${admin.id}/senha-temporaria`)).status, 403);

    // 4. Reset de senha para aluno vinculado funciona e bate no rate limit (2/h no teste)
    const r1 = await gest.post(`/api/escola/${esc.id}/alunos/${existente.id}/senha-temporaria`);
    assert.equal(r1.status, 200);
    assert.match(r1.dados.senhaTemporaria, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    // Sessão antiga do aluno foi encerrada
    assert.equal((await existente.get('/api/sessao')).dados.usuario, null);

    const r2 = await gest.post(`/api/escola/${esc.id}/alunos/${cad.dados.aluno.usuarioId}/senha-temporaria`);
    assert.equal(r2.status, 200);
    const r3 = await gest.post(`/api/escola/${esc.id}/alunos/${cad.dados.aluno.usuarioId}/senha-temporaria`);
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers.get('retry-after')) >= 1);

    // 5. Desvincular adulto não apaga nem suspende a conta dele (Lia continua conseguindo entrar)
    const desv = await gest.del(`/api/escola/${esc.id}/alunos/${cad.dados.aluno.usuarioId}`);
    assert.equal(desv.status, 200);
    const reentrarLia = await cliLia.post('/api/entrar', { email: 'lia.nova@escola.com', senha: 'minha-senha-nova' });
    assert.equal(reentrarLia.status, 200);
    assert.equal(reentrarLia.dados.usuario.id, cad.dados.aluno.usuarioId);
  } finally {
    await app.fechar();
  }
});

test('Conta juvenil (-18, ADR 0011): exige LGPD, isola no servidor (403) e pausa ao desvincular da última escola', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm4@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gest = await novaConta(app, { nome: 'Secretaria', email: 'sec4@escola.com' });
    const adultoFora = await novaConta(app, { nome: 'Adulto Mural', email: 'adulto@mural.com' });
    const bandaPublica = await publicar(adultoFora);
    const esc = (await admin.post('/api/admin/escolas', { nome: 'Acorde Juvenil', regiao: 'Plano Piloto', gestorEmail: gest.email })).dados;

    // Sem dados do responsável / consentimento → 400
    const semLgpd = await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Enzo',
      email: 'enzo@escola.com',
      instrumentos: ['Bateria'],
      faixaEtaria: 'menor'
    });
    assert.equal(semLgpd.status, 400);

    // Com dados do responsável e consentimento LGPD Art. 14 → 201
    const cad = await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Enzo Ferreira',
      email: 'enzo@escola.com',
      instrumentos: ['Bateria'],
      faixaEtaria: 'menor',
      responsavelNome: 'Cláudia Ferreira (mãe)',
      responsavelContato: '(61) 99812-3401',
      consentimentoResponsavel: true
    });
    assert.equal(cad.status, 201);
    assert.equal(cad.dados.aluno.faixaEtaria, 'menor');
    assert.equal(cad.dados.aluno.responsavelNome, 'Cláudia Ferreira (mãe)');

    // Enzo entra com a Senha temporária e define sua senha
    const enzo = app.cliente();
    await enzo.post('/api/entrar', { email: 'enzo@escola.com', senha: cad.dados.senhaTemporaria });
    await enzo.post('/api/senha-nova', { senha: 'senha-enzo-123', senha2: 'senha-enzo-123' });

    const sessEnzo = await enzo.get('/api/sessao');
    assert.equal(sessEnzo.dados.usuario.faixaEtaria, 'menor');

    // Isolamento estrito no servidor (403 conta-juvenil-restrita)
    const mural = await enzo.get('/api/anuncios');
    assert.equal(mural.status, 403);
    assert.equal(mural.dados.codigo, 'conta-juvenil-restrita');

    const detalheExterno = await enzo.get(`/api/anuncios/${bandaPublica.id}`);
    assert.equal(detalheExterno.status, 403);
    assert.equal(detalheExterno.dados.codigo, 'conta-juvenil-restrita');

    const disp = await enzo.put('/api/estou-disponivel', {
      instrumentos: ['Bateria'], nivel: 'Iniciante', regiao: 'Plano Piloto', frase: 'Quero tocar'
    });
    assert.equal(disp.status, 403);
    assert.equal(disp.dados.codigo, 'conta-juvenil-restrita');

    const cand = await enzo.post(`/api/anuncios/${bandaPublica.id}/interesse`, { vagas: [bandaPublica.vagasAbertas[0].id] });
    assert.equal(cand.status, 403);
    assert.equal(cand.dados.codigo, 'conta-juvenil-restrita');

    const convs = await enzo.get('/api/conversas');
    assert.equal(convs.status, 403);
    assert.equal(convs.dados.codigo, 'conta-juvenil-restrita');

    // Perfil de adulto externo, interessados, disponíveis e alerta-vagas também bloqueados para -18
    const perfAdulto = await enzo.get(`/api/perfis/${adultoFora.id}`);
    assert.equal(perfAdulto.status, 403);
    assert.equal(perfAdulto.dados.codigo, 'conta-juvenil-restrita');

    const alertaVagas = await enzo.put('/api/perfil/alerta-vagas', { ligado: true });
    assert.equal(alertaVagas.status, 403);
    assert.equal(alertaVagas.dados.codigo, 'conta-juvenil-restrita');

    const interessadosExt = await enzo.get(`/api/anuncios/${bandaPublica.id}/interessados`);
    assert.equal(interessadosExt.status, 403);
    assert.equal(interessadosExt.dados.codigo, 'conta-juvenil-restrita');

    const dispVaga = await enzo.get(`/api/anuncios/${bandaPublica.id}/vagas/${bandaPublica.vagasAbertas[0].id}/disponiveis`);
    assert.equal(dispVaga.status, 403);
    assert.equal(dispVaga.dados.codigo, 'conta-juvenil-restrita');

    // Conta -18 não pode virar gestor da escola
    const tentarGestor = await gest.post(`/api/escola/${esc.id}/gestores`, { email: 'enzo@escola.com' });
    assert.equal(tentarGestor.status, 400);

    // Enzo PODE criar Banda (servidor força fechada=true, fora do Mural), ver sua Banda e marcar Ensaio
    const suaBanda = await enzo.post('/api/anuncios', {
      titulo: 'Banda Juvenil Acorde',
      estilos: ['Rock'],
      descricao: 'Turma de sábado da escola de música.',
      objetivo: 'Prática em grupo',
      frequencia: 'Semanal',
      fechada: false,
      vagas: ['Guitarra']
    });
    assert.equal(suaBanda.status, 200);
    const detalhePropria = await enzo.get(`/api/anuncios/${suaBanda.dados.id}`);
    assert.equal(detalhePropria.status, 200);
    assert.equal(detalhePropria.dados.vagasAbertas.length, 0);
    // Confirma que NÃO vazou no Mural público para o adulto
    const muralAdulto = await adultoFora.get('/api/anuncios');
    assert.equal(muralAdulto.dados.some((a: any) => a.id === suaBanda.dados.id), false);

    // Enzo marca Ensaio na própria banda fechada
    const ens = await enzo.post('/api/ensaios', {
      anuncioId: suaBanda.dados.id,
      titulo: 'Ensaio da turma',
      dataInicio: Date.UTC(2026, 11, 20, 15, 0),
      duracaoMin: 120
    });
    assert.equal(ens.status, 201);

    // Desvincular Enzo da última escola suspende a conta e encerra a sessão imediatamente
    const desv = await gest.del(`/api/escola/${esc.id}/alunos/${cad.dados.aluno.usuarioId}`);
    assert.equal(desv.status, 200);
    assert.equal((await enzo.get('/api/sessao')).dados.usuario, null);
    const reentrar = await enzo.post('/api/entrar', { email: 'enzo@escola.com', senha: 'senha-enzo-123' });
    assert.equal(reentrar.status, 403);
  } finally {
    await app.fechar();
  }
});
