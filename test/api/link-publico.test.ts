// Link da banda aberto sem conta e prévia no WhatsApp (ticket 14): rota pública do convite, metatags og: e imagem da prévia.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { anuncioMusico, iniciar, novaConta, publicar, type AppTeste, type ClienteTeste } from './apoio.js';

let app: AppTeste, lia: ClienteTeste, admin: ClienteTeste, visitante: ClienteTeste;

before(async () => {
  app = await iniciar();
  lia = await novaConta(app, { nome: 'Lia', email: 'lia.lider@exemplo.com' });
  admin = await novaConta(app, { nome: 'Responsável' });
  await app.db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, admin.id!));
  visitante = app.cliente();
});
after(() => app.fechar());

async function bandaComLink(lider: ClienteTeste, extra: Record<string, unknown> = {}) {
  const banda = await publicar(lider, anuncioMusico({ regiao: 'Gama', ...extra }));
  const { token } = (await lider.post(`/api/anuncios/${banda.id}/convite-banda`)).dados;
  return { banda, token: token as string };
}

test('Link da banda sem conta: mostra nome, estilos, Região e Formação pública, sem dado privado', async () => {
  const rui = await novaConta(app, { nome: 'Rui', email: 'rui.integrante@exemplo.com', instrumentos: ['Bateria'] });
  const { banda, token } = await bandaComLink(lia);
  assert.equal((await rui.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Bateria' })).status, 200);

  const r = await visitante.get(`/api/convite-banda/${token}`);
  assert.equal(r.status, 200);
  assert.equal(r.dados.anuncio.titulo, 'Trio de garagem');
  assert.deepEqual(r.dados.anuncio.estilos, ['Rock', 'Indie']);
  assert.equal(r.dados.anuncio.regiao, 'Gama');
  assert.equal(r.dados.autor, 'Lia');
  assert.deepEqual(r.dados.formacao, [
    { instrumento: 'Guitarra', nome: 'Lia' },
    { instrumento: 'Baixo', nome: 'Caio' },
    { instrumento: 'Bateria', nome: 'Rui' }
  ]);
  assert.equal(r.dados.souAutor, false);
  assert.equal(r.dados.jaIntegrante, false);
  const texto = JSON.stringify(r.dados);
  for (const privado of ['@exemplo.com', 'usuarioId', 'perfilId', 'estado', 'conviteBandaHash', 'senha']) {
    assert.equal(texto.includes(privado), false, `não expõe ${privado}`);
  }
  assert.equal(r.dados.anuncio.id, banda.id);

  // Com conta, o mesmo endereço diz se a pessoa já faz parte.
  assert.equal((await rui.get(`/api/convite-banda/${token}`)).dados.jaIntegrante, true);
  assert.equal((await lia.get(`/api/convite-banda/${token}`)).dados.souAutor, true);
});

test('Link da banda sem conta: link inválido, Banda removida ou Líder suspenso dão 404', async () => {
  assert.equal((await visitante.get('/api/convite-banda/nao-existe')).status, 404);

  const removida = await bandaComLink(lia, { titulo: 'Banda removida' });
  assert.equal((await admin.post(`/api/admin/anuncios/${removida.banda.id}/remover`)).status, 200);
  assert.equal((await visitante.get(`/api/convite-banda/${removida.token}`)).status, 404);

  const leo = await novaConta(app, { nome: 'Leo' });
  const suspensa = await bandaComLink(leo, { titulo: 'Banda do suspenso' });
  assert.equal((await admin.post(`/api/admin/usuarios/${leo.id}/suspender`)).status, 200);
  const r = await visitante.get(`/api/convite-banda/${suspensa.token}`);
  assert.equal(r.status, 404);
  // A mesma resposta nos três casos: o link não revela se houve moderação.
  assert.equal(r.dados.erro, (await visitante.get(`/api/convite-banda/${removida.token}`)).dados.erro);
  assert.equal(r.dados.erro, (await visitante.get('/api/convite-banda/nao-existe')).dados.erro);
});


// ---- Prévia no WhatsApp: metatags og: no HTML do app ----

const atributos = (tag: string) => Object.fromEntries([...tag.matchAll(/([a-z:]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
function metas(html: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<meta [^>]*>/g)) {
    const a = atributos(tag);
    const chave = a.property || a.name;
    if (chave) {
      assert.equal(r[chave], undefined, `${chave} aparece uma vez só`);
      r[chave] = a.content;
    }
  }
  return r;
}

async function paginaDoApp(caminho: string) {
  const r = await visitante.get(caminho);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type')!, /^text\/html/);
  const html = r.dados as string;
  assert.match(html, /<div id="root"><\/div>/, 'é o index.html do app');
  return { html, m: metas(html), r };
}

const NOME_PERIGOSO = 'Os <Ruídos> & "o" Gama';
const NOME_ESCAPADO = 'Os &lt;Ruídos&gt; &amp; &quot;o&quot; Gama';

function conferirGenericas(m: Record<string, string>, html: string, url: string) {
  assert.equal(m['og:title'], 'Garage Rock');
  assert.match(m['og:description'], /banda/);
  assert.equal(m['og:image'], `${app.base}/previa-padrao.png`);
  assert.equal(m['og:url'], url);
  assert.equal(m['twitter:card'], 'summary_large_image');
  assert.match(html, /<title>Garage Rock<\/title>/);
}

test('prévia do Anúncio: o HTML do app traz og: com nome, estilos, Região e Vagas abertas, com o texto escapado', async () => {
  const banda = await publicar(lia, anuncioMusico({ titulo: NOME_PERIGOSO, regiao: 'Gama' }));
  const { html, m, r } = await paginaDoApp(`/anuncio/${banda.id}`);
  assert.equal(html.includes('<Ruídos>'), false);
  assert.equal(m['og:title'], NOME_ESCAPADO);
  assert.match(html, /<title>Garage Rock<\/title>/, 'o título da aba continua o do app');
  assert.equal(m['og:description'], 'Rock, Indie · Gama · Procura Voz e Bateria');
  assert.equal(m.description, m['og:description']);
  assert.match(m['og:image'], new RegExp(`^${app.base}/api/anuncios/${banda.id}/imagem\\.png\\?v=[\\w-]+$`));
  assert.equal(m['og:image:width'], '1200');
  assert.equal(m['og:image:height'], '630');
  assert.equal(m['og:url'], `${app.base}/anuncio/${banda.id}`);
  assert.equal(m['og:type'], 'website');
  assert.equal(m['twitter:card'], 'summary_large_image');
  assert.match(r.headers.get('content-security-policy')!, /script-src 'self'/);

  // O resto do app continua estático: outra rota recebe o index.html com a Prévia padrão do app (sem dados da Banda).
  const mural = await paginaDoApp('/mural');
  assert.equal(mural.m['og:title'], 'Garage Rock');
  assert.equal(mural.m['og:image'], 'https://garage-rock.vercel.app/previa-padrao.png');
});

test('prévia do Link da banda: og: com nome, estilos e Região, também para Banda fechada', async () => {
  const criada = await lia.post('/api/anuncios', anuncioMusico({ fechada: true, titulo: NOME_PERIGOSO, estilos: ['Choro'], regiao: 'Guará', vagas: [], formacao: [] }));
  assert.equal(criada.status, 200);
  const { token } = (await lia.post(`/api/anuncios/${criada.dados.id}/convite-banda`)).dados;
  const { html, m } = await paginaDoApp(`/entrar-banda/${token}`);
  assert.equal(html.includes('<Ruídos>'), false);
  assert.equal(m['og:title'], `Convite para entrar na banda ${NOME_ESCAPADO}`);
  assert.equal(m['og:description'], 'Choro · Guará');
  assert.match(m['og:image'], new RegExp(`^${app.base}/api/anuncios/${criada.dados.id}/imagem\\.png\\?v=[\\w-]+$`));
  assert.equal(m['og:url'], `${app.base}/entrar-banda/${token}`);
});

test('prévia: Banda removida, Líder suspenso, link inválido e Anúncio fora do Mural recebem as metatags genéricas', async () => {
  const removida = await bandaComLink(lia, { titulo: 'Removida pela moderação' });
  assert.equal((await admin.post(`/api/admin/anuncios/${removida.banda.id}/remover`)).status, 200);
  const nina = await novaConta(app, { nome: 'Nina' });
  const suspensa = await bandaComLink(nina, { titulo: 'Banda da suspensa' });
  assert.equal((await admin.post(`/api/admin/usuarios/${nina.id}/suspender`)).status, 200);
  const pausada = await bandaComLink(lia, { titulo: 'Pausada agora' });
  assert.equal((await lia.post(`/api/anuncios/${pausada.banda.id}/pausa`, { pausado: true })).status, 200);

  for (const caminho of [
    `/anuncio/${removida.banda.id}`, `/entrar-banda/${removida.token}`,
    `/anuncio/${suspensa.banda.id}`, `/entrar-banda/${suspensa.token}`,
    `/anuncio/${pausada.banda.id}`, '/anuncio/999999', '/anuncio/abc', '/entrar-banda/nao-existe'
  ]) {
    const { html, m } = await paginaDoApp(caminho);
    conferirGenericas(m, html, app.base + caminho);
    assert.doesNotMatch(html, /Removida pela moderação|Banda da suspensa|Pausada agora/, caminho);
  }
});

// ---- Imagem da prévia ----

function tamanhoDoPng(bytes: Uint8Array) {
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'assinatura PNG');
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  assert.equal(String.fromCharCode(...bytes.subarray(12, 16)), 'IHDR');
  return { largura: v.getUint32(16), altura: v.getUint32(20) };
}

async function baixar(url: string) {
  const r = await fetch(url.startsWith('http') ? url : app.base + url);
  return { r, bytes: new Uint8Array(await r.arrayBuffer()) };
}

test('imagem da prévia: PNG 1200×630 com cache público e longo, versionada pelo nome, estilos e Região', async () => {
  const { banda, token } = await bandaComLink(lia, { titulo: 'Capa do Gama' });
  const url = metas((await visitante.get(`/anuncio/${banda.id}`)).dados)['og:image'];
  const { r, bytes } = await baixar(url);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.deepEqual(tamanhoDoPng(bytes), { largura: 1200, altura: 630 });
  assert.match(r.headers.get('cache-control')!, /^public, max-age=31536000, s-maxage=31536000, immutable$/);
  const padrao = await baixar('/previa-padrao.png');
  assert.notDeepEqual(bytes, padrao.bytes, 'é a imagem da Banda, não a padrão');

  // O Link da banda aponta para a mesma imagem.
  assert.equal(metas((await visitante.get(`/entrar-banda/${token}`)).dados)['og:image'], url);

  // Mudar o nome muda a versão; mudar a descrição, não.
  const editar = (extra: Record<string, unknown>) => lia.put(`/api/anuncios/${banda.id}`, { ...anuncioMusico({ titulo: 'Capa do Gama', regiao: 'Gama' }), ...extra });
  assert.equal((await editar({ descricao: 'Outra descrição para o som da banda.' })).status, 200);
  assert.equal(metas((await visitante.get(`/anuncio/${banda.id}`)).dados)['og:image'], url);
  assert.equal((await editar({ titulo: 'Capa do Gama Nova' })).status, 200);
  const nova = metas((await visitante.get(`/anuncio/${banda.id}`)).dados)['og:image'];
  assert.notEqual(nova, url);
  assert.equal((await editar({ titulo: 'Capa do Gama', regiao: 'Guará' })).status, 200);
  assert.notEqual(metas((await visitante.get(`/anuncio/${banda.id}`)).dados)['og:image'], url);
});

test('imagem da prévia de Banda no Mural com a versão errada ou sem versão redireciona para a versão certa, sem gerar o PNG', async () => {
  const { banda } = await bandaComLink(lia, { titulo: 'Capa Redirecionada' });
  const certa = metas((await visitante.get(`/anuncio/${banda.id}`)).dados)['og:image'];
  const caminhoCerto = new URL(certa).pathname + new URL(certa).search;
  for (const url of [`/api/anuncios/${banda.id}/imagem.png?v=chute`, `/api/anuncios/${banda.id}/imagem.png`]) {
    const r = await fetch(app.base + url, { redirect: 'manual' });
    assert.equal(r.status, 302, url);
    assert.equal(r.headers.get('location'), caminhoCerto, url);
    assert.doesNotMatch(r.headers.get('content-type') ?? '', /image/);
    assert.equal((await r.arrayBuffer()).byteLength, 0, 'sem imagem no corpo');
    assert.doesNotMatch(r.headers.get('cache-control')!, /immutable/);
  }
  // Seguindo o redirecionamento, chega a imagem da Banda com o cache longo.
  const { r, bytes } = await baixar(`/api/anuncios/${banda.id}/imagem.png?v=chute`);
  assert.equal(r.status, 200);
  assert.deepEqual(tamanhoDoPng(bytes), { largura: 1200, altura: 630 });
  assert.match(r.headers.get('cache-control')!, /immutable/);
});

test('imagem da prévia: Banda removida, fora do Mural sem a versão certa ou inexistente recebe a imagem padrão', async () => {
  const padrao = (await baixar('/previa-padrao.png')).bytes;
  assert.deepEqual(tamanhoDoPng(padrao), { largura: 1200, altura: 630 });

  const fechada = await lia.post('/api/anuncios', anuncioMusico({ fechada: true, titulo: 'Fechada e discreta', estilos: ['Jazz'], regiao: 'Gama', vagas: [], formacao: [] }));
  const { token } = (await lia.post(`/api/anuncios/${fechada.dados.id}/convite-banda`)).dados;
  const certa = metas((await visitante.get(`/entrar-banda/${token}`)).dados)['og:image'];
  assert.notDeepEqual((await baixar(certa)).bytes, padrao, 'quem tem o link vê a capa da Banda fechada');
  // Sem a versão, uma Banda fechada não se revela pela imagem.
  for (const url of [`/api/anuncios/${fechada.dados.id}/imagem.png`, `/api/anuncios/${fechada.dados.id}/imagem.png?v=chute`]) {
    const { r, bytes } = await baixar(url);
    assert.equal(r.status, 200);
    assert.deepEqual(bytes, padrao, url);
    assert.doesNotMatch(r.headers.get('cache-control')!, /immutable/);
  }

  const removida = await bandaComLink(lia, { titulo: 'Removida com capa' });
  const daRemovida = metas((await visitante.get(`/anuncio/${removida.banda.id}`)).dados)['og:image'];
  assert.equal((await admin.post(`/api/admin/anuncios/${removida.banda.id}/remover`)).status, 200);
  assert.deepEqual((await baixar(daRemovida)).bytes, padrao);
  assert.deepEqual((await baixar('/api/anuncios/999999/imagem.png?v=x')).bytes, padrao);
  assert.equal((await baixar('/api/anuncios/abc/imagem.png')).r.status, 400);
});
