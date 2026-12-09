// Regras de ensaio: hora de Brasília nos avisos (servidor em UTC, como na Vercel), quem é integrante e datas aceitas.
process.env.TZ = 'UTC';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioMusico, DIA, type AppTeste, type ClienteTeste } from './apoio.js';

let a: AppTeste;
before(async () => { a = await iniciar(); });
after(async () => { await a.fechar(); });

async function bandaComIntegrante(lider: ClienteTeste, integrante: ClienteTeste, titulo: string) {
  const criar = await lider.post('/api/anuncios', anuncioMusico({ titulo, fechada: true, vagas: [] }));
  assert.equal(criar.status, 200);
  const { token } = (await lider.post(`/api/anuncios/${criar.dados.id}/convite-banda`)).dados;
  assert.equal((await integrante.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Guitarra' })).status, 200);
  return criar.dados.id as number;
}

const marcar = (c: ClienteTeste, anuncioId: number, dataInicio: number, titulo = 'Ensaio semanal') =>
  c.post('/api/ensaios', { anuncioId, titulo, dataInicio, duracaoMin: 120 });

test('aviso e push de ensaio usam a hora de Brasília com o servidor em UTC', async () => {
  const lider = await novaConta(a, { nome: 'Lia' });
  const bia = await novaConta(a, { nome: 'Bia', instrumentos: ['Guitarra'] });
  const banda = await bandaComIntegrante(lider, bia, 'Fuso Horário');
  await bia.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/bia', keys: { p256dh: 'p', auth: 'a' } });
  a.enviados.length = 0;

  // 22:00 UTC de 05/12 = 19:00 em Brasília; 01:30 UTC de 06/12 = 22:30 de 05/12 em Brasília
  assert.equal((await marcar(lider, banda, Date.UTC(2026, 11, 5, 22, 0))).status, 201);
  const ensaio2 = await marcar(lider, banda, Date.UTC(2026, 11, 6, 1, 30), 'Ensaio tarde');
  assert.equal(ensaio2.status, 201);
  await a.aguardarPush();

  const resumos = (await bia.get('/api/avisos')).dados.filter((x: any) => x.tipo === 'ensaio').map((x: any) => x.resumo);
  assert.ok(resumos.some((r: string) => r.includes('05/12 às 19:00')), resumos.join(' | '));
  assert.ok(resumos.some((r: string) => r.includes('05/12 às 22:30')), resumos.join(' | '));
  assert.ok(a.enviados.some(e => e.corpo.includes('05/12 às 19:00')), JSON.stringify(a.enviados));

  a.enviados.length = 0;
  assert.equal((await lider.del(`/api/ensaios/${ensaio2.dados.id}`)).status, 200);
  await a.aguardarPush();
  assert.ok(a.enviados.some(e => e.corpo.includes('05/12 às 22:30')), JSON.stringify(a.enviados));
});

test('quem só aceitou o convite de formação não gerencia ensaios até o líder confirmar', async () => {
  const lider = await novaConta(a, { nome: 'Lia' });
  const caio = await novaConta(a, { nome: 'Caio', instrumentos: ['Baixo'] });
  const trio = await publicar(lider, anuncioMusico({ titulo: 'Trio Pendente' }));
  const baixo = trio.integrantes.find((i: any) => i.instrumento === 'Baixo');
  const { token } = (await lider.post(`/api/anuncios/${trio.id}/integrantes/${baixo.id}/convite`)).dados;
  assert.equal((await caio.post(`/api/convites/${token}/aceitar`, { aparecer: true })).status, 200);

  // Aceito, mas ainda não confirmado pelo líder
  assert.equal((await marcar(caio, trio.id, a.relogio.t + DIA)).status, 403);
  const ensaio = await marcar(lider, trio.id, a.relogio.t + 2 * DIA);
  assert.equal(ensaio.status, 201);
  assert.equal((await caio.get('/api/ensaios')).dados.some((e: any) => e.id === ensaio.dados.id), false);
  assert.equal((await caio.post(`/api/ensaios/${ensaio.dados.id}/notas`, { momento: 'pauta', texto: 'Oi' })).status, 403);
  assert.equal((await caio.get('/api/meus-anuncios')).dados.some((b: any) => b.id === trio.id), false);

  // Depois da confirmação, vira integrante e entra no ensaio já marcado
  assert.equal((await lider.post(`/api/anuncios/${trio.id}/integrantes/${baixo.id}/confirmar`)).status, 200);
  const visto = (await caio.get('/api/ensaios')).dados.find((e: any) => e.id === ensaio.dados.id);
  assert.ok(visto);
  assert.equal(visto.podeGerir, true);
  assert.equal(visto.meuStatus, 'pendente');
  assert.equal((await caio.get('/api/meus-anuncios')).dados.some((b: any) => b.id === trio.id), true);
});

test('quem entra depois do ensaio marcado aparece como pendente e pode responder', async () => {
  const lider = await novaConta(a, { nome: 'Lia' });
  const bia = await novaConta(a, { nome: 'Bia', instrumentos: ['Guitarra'] });
  const novo = await novaConta(a, { nome: 'Novo', instrumentos: ['Bateria'] });
  const banda = await bandaComIntegrante(lider, bia, 'Entrada Tardia');
  const ensaio = await marcar(lider, banda, a.relogio.t + 2 * DIA);
  assert.equal(ensaio.status, 201);

  const { token } = (await lider.post(`/api/anuncios/${banda}/convite-banda`)).dados;
  assert.equal((await novo.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Bateria' })).status, 200);

  const visto = (await novo.get('/api/ensaios')).dados.find((e: any) => e.id === ensaio.dados.id);
  assert.ok(visto);
  assert.equal(visto.meuStatus, 'pendente');
  const naLista = (await lider.get('/api/ensaios')).dados.find((e: any) => e.id === ensaio.dados.id)
    .participantes.find((p: any) => p.usuarioId === novo.id);
  assert.equal(naLista?.status, 'pendente');
  assert.deepEqual(naLista?.instrumentos, ['Bateria']);

  assert.equal((await novo.post(`/api/ensaios/${ensaio.dados.id}/presenca`, { status: 'confirmado' })).status, 200);
  const depois = (await novo.get('/api/ensaios')).dados.find((e: any) => e.id === ensaio.dados.id);
  assert.equal(depois.meuStatus, 'confirmado');
});

test('ex-integrante deixa de ver, responder e aparecer nos ensaios da banda', async () => {
  const lider = await novaConta(a, { nome: 'Lia' });
  const bia = await novaConta(a, { nome: 'Bia', instrumentos: ['Guitarra'] });
  const banda = await bandaComIntegrante(lider, bia, 'Saída');
  const ensaio = await marcar(lider, banda, a.relogio.t + 2 * DIA);
  assert.equal(ensaio.status, 201);
  assert.equal((await bia.get('/api/ensaios')).dados.some((e: any) => e.id === ensaio.dados.id), true);

  const vinculo = (await bia.get('/api/vinculos')).dados.find((v: any) => v.anuncioId === banda);
  assert.equal((await bia.del('/api/vinculos/' + vinculo.id)).status, 200);

  assert.equal((await bia.get('/api/ensaios')).dados.some((e: any) => e.id === ensaio.dados.id), false);
  assert.equal((await bia.post(`/api/ensaios/${ensaio.dados.id}/presenca`, { status: 'confirmado' })).status, 403);
  const participantes = (await lider.get('/api/ensaios')).dados.find((e: any) => e.id === ensaio.dados.id).participantes;
  assert.equal(participantes.some((p: any) => p.usuarioId === bia.id), false);
  assert.equal((await lider.get('/api/avisos/contagem')).status, 200);
  assert.equal((await bia.get('/api/avisos/contagem')).dados.ensaiosPendentes, 0);
});

test('data do ensaio precisa estar entre ontem e daqui a dois anos', async () => {
  const lider = await novaConta(a, { nome: 'Lia' });
  const bia = await novaConta(a, { nome: 'Bia', instrumentos: ['Guitarra'] });
  const banda = await bandaComIntegrante(lider, bia, 'Calendário');
  assert.equal((await marcar(lider, banda, 1)).status, 400);
  assert.equal((await marcar(lider, banda, a.relogio.t - 2 * DIA)).status, 400);
  assert.equal((await marcar(lider, banda, a.relogio.t + 3 * 365 * DIA)).status, 400);
  const ok = await marcar(lider, banda, a.relogio.t + DIA);
  assert.equal(ok.status, 201);
  assert.equal((await lider.patch(`/api/ensaios/${ok.dados.id}`, { dataInicio: 1 })).status, 400);
  assert.equal((await lider.patch(`/api/ensaios/${ok.dados.id}`, { dataInicio: a.relogio.t + 5 * DIA })).status, 200);
});
