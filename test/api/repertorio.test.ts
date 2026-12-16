// Repertório leve da Banda: CRUD, permissões ADR 0002, vínculo na Pauta/Tryout/Pendências e contagem no /escola.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { bandaMusicas, usuarios } from '../../server/db/schema.js';
import { MAX_MUSICAS_BANDA } from '../../shared/schemas.js';
import { DIA, iniciar, novaConta, publicar, type AppTeste } from './apoio.js';

async function promoverAdmin(app: AppTeste, id: number) {
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, id));
}

test('Repertório: permissões Líder/Integrante/Candidato/estranho, CRUD e validações', async () => {
  const app = await iniciar();
  try {
    const lider = await novaConta(app, { nome: 'Lia Líder', instrumentos: ['Guitarra'] });
    const integrante = await novaConta(app, { nome: 'Rui Integrante', instrumentos: ['Baixo'] });
    const candidato = await novaConta(app, { nome: 'Bia Candidata', instrumentos: ['Voz'] });
    const estranho = await novaConta(app, { nome: 'Caio Estranho', instrumentos: ['Bateria'] });

    const banda = await publicar(lider);
    const tokenLink = (await lider.post(`/api/anuncios/${banda.id}/convite-banda`)).dados.token;
    await integrante.post(`/api/convite-banda/${tokenLink}/entrar`, { instrumento: 'Baixo' });

    // Visitante (401), estranho (403) e candidato (403) não acessam o repertório.
    assert.equal((await app.cliente().get(`/api/anuncios/${banda.id}/repertorio`)).status, 401);
    assert.equal((await estranho.get(`/api/anuncios/${banda.id}/repertorio`)).status, 403);
    assert.equal((await estranho.post(`/api/anuncios/${banda.id}/repertorio`, { titulo: 'X' })).status, 403);

    const candRes = await candidato.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] });
    await lider.post(`/api/conversas/${candRes.dados.contatoId}/decisao`, { decisao: 'aprovado' });
    assert.equal((await candidato.get(`/api/anuncios/${banda.id}/repertorio`)).status, 403);

    // Líder adiciona música com 2 links e validações de URL/máximo de links.
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/repertorio`, {
      titulo: 'Link ruim', links: [{ url: 'javascript:alert(1)' }]
    })).status, 400);
    assert.equal((await lider.post(`/api/anuncios/${banda.id}/repertorio`, {
      titulo: 'Links demais', links: [{ url: 'https://a.com' }, { url: 'https://b.com' }, { url: 'https://c.com' }]
    })).status, 400);

    const mLider = await lider.post(`/api/anuncios/${banda.id}/repertorio`, {
      titulo: 'Tempo Perdido',
      artista: 'Legião Urbana',
      status: 'ensaiando',
      tom: 'Em · começar no violão',
      links: [
        { url: 'https://www.cifraclub.com.br/legiao-urbana/tempo-perdido/', rotulo: 'Cifra' },
        { url: 'https://youtu.be/abc123', rotulo: 'Áudio original' }
      ]
    });
    assert.equal(mLider.status, 201);
    assert.equal(mLider.dados.status, 'ensaiando');
    assert.equal(mLider.dados.links.length, 2);

    // Integrante adiciona música própria, edita música do Líder (muda status) e NÃO pode remover música do Líder.
    const mInt = await integrante.post(`/api/anuncios/${banda.id}/repertorio`, {
      titulo: 'Come As You Are',
      artista: 'Nirvana'
    });
    assert.equal(mInt.status, 201);
    assert.equal(mInt.dados.status, 'para_tirar');

    const editada = await integrante.patch(`/api/anuncios/${banda.id}/repertorio/${mLider.dados.id}`, { status: 'pronta' });
    assert.equal(editada.status, 200);
    assert.equal(editada.dados.status, 'pronta');

    assert.equal((await integrante.patch(`/api/anuncios/${banda.id}/repertorio/${mLider.dados.id}`, {})).status, 400);
    assert.equal((await integrante.del(`/api/anuncios/${banda.id}/repertorio/${mLider.dados.id}`)).status, 403);

    const listaInt = await integrante.get(`/api/anuncios/${banda.id}/repertorio`);
    assert.equal(listaInt.status, 200);
    assert.deepEqual(listaInt.dados.resumo, { total: 2, paraTirar: 1, ensaiando: 0, prontas: 1 });
    assert.equal(listaInt.dados.musicas.find((m: { id: number }) => m.id === mLider.dados.id).podeRemover, false);
    assert.equal(listaInt.dados.musicas.find((m: { id: number }) => m.id === mInt.dados.id).podeRemover, true);

    // Integrante remove a própria música; Líder remove qualquer música; 404 para ID inexistente.
    assert.equal((await integrante.del(`/api/anuncios/${banda.id}/repertorio/${mInt.dados.id}`)).status, 200);
    assert.equal((await lider.del(`/api/anuncios/${banda.id}/repertorio/${mLider.dados.id}`)).status, 200);
    assert.equal((await lider.del(`/api/anuncios/${banda.id}/repertorio/99999`)).status, 404);
  } finally {
    await app.fechar();
  }
});

test('Ponte Repertório -> Pauta: auto-preenche texto, Tryout vê links sem ver repertório inteiro e Pendência preserva música', async () => {
  const app = await iniciar();
  try {
    const lider = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
    const integrante = await novaConta(app, { nome: 'Rui', instrumentos: ['Baixo'] });
    const candidato = await novaConta(app, { nome: 'Bia', instrumentos: ['Voz'] });
    const outraBanda = await publicar(integrante);

    const banda = await publicar(lider);
    const tokenLink = (await lider.post(`/api/anuncios/${banda.id}/convite-banda`)).dados.token;
    await integrante.post(`/api/convite-banda/${tokenLink}/entrar`, { instrumento: 'Baixo' });

    const candRes = await candidato.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] });
    await lider.post(`/api/conversas/${candRes.dados.contatoId}/decisao`, { decisao: 'aprovado' });

    const musica = (await lider.post(`/api/anuncios/${banda.id}/repertorio`, {
      titulo: 'Pais e Filhos',
      artista: 'Legião Urbana',
      tom: 'G · refrão forte',
      links: [{ url: 'https://www.cifraclub.com.br/legiao-urbana/pais-e-filhos/', rotulo: 'Cifra' }]
    })).dados;
    const musicaOutra = (await integrante.post(`/api/anuncios/${outraBanda.id}/repertorio`, {
      titulo: 'Música de Outra Banda'
    })).dados;

    const ensaio1 = (await lider.post('/api/ensaios', {
      anuncioId: banda.id,
      titulo: 'Tryout da Bia',
      dataInicio: app.relogio.t + 2 * DIA,
      candidatos: [{ contatoId: candRes.dados.contatoId, instrumentos: ['Voz'] }]
    })).dados;

    // Não permite vincular música no Pós-ensaio nem música de outra banda.
    assert.equal((await lider.post(`/api/ensaios/${ensaio1.id}/notas`, { momento: 'pos_ensaio', musicaId: musica.id })).status, 400);
    assert.equal((await lider.post(`/api/ensaios/${ensaio1.id}/notas`, { momento: 'pauta', musicaId: musicaOutra.id })).status, 404);

    // Adiciona música na Pauta sem precisar enviar texto.
    const nota = await integrante.post(`/api/ensaios/${ensaio1.id}/notas`, { momento: 'pauta', musicaId: musica.id });
    assert.equal(nota.status, 201);

    // Repetir a mesma música ainda aberta na Pauta é idempotente (não duplica e retorna jaExistia).
    const repetida = await lider.post(`/api/ensaios/${ensaio1.id}/notas`, { momento: 'pauta', musicaId: musica.id });
    assert.equal(repetida.dados.id, nota.dados.id);
    assert.equal(repetida.dados.jaExistia, true);

    // Candidata do Tryout enxerga a música e o link clicável na Pauta, mesmo levando 403 no repertório geral!
    const ensaiosBia = (await candidato.get('/api/ensaios')).dados;
    assert.equal(ensaiosBia[0].notas.length, 1);
    const itemPautaBia = ensaiosBia[0].notas.find((n: { id: number }) => n.id === nota.dados.id);
    assert.equal(itemPautaBia.texto, 'Pais e Filhos — Legião Urbana');
    assert.equal(itemPautaBia.musica.tom, 'G · refrão forte');
    assert.equal(itemPautaBia.musica.links[0].url, 'https://www.cifraclub.com.br/legiao-urbana/pais-e-filhos/');

    // Avança o tempo além do 1º ensaio, marca 2º ensaio e traz a pendência preservando `musica`!
    app.avancar(3);
    const ensaio2 = (await lider.post('/api/ensaios', {
      anuncioId: banda.id,
      titulo: 'Ensaio seguinte',
      dataInicio: app.relogio.t + 2 * DIA
    })).dados;
    const trazida = await lider.post(`/api/ensaios/${ensaio2.id}/pendencias`, { notaId: nota.dados.id });
    assert.equal(trazida.status, 201);

    const ensaiosLider = (await lider.get('/api/ensaios')).dados;
    const e2 = ensaiosLider.find((e: { id: number }) => e.id === ensaio2.id);
    const notaTrazida = e2.notas.find((n: { id: number }) => n.id === trazida.dados.id);
    assert.equal(notaTrazida.musica.id, musica.id);
    assert.equal(notaTrazida.musica.links.length, 1);

    // Após concluir a nota da música, permite adicionar novamente na Pauta.
    assert.equal((await lider.patch(`/api/ensaios/${ensaio2.id}/notas/${trazida.dados.id}`, { concluido: true })).status, 200);
    const reAdicionada = await lider.post(`/api/ensaios/${ensaio2.id}/notas`, { momento: 'pauta', musicaId: musica.id });
    assert.equal(reAdicionada.status, 201);
    assert.notEqual(reAdicionada.dados.id, trazida.dados.id);
  } finally {
    await app.fechar();
  }
});

test('Repertório funciona para conta juvenil (-18) e aparece resumido em /api/escola/:id/bandas', async () => {
  const app = await iniciar();
  try {
    const admin = await novaConta(app, { nome: 'Admin', email: 'adm-rep@gr.com' });
    await promoverAdmin(app, admin.id!);
    const gest = await novaConta(app, { nome: 'Marina', email: 'marina-rep@escola.com' });
    const esc = (await admin.post('/api/admin/escolas', { nome: 'Escola Acorde', regiao: 'Plano Piloto', gestorEmail: gest.email })).dados;

    const cLia = (await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Lia', email: 'lia.rep@escola.com', instrumentos: ['Guitarra'], faixaEtaria: 'adulto'
    })).dados;
    const cEnzo = (await gest.post(`/api/escola/${esc.id}/alunos`, {
      nome: 'Enzo', email: 'enzo.rep@escola.com', instrumentos: ['Bateria'], faixaEtaria: 'menor',
      responsavelNome: 'Cláudia', responsavelContato: '(61) 99999-0000', consentimentoResponsavel: true
    })).dados;

    const banda = (await gest.post(`/api/escola/${esc.id}/bandas`, {
      titulo: 'Turma Terça', estilos: ['Rock'], liderId: cEnzo.aluno.usuarioId,
      integrantes: [
        { usuarioId: cEnzo.aluno.usuarioId, instrumento: 'Bateria' },
        { usuarioId: cLia.aluno.usuarioId, instrumento: 'Guitarra' }
      ]
    })).dados;

    const enzoCli = app.cliente();
    await enzoCli.post('/api/entrar', { email: 'enzo.rep@escola.com', senha: cEnzo.senhaTemporaria });
    await enzoCli.post('/api/senha-nova', { senha: 'senha-enzo-1', senha2: 'senha-enzo-1' });

    assert.equal((await enzoCli.post(`/api/anuncios/${banda.id}/repertorio`, { titulo: 'Música 1', status: 'pronta' })).status, 201);
    assert.equal((await enzoCli.post(`/api/anuncios/${banda.id}/repertorio`, { titulo: 'Música 2', status: 'ensaiando' })).status, 201);

    const bandasEscola = (await gest.get(`/api/escola/${esc.id}/bandas`)).dados;
    assert.deepEqual(bandasEscola[0].repertorio, { total: 2, prontas: 1 });

    // Respeita o teto de MAX_MUSICAS_BANDA (100) por banda.
    const extras = Array.from({ length: MAX_MUSICAS_BANDA - 2 }, (_, idx) => ({
      anuncioId: banda.id,
      autorId: cEnzo.aluno.usuarioId,
      titulo: `Música extra ${idx + 1}`,
      artista: '',
      status: 'para_tirar',
      tom: '',
      links: '[]',
      criadaEm: app.relogio.t,
      atualizadaEm: app.relogio.t
    }));
    await app.db.orm.insert(bandaMusicas).values(extras);
    const alemDoLimite = await enzoCli.post(`/api/anuncios/${banda.id}/repertorio`, { titulo: 'Música 101' });
    assert.equal(alemDoLimite.status, 400);
  } finally {
    await app.fechar();
  }
});
