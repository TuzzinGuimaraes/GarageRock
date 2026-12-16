// Transferência de liderança da Banda (app + /escola): permissões ADR 0002, regra -18 (ADR 0011), conversas e avisos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { iniciar, novaConta, publicar, type AppTeste } from './apoio.js';

async function promoverAdmin(app: AppTeste, id: number) {
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, id));
}

test('Transferência no app: permissões, validações, troca atômica na formação e avisos para toda a banda', async () => {
  const app = await iniciar();
  try {
    const lider = await novaConta(app, { nome: 'Lia Líder', instrumentos: ['Guitarra'] });
    const int1 = await novaConta(app, { nome: 'Rui Baixo', instrumentos: ['Baixo'] });
    const int2 = await novaConta(app, { nome: 'Téo Batera', instrumentos: ['Bateria'] });
    const estranho = await novaConta(app, { nome: 'Zé Estranho', instrumentos: ['Voz'] });
    const banda = await publicar(lider);

    // Adiciona integrante sem conta e convida Rui via convite de formação (aparecer: false)
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/integrantes`, { instrumento: 'Teclado', nome: 'Sem Conta' })).status, 200);
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/integrantes`, { instrumento: 'Baixo', nome: 'Rui' })).status, 200);
    const detInicial = (await lider.get(`/api/anuncios/${banda.id}`)).dados;
    const regRui = detInicial.integrantes.find((i: { nome: string }) => i.nome === 'Rui');
    const tokRui = (await lider.post(`/api/anuncios/${banda.id}/integrantes/${regRui.id}/convite`)).dados.token;
    assert.equal((await int1.post(`/api/convites/${tokRui}/aceitar`, { aparecer: false })).status, 200);

    // Antes de confirmar (estado 'aceito'), Rui não pode receber liderança
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: int1.id })).status, 400);

    // Confirma vínculo de Rui e entra Téo pelo link da banda
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/integrantes/${regRui.id}/confirmar`)).status, 200);
    const tokBanda = (await lider.post(`/api/anuncios/${banda.id}/convite-banda`)).dados.token;
    assert.equal((await int2.post(`/api/convite-banda/${tokBanda}/entrar`, { instrumento: 'Bateria' })).status, 200);

    // Detalhe expõe usuarioId de integrante vinculado mesmo com aparecer=false apenas para o Líder
    const detLider = (await lider.get(`/api/anuncios/${banda.id}`)).dados;
    const ruiNoDet = detLider.integrantes.find((i: { id: number }) => i.id === regRui.id);
    assert.equal(ruiNoDet.usuarioId, int1.id);
    assert.equal(ruiNoDet.perfilId, undefined);
    const detEstranho = (await estranho.get(`/api/anuncios/${banda.id}`)).dados;
    assert.equal(detEstranho.integrantes.find((i: { id: number }) => i.id === regRui.id).usuarioId, undefined);

    // Casos negativos: visitante (401), integrante (403), estranho (403), si mesmo (400), estranho como alvo (400)
    assert.equal((await app.cliente().post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: int1.id })).status, 401);
    assert.equal((await int1.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: int2.id })).status, 403);
    assert.equal((await estranho.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: int1.id })).status, 403);
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: lider.id })).status, 400);
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: estranho.id })).status, 400);

    // Bloqueio entre líder e integrante bloqueia transferência via app (403); desbloquear restaura
    assert.equal((await lider.post('/api/bloqueios', { usuarioId: int2.id })).status, 200);
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: int2.id })).status, 403);
    assert.equal((await lider.del(`/api/bloqueios/${int2.id}`)).status, 200);

    // Alvo suspenso não pode assumir liderança (400)
    await app.db.orm.update(usuarios).set({ suspensoEm: app.relogio.t }).where(eq(usuarios.id, int2.id!));
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: int2.id })).status, 400);
    await app.db.orm.update(usuarios).set({ suspensoEm: null }).where(eq(usuarios.id, int2.id!));

    // Líder transfere para Rui (int1)
    const transf = await lider.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: int1.id });
    assert.equal(transf.status, 200);
    assert.deepEqual(transf.dados, { ok: true, novoLider: { id: int1.id, nome: 'Rui Baixo' } });

    // Novo Líder passa a gerir; antigo Líder perde gerir (403) mas segue como Integrante vinculado
    assert.equal((await int1.post(`/api/anuncios/${banda.id}/vagas`, { instrumento: 'Teclado' })).status, 200);
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/vagas`, { instrumento: 'Voz' })).status, 403);
    assert.equal((await lider.get(`/api/anuncios/${banda.id}/repertorio`)).status, 200);

    const meusLia = (await lider.get('/api/meus-anuncios')).dados;
    assert.equal(meusLia.find((b: { id: number }) => b.id === banda.id).meuPapel, 'integrante');
    const meusRui = (await int1.get('/api/meus-anuncios')).dados;
    assert.equal(meusRui.find((b: { id: number }) => b.id === banda.id).meuPapel, 'lider');

    // Formação após troca: Rui não está duplicado em integrantes, Lia entrou como vinculada
    const detApos = (await int1.get(`/api/anuncios/${banda.id}`)).dados;
    assert.equal(detApos.autor.id, int1.id);
    assert.equal(detApos.integrantes.some((i: { usuarioId?: number }) => i.usuarioId === int1.id), false);
    const liaIntegrante = detApos.integrantes.find((i: { usuarioId?: number }) => i.usuarioId === lider.id);
    assert.equal(liaIntegrante.estado, 'vinculado');
    assert.equal(liaIntegrante.instrumento, 'Guitarra');

    // Avisos: Rui (novo líder) e Téo (outro integrante) recebem; Lia (autora) não recebe
    const avisosRui = (await int1.get('/api/avisos')).dados;
    const avRui = avisosRui.find((a: { evento: string }) => a.evento === 'lideranca-transferida');
    assert.ok(avRui);
    assert.match(avRui.resumo, /passou a liderança da banda para você/);

    const avisosTeo = (await int2.get('/api/avisos')).dados;
    const avTeo = avisosTeo.find((a: { evento: string }) => a.evento === 'lideranca-transferida');
    assert.ok(avTeo);
    assert.match(avTeo.resumo, /Rui Baixo/);

    const avisosLia = (await lider.get('/api/avisos')).dados;
    assert.equal(avisosLia.some((a: { evento: string }) => a.evento === 'lideranca-transferida'), false);
  } finally {
    await app.fechar();
  }
});

test('Conversas/Candidaturas: novo Líder herda candidaturas abertas e eventual auto-contato antigo é saneado', async () => {
  const app = await iniciar();
  try {
    const lider = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
    const candEfetivado = await novaConta(app, { nome: 'Rui', instrumentos: ['Baixo'] });
    const candAberto = await novaConta(app, { nome: 'Bia', instrumentos: ['Voz'] });
    const banda = await publicar(lider);

    // Rui e Bia se candidatam
    const cRui = (await candEfetivado.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] })).dados.contatoId;
    const cBia = (await candAberto.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[1].id] })).dados.contatoId;
    assert.equal((await candAberto.post(`/api/conversas/${cBia}/mensagens`, { texto: 'Oi, quero tocar!' })).status, 200);

    // Lia aprova e efetiva Rui na banda
    assert.equal((await lider.post(`/api/conversas/${cRui}/decisao`, { decisao: 'aprovado' })).status, 200);
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/efetivar/${cRui}`)).status, 200);

    // Lia transfere liderança para Rui (que tinha contato cRui como interessado)
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/transferir-lideranca`, { novoLiderId: candEfetivado.id })).status, 200);

    // Rui herda a conversa/candidatura de Bia, e seu antigo contato cRui NÃO aparece como conversa consigo mesmo
    const convsRui = (await candEfetivado.get('/api/conversas')).dados;
    assert.equal(convsRui.some((c: { id: number }) => c.id === cBia), true);
    assert.equal(convsRui.some((c: { id: number }) => c.id === cRui), false);
    assert.equal((await candEfetivado.get(`/api/conversas/${cRui}`)).status, 404);

    const interessadosRui = (await candEfetivado.get(`/api/anuncios/${banda.id}/interessados`)).dados;
    assert.equal(interessadosRui.some((c: { contatoId: number }) => c.contatoId === cBia), true);
    assert.equal(interessadosRui.some((c: { contatoId: number }) => c.contatoId === cRui), false);

    // Rui responde e aprova Bia como novo Líder; Lia não acessa mais cBia
    assert.equal((await candEfetivado.post(`/api/conversas/${cBia}/decisao`, { decisao: 'aprovado' })).status, 200);
    assert.equal((await lider.get(`/api/conversas/${cBia}`)).status, 404);
  } finally {
    await app.fechar();
  }
});

test('Regra -18 (ADR 0011) e troca pela Secretaria no /escola com isolamento entre escolas', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-tl@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gest1 = await novaConta(app, { nome: 'Marina', email: 'marina-tl@escola.com' });
    const gest2 = await novaConta(app, { nome: 'Carlos', email: 'carlos-tl@outra.com' });
    const esc1 = (await admin.post('/api/admin/escolas', { nome: 'Escola Acorde', regiao: 'Plano Piloto', gestorEmail: gest1.email })).dados;
    const esc2 = (await admin.post('/api/admin/escolas', { nome: 'Outra Escola', regiao: 'Taguatinga', gestorEmail: gest2.email })).dados;

    const cLia = (await gest1.post(`/api/escola/${esc1.id}/alunos`, {
      nome: 'Lia', email: 'lia.tl@escola.com', instrumentos: ['Guitarra'], faixaEtaria: 'adulto'
    })).dados;
    const cEnzo = (await gest1.post(`/api/escola/${esc1.id}/alunos`, {
      nome: 'Enzo', email: 'enzo.tl@escola.com', instrumentos: ['Bateria'], faixaEtaria: 'menor',
      responsavelNome: 'Cláudia', responsavelContato: '(61) 99999-0000', consentimentoResponsavel: true
    })).dados;
    const cCaio = (await gest1.post(`/api/escola/${esc1.id}/alunos`, {
      nome: 'Caio', email: 'caio.tl@escola.com', instrumentos: ['Baixo'], faixaEtaria: 'adulto'
    })).dados;
    const foraDaEscola = await novaConta(app, { nome: 'Externo', instrumentos: ['Teclado'] });

    const liaCli = app.cliente();
    await liaCli.post('/api/entrar', { email: 'lia.tl@escola.com', senha: cLia.senhaTemporaria });
    await liaCli.post('/api/senha-nova', { senha: 'senha-lia-1', senha2: 'senha-lia-1' });

    const enzoCli = app.cliente();
    await enzoCli.post('/api/entrar', { email: 'enzo.tl@escola.com', senha: cEnzo.senhaTemporaria });
    await enzoCli.post('/api/senha-nova', { senha: 'senha-enzo-1', senha2: 'senha-enzo-1' });

    // 1. Banda pública (com vaga aberta) + Enzo (-18) vinculado via link -> bloqueia transferir para -18 (403 conta-juvenil-restrita)
    const bandaPublica = await publicar(liaCli);
    const tokPub = (await liaCli.post(`/api/anuncios/${bandaPublica.id}/convite-banda`)).dados.token;
    assert.equal((await enzoCli.post(`/api/convite-banda/${tokPub}/entrar`, { instrumento: 'Bateria' })).status, 200);

    const bloqApp = await liaCli.post(`/api/anuncios/${bandaPublica.id}/transferir-lideranca`, { novoLiderId: cEnzo.aluno.usuarioId });
    assert.equal(bloqApp.status, 403);
    assert.equal(bloqApp.dados.codigo, 'conta-juvenil-restrita');

    const bloqEscola = await gest1.post(`/api/escola/${esc1.id}/bandas/${bandaPublica.id}/transferir-lideranca`, { novoLiderId: cEnzo.aluno.usuarioId });
    assert.equal(bloqEscola.status, 403);
    assert.equal(bloqEscola.dados.codigo, 'conta-juvenil-restrita');

    // Mesmo fechando todas as vagas, banda com candidatura existente continua bloqueada para -18
    assert.equal((await foraDaEscola.post(`/api/anuncios/${bandaPublica.id}/interesse`, { vagas: [bandaPublica.vagasAbertas[0].id] })).status, 200);
    for (const v of bandaPublica.vagasAbertas) {
      assert.equal((await liaCli.patch(`/api/anuncios/${bandaPublica.id}/vagas/${v.id}`, { aberta: false })).status, 200);
    }
    const bloqComCand = await liaCli.post(`/api/anuncios/${bandaPublica.id}/transferir-lideranca`, { novoLiderId: cEnzo.aluno.usuarioId });
    assert.equal(bloqComCand.status, 403);
    assert.equal(bloqComCand.dados.codigo, 'conta-juvenil-restrita');

    // Banda com formacao_aberta = 1 também bloqueia transferir para -18
    const bandaAberta = (await liaCli.post('/api/anuncios', {
      titulo: 'Jam Aberta', estilos: ['Rock'], descricao: 'Formação em aberto para teste -18.',
      objetivo: 'Tocar', frequencia: 'Semanal', horarios: 'Noite', formacaoAberta: true
    })).dados;
    const tokAberta = (await liaCli.post(`/api/anuncios/${bandaAberta.id}/convite-banda`)).dados.token;
    assert.equal((await enzoCli.post(`/api/convite-banda/${tokAberta}/entrar`, { instrumento: 'Bateria' })).status, 200);
    const bloqFormAberta = await liaCli.post(`/api/anuncios/${bandaAberta.id}/transferir-lideranca`, { novoLiderId: cEnzo.aluno.usuarioId });
    assert.equal(bloqFormAberta.status, 403);
    assert.equal(bloqFormAberta.dados.codigo, 'conta-juvenil-restrita');

    // 2. Banda fechada da escola (Lia líder, Enzo -18 e Caio integrantes)
    const bandaFechada = (await gest1.post(`/api/escola/${esc1.id}/bandas`, {
      titulo: 'Turma Quinta', estilos: ['Rock'], liderId: cLia.aluno.usuarioId,
      integrantes: [
        { usuarioId: cLia.aluno.usuarioId, instrumento: 'Guitarra' },
        { usuarioId: cEnzo.aluno.usuarioId, instrumento: 'Bateria' },
        { usuarioId: cCaio.aluno.usuarioId, instrumento: 'Baixo' }
      ]
    })).dados;

    // Adiciona externo via link na banda fechada -> escola não pode transferir liderança para quem não é aluno da escola
    const tokFechada = (await liaCli.post(`/api/anuncios/${bandaFechada.id}/convite-banda`)).dados.token;
    assert.equal((await foraDaEscola.post(`/api/convite-banda/${tokFechada}/entrar`, { instrumento: 'Teclado' })).status, 200);
    assert.equal((await gest1.post(`/api/escola/${esc1.id}/bandas/${bandaFechada.id}/transferir-lideranca`, { novoLiderId: foraDaEscola.id })).status, 403);

    // Gestor de outra escola não mexe na banda da escola 1 (nem pela rota da escola 2 -> 404, nem pela rota da escola 1 -> 403)
    assert.equal((await gest2.post(`/api/escola/${esc2.id}/bandas/${bandaFechada.id}/transferir-lideranca`, { novoLiderId: cEnzo.aluno.usuarioId })).status, 404);
    assert.equal((await gest2.post(`/api/escola/${esc1.id}/bandas/${bandaFechada.id}/transferir-lideranca`, { novoLiderId: cEnzo.aluno.usuarioId })).status, 403);

    // Gestor da escola 1 transfere liderança para Enzo (-18) em banda fechada -> sucesso!
    const okEscola = await gest1.post(`/api/escola/${esc1.id}/bandas/${bandaFechada.id}/transferir-lideranca`, { novoLiderId: cEnzo.aluno.usuarioId });
    assert.equal(okEscola.status, 200);
    assert.equal(okEscola.dados.novoLider.id, cEnzo.aluno.usuarioId);

    // Tanto o novo líder (Enzo) quanto a antiga líder (Lia) recebem Aviso citando a escola
    const avEnzo = (await enzoCli.get('/api/avisos')).dados.find((a: { evento: string }) => a.evento === 'lideranca-transferida');
    const avLia = (await liaCli.get('/api/avisos')).dados.find((a: { evento: string }) => a.evento === 'lideranca-transferida');
    assert.match(avEnzo.resumo, /Escola Acorde/);
    assert.match(avLia.resumo, /Enzo.*Escola Acorde/);

    // Enzo (-18), agora líder da banda fechada, transfere liderança para Caio pelo app
    const voltaApp = await enzoCli.post(`/api/anuncios/${bandaFechada.id}/transferir-lideranca`, { novoLiderId: cCaio.aluno.usuarioId });
    assert.equal(voltaApp.status, 200);
    assert.equal(voltaApp.dados.novoLider.id, cCaio.aluno.usuarioId);
  } finally {
    await app.fechar();
  }
});
