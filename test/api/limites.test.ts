// Limite de tentativas: janelas variáveis sem limpeza cruzada, Retry-After,
// separação por conta (Wi-Fi compartilhado) vs IP, Prévia só no miss e rotina protegida.
process.env.TZ = 'UTC';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioMusico } from './apoio.js';

const MIN = 60_000;
const HORA = 60 * MIN;
const SEGREDO = 'segredo-rotina-limites';

test('429 devolve Retry-After e mensagem clara; janela libera após expirar', async () => {
  const app = await iniciar({ limites: { cadastro: 2 } });
  try {
    const c1 = app.cliente();
    const body = (n: number) => ({
      email: `u${n}@exemplo.com`, email2: `u${n}@exemplo.com`,
      senha: 'senha-segura', senha2: 'senha-segura',
      nome: `Pessoa ${n}`, instrumentos: ['Voz'], maiorIdade: true
    });
    assert.equal((await c1.post('/api/cadastro', body(1))).status, 200);
    assert.equal((await app.cliente().post('/api/cadastro', body(2))).status, 200);

    const bloqueado = await app.cliente().post('/api/cadastro', body(3));
    assert.equal(bloqueado.status, 429);
    assert.equal(bloqueado.dados.codigo, 'limite');
    const retryAfter = Number(bloqueado.headers.get('retry-after'));
    assert.ok(retryAfter >= 890 && retryAfter <= 900, `Retry-After inesperado: ${retryAfter}`);
    assert.match(bloqueado.dados.erro, /minutos/i);

    // Avança 15 min + 1 s: volta a aceitar.
    app.relogio.t += 15 * MIN + 1000;
    assert.equal((await app.cliente().post('/api/cadastro', body(3))).status, 200);
  } finally {
    await app.fechar();
  }
});

test('entrar limita por IP+e-mail e também por IP isolado contra vários e-mails', async () => {
  const app = await iniciar({ limites: { entrar: 5, entrarIp: 3 } });
  try {
    const c = app.cliente();
    for (let i = 1; i <= 3; i++) {
      const r = await c.post('/api/entrar', { email: `outro${i}@exemplo.com`, senha: 'senha-errada' });
      assert.equal(r.status, 400);
    }
    const quarto = await c.post('/api/entrar', { email: 'outro4@exemplo.com', senha: 'senha-errada' });
    assert.equal(quarto.status, 429);
    assert.ok(Number(quarto.headers.get('retry-after')) >= 1);
  } finally {
    await app.fechar();
  }
});

test('rotas autenticadas contam por conta (usuarioId), não bloqueiam outra conta no mesmo IP', async () => {
  const app = await iniciar({ limites: { mensagem: 2, publicarAnuncio: 1, denuncia: 1, ensaio: 2, foto: 1, candidatura: 1, gerarConvite: 1 } });
  try {
    const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
    const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz'] });
    const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Bateria'] });

    // Publicar anúncio: limite 1 por conta (Bia ainda consegue no mesmo IP).
    const banda = await publicar(lia, anuncioMusico());
    assert.equal((await lia.post('/api/anuncios', anuncioMusico({ titulo: 'Segunda' }))).status, 429);
    assert.equal((await bia.post('/api/anuncios', anuncioMusico({ titulo: 'Banda da Bia' }))).status, 200);

    // Candidatura: limite 1 por conta; Rui estoura, Bia ainda pode.
    const vagaId = banda.vagasAbertas[0].id;
    const candRui = await rui.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [vagaId] });
    assert.equal(candRui.status, 200);
    assert.equal((await rui.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [vagaId] })).status, 429);

    // Mensagens: 2 por minuto para Rui; Lia ainda envia no mesmo IP.
    const contatoId = candRui.dados.contatoId;
    await lia.post(`/api/conversas/${contatoId}/decisao`, { decisao: 'aprovado' });
    assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi 1' })).status, 200);
    assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi 2' })).status, 200);
    const msg3 = await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi 3' });
    assert.equal(msg3.status, 429);
    assert.ok(Number(msg3.headers.get('retry-after')) <= 60);
    assert.equal((await lia.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi da Lia' })).status, 200);

    // Denúncia: limite 1 por hora.
    assert.equal((await rui.post('/api/denuncias', { alvoTipo: 'anuncio', alvoId: banda.id, motivo: 'golpe' })).status, 200);
    assert.equal((await rui.post('/api/denuncias', { alvoTipo: 'anuncio', alvoId: banda.id, motivo: 'golpe' })).status, 429);

    // Gerar link da banda: limite 1.
    assert.equal((await lia.post(`/api/anuncios/${banda.id}/convite-banda`)).status, 200);
    assert.equal((await lia.post(`/api/anuncios/${banda.id}/convite-banda`)).status, 429);

    // Ensaio + nota: compartilham cota 'ensaio' (2).
    const inicio = app.relogio.t + 24 * HORA;
    const e1 = await lia.post('/api/ensaios', { anuncioId: banda.id, titulo: 'E1', dataInicio: inicio, duracaoMin: 120 });
    assert.equal(e1.status, 201);
    assert.equal((await lia.post(`/api/ensaios/${e1.dados.id}/notas`, { momento: 'pauta', texto: 'Afinar' })).status, 201);
    assert.equal((await lia.post(`/api/ensaios/${e1.dados.id}/notas`, { momento: 'pauta', texto: 'Mais uma' })).status, 429);

    // Foto: limite 1 por hora (mesmo se inválida ou válida, a tentativa conta).
    const pngMinimo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
    assert.equal((await lia.put('/api/perfil/foto', { foto: pngMinimo })).status, 200);
    assert.equal((await lia.put('/api/perfil/foto', { foto: pngMinimo })).status, 429);
  } finally {
    await app.fechar();
  }
});

test('janela curta (1 min) nunca apaga contador de janela longa (1 h) e rotina limpa apenas expiradas', async () => {
  const app = await iniciar({ env: { ROTINA_SEGREDO: SEGREDO }, limites: { mensagem: 100, denuncia: 1 } });
  try {
    const lia = await novaConta(app, { nome: 'Lia' });
    const rui = await novaConta(app, { nome: 'Rui' });
    const banda = await publicar(lia, anuncioMusico());
    const cand = await rui.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] });
    await lia.post(`/api/conversas/${cand.dados.contatoId}/decisao`, { decisao: 'aprovado' });

    // Estoura cota de denúncia (janela de 1 h).
    assert.equal((await rui.post('/api/denuncias', { alvoTipo: 'anuncio', alvoId: banda.id, motivo: 'golpe' })).status, 200);

    // Avança 2 min (janela de mensagem de 1 min já expirou, mas denúncia de 1 h ainda vale!).
    app.relogio.t += 2 * MIN;
    await rui.post(`/api/conversas/${cand.dados.contatoId}/mensagens`, { texto: 'Oi' });
    const rRotina1 = await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: `Bearer ${SEGREDO}` } });
    assert.equal(rRotina1.status, 200);

    // Denúncia de 1 h continua bloqueada!
    assert.equal((await rui.post('/api/denuncias', { alvoTipo: 'anuncio', alvoId: banda.id, motivo: 'golpe' })).status, 429);

    // Avança mais 60 min: rotina limpa as tentativas expiradas e denúncia volta a passar.
    app.relogio.t += 60 * MIN;
    const rRotina2 = await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: `Bearer ${SEGREDO}` } });
    assert.equal(rRotina2.status, 200);
    const dadosRotina2 = await rRotina2.json() as { tentativasLimpas: number };
    assert.ok(dadosRotina2.tentativasLimpas >= 1, 'esperava limpar ao menos uma tentativa expirada');
    assert.equal((await rui.post('/api/denuncias', { alvoTipo: 'perfil', alvoId: lia.id, motivo: 'golpe' })).status, 200);
  } finally {
    await app.fechar();
  }
});

test('rotas públicas: imagem.png só consome cota no render (302 não conta), convite-banda e rotina inválida limitam por IP', async () => {
  const app = await iniciar({ env: { ROTINA_SEGREDO: SEGREDO }, limites: { previaImagem: 1, verConvite: 2, rotinaInvalida: 2 } });
  try {
    const lia = await novaConta(app, { nome: 'Lia' });
    const banda = await publicar(lia, anuncioMusico());

    // Redirect 302 (sem ?v= certo) não consome cota da Prévia.
    for (let i = 0; i < 3; i++) {
      const r302 = await fetch(`${app.base}/api/anuncios/${banda.id}/imagem.png`, { redirect: 'manual' });
      assert.equal(r302.status, 302);
    }
    const r302 = await fetch(`${app.base}/api/anuncios/${banda.id}/imagem.png`, { redirect: 'manual' });
    const loc = r302.headers.get('location')!;
    // 1º render com versão certa passa (200 PNG); 2º estoura o limite de render (429).
    const r1 = await fetch(app.base + loc);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('content-type'), 'image/png');
    const r2 = await fetch(app.base + loc);
    assert.equal(r2.status, 429);
    assert.ok(Number(r2.headers.get('retry-after')) >= 1);

    // Consulta de Link da banda público por IP.
    assert.equal((await app.cliente().get('/api/convite-banda/nao-existe-1')).status, 404);
    assert.equal((await app.cliente().get('/api/convite-banda/nao-existe-2')).status, 404);
    assert.equal((await app.cliente().get('/api/convite-banda/nao-existe-3')).status, 429);

    // Rotina: tentativas com segredo errado batem em 429, mas o segredo certo continua funcionando!
    assert.equal((await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: 'Bearer errado' } })).status, 401);
    assert.equal((await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: 'Bearer errado' } })).status, 401);
    assert.equal((await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: 'Bearer errado' } })).status, 429);
    assert.equal((await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: `Bearer ${SEGREDO}` } })).status, 200);
  } finally {
    await app.fechar();
  }
});
