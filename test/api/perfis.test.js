import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioMusico } from './apoio.js';

let app, lia, rui, ana, trio;
// Menor JPEG válido o bastante para a checagem de assinatura.
const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');

before(async () => {
  app = await iniciar();
  lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
  rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz', 'Bateria'] });
  ana = await novaConta(app, { nome: 'Ana' });
  trio = await publicar(lia, anuncioMusico());
});
after(() => app.fechar());

test('editar o próprio perfil e atualizar versão da foto para cache-busting', async () => {
  const r = await rui.put('/api/perfil', { nome: 'Rui', instrumentos: ['Voz', 'Bateria'], descricao: 'Gosto de rock.',
    experiencia: 'Bateria há 6 anos.', referencias: [{ tipo: 'gravacao', url: 'https://exemplo.com/ao-vivo', titulo: 'Ao vivo' }] });
  assert.equal(r.status, 200);
  assert.equal(r.dados.experiencia, 'Bateria há 6 anos.');
  assert.equal(r.dados.cidade, undefined);
  assert.equal(r.dados.fotoVersao, 0);
  assert.equal((await rui.put('/api/perfil', { nome: 'Rui', instrumentos: [] })).status, 400);
  assert.equal((await rui.put('/api/perfil/foto', { foto: 'data:image/png;base64,AAAA' })).status, 400, 'assinatura não confere');
  assert.equal((await rui.put('/api/perfil/foto', { foto: jpeg })).status, 200);
  const depois = (await rui.get('/api/perfil')).dados;
  assert.ok(depois.fotoVersao > 0);
});

test('visitante não vê perfis; qualquer conta vê o perfil de quem publicou', async () => {
  assert.equal((await app.cliente().get('/api/perfis/' + lia.id)).status, 401);
  assert.equal((await ana.get('/api/perfis/' + lia.id)).status, 200);
});

test('o perfil do candidato só aparece para o autor do anúncio que recebeu a candidatura', async () => {
  assert.equal((await lia.get('/api/perfis/' + rui.id)).status, 404, 'antes da candidatura, sem diretório público');
  assert.equal((await lia.get(`/api/perfis/${rui.id}/foto`)).status, 404);
  await rui.post(`/api/anuncios/${trio.id}/interesse`, { vagas: [trio.vagasAbertas[0].id] });
  const p = await lia.get('/api/perfis/' + rui.id);
  assert.equal(p.status, 200);
  assert.equal(p.dados.experiencia, 'Bateria há 6 anos.');
  assert.equal(p.dados.email, undefined, 'e-mail nunca é exposto');
  const fotoSemV = await lia.get(`/api/perfis/${rui.id}/foto`);
  assert.equal(fotoSemV.status, 200);
  assert.equal(fotoSemV.headers.get('content-type'), 'image/jpeg');
  assert.match(fotoSemV.headers.get('cache-control'), /no-cache/);
  const fotoComV = await lia.get(`/api/perfis/${rui.id}/foto?v=${p.dados.fotoVersao}`);
  assert.match(fotoComV.headers.get('cache-control'), /max-age=86400/);
  assert.equal((await ana.get('/api/perfis/' + rui.id)).status, 404, 'terceiros continuam sem ver');
});
