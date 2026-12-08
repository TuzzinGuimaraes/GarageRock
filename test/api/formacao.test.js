import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar } from './apoio.js';

let app, lia, caio, ana, trio, baixo;

before(async () => {
  app = await iniciar();
  lia = await novaConta(app, { nome: 'Lia' });
  caio = await novaConta(app, { nome: 'Caio', instrumentos: ['Baixo'] });
  ana = await novaConta(app, { nome: 'Ana' });
  trio = await publicar(lia);
  baixo = trio.integrantes.find(i => i.instrumento === 'Baixo');
});
after(() => app.fechar());

test('formação sem conta aparece para visitantes', async () => {
  const d = (await app.cliente().get('/api/anuncios/' + trio.id)).dados;
  assert.deepEqual(d.integrantes.map(i => `${i.instrumento}:${i.nome}`), ['Guitarra:Lia', 'Baixo:Caio']);
  assert.equal(d.integrantes[0].estado, undefined);
});

test('convite por link: aceite gera aviso ao autor + confirmação; depois o integrante retira', async () => {
  assert.equal((await ana.post(`/api/anuncios/${trio.id}/integrantes/${baixo.id}/convite`)).status, 403);
  const { token } = (await lia.post(`/api/anuncios/${trio.id}/integrantes/${baixo.id}/convite`)).dados;
  assert.equal((await caio.get('/api/convites/token-falso')).status, 404);
  assert.equal((await caio.get('/api/convites/' + token)).dados.instrumento, 'Baixo');
  assert.equal((await lia.post(`/api/convites/${token}/aceitar`, { aparecer: true })).status, 400, 'autor não aceita o próprio');
  assert.equal((await lia.post(`/api/anuncios/${trio.id}/integrantes/${baixo.id}/confirmar`)).status, 400, 'ainda sem aceite');
  assert.equal((await caio.post(`/api/convites/${token}/aceitar`, { aparecer: true })).status, 200);
  const avisosLia = (await lia.get('/api/avisos')).dados;
  assert.equal(avisosLia[0].tipo, 'convite');
  assert.equal(avisosLia[0].anuncioId, trio.id);
  assert.equal((await ana.post(`/api/convites/${token}/aceitar`, { aparecer: true })).status, 404, 'convite de uso único');
  let d = (await ana.get('/api/anuncios/' + trio.id)).dados;
  assert.equal(d.integrantes[1].perfilId, undefined, 'sem confirmação do autor ainda não é vínculo');
  assert.equal((await lia.get('/api/anuncios/' + trio.id)).dados.integrantes[1].estado, 'aceito');
  assert.equal((await lia.post(`/api/anuncios/${trio.id}/integrantes/${baixo.id}/confirmar`)).status, 200);
  d = (await ana.get('/api/anuncios/' + trio.id)).dados;
  assert.equal(d.integrantes[1].perfilId, caio.id);
  assert.equal((await app.cliente().get('/api/anuncios/' + trio.id)).dados.integrantes[1].perfilId, undefined, 'visitante não vê perfis');
  assert.equal((await ana.get('/api/perfis/' + caio.id)).status, 200, 'integrante que aceitou aparecer tem perfil visível');
  await caio.patch('/api/vinculos/' + baixo.id, { aparecer: false });
  assert.equal((await ana.get('/api/anuncios/' + trio.id)).dados.integrantes[1].perfilId, undefined);
  assert.equal((await ana.del('/api/vinculos/' + baixo.id)).status, 403);
  assert.equal((await caio.del('/api/vinculos/' + baixo.id)).status, 200);
  assert.equal((await lia.get('/api/anuncios/' + trio.id)).dados.integrantes[1].estado, 'sem-conta');
});

test('convite de anúncio removido pela moderação não pode ser aceito', async () => {
  const admin = await novaConta(app, { nome: 'Admin' });
  await app.db.executar("UPDATE usuarios SET papel = 'admin' WHERE id = ?", admin.id);
  const outro = await publicar(lia);
  const integ = outro.integrantes[0];
  const { token } = (await lia.post(`/api/anuncios/${outro.id}/integrantes/${integ.id}/convite`)).dados;
  await admin.post(`/api/admin/anuncios/${outro.id}/remover`);
  assert.equal((await ana.post(`/api/convites/${token}/aceitar`, { aparecer: true })).status, 404);
});
