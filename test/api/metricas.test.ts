// Números da semana: semanas de segunda a domingo na hora de Brasília, com o servidor em UTC.
process.env.TZ = 'UTC';
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar, novaConta, publicar, anuncioMusico, DIA, type AppTeste, type ClienteTeste } from './apoio.js';
import { imprimirNumeros, inicioDaSemana, numerosDaSemana } from '../../server/dominio/metricas.js';

let a: AppTeste | undefined;
afterEach(async () => { await a?.fechar(); a = undefined; });

async function bandaComIntegrante(lider: ClienteTeste, integrante: ClienteTeste) {
  const criar = await lider.post('/api/anuncios', anuncioMusico({ titulo: 'Banda Fechada', fechada: true, vagas: [] }));
  assert.equal(criar.status, 200);
  const { token } = (await lider.post(`/api/anuncios/${criar.dados.id}/convite-banda`)).dados;
  assert.equal((await integrante.post(`/api/convite-banda/${token}/entrar`, { instrumento: 'Guitarra' })).status, 200);
  return criar.dados.id as number;
}
const marcar = (c: ClienteTeste, anuncioId: number, dataInicio: number) =>
  c.post('/api/ensaios', { anuncioId, titulo: 'Ensaio', dataInicio, duracaoMin: 120 });

test('inicioDaSemana: segunda 00:00 de Brasília, domingo à noite ainda é a semana anterior', () => {
  const segunda = Date.UTC(2026, 11, 7, 3, 0); // 07/12 00:00 em Brasília
  assert.equal(inicioDaSemana(segunda), segunda);
  assert.equal(inicioDaSemana(segunda - 1), segunda - 7 * DIA); // domingo 23:59:59.999
  assert.equal(inicioDaSemana(Date.UTC(2026, 11, 9, 12)), segunda); // quarta
});

test('cada número da semana bate com valores escritos à mão', async () => {
  a = await iniciar(); // relógio: terça 01/12/2026 12:00 UTC; semana de segunda 30/11
  const lider = await novaConta(a, { nome: 'Lia' });
  const bia = await novaConta(a, { nome: 'Bia', instrumentos: ['Guitarra'] });
  const rui = await novaConta(a, { nome: 'Rui', instrumentos: ['Voz'] });
  const banda = await bandaComIntegrante(lider, bia); // Líder + 1 vinculado: banda com dois Integrantes
  const solo = await publicar(rui); // só o Líder com vínculo: nunca é Banda ativa
  const vaga = solo.vagasAbertas[0].id;

  // semana 30/11: Ensaio da banda em 03/12 (realizado), Ensaio do solo e mensagem só de um lado
  const ensaioAntigo = await marcar(lider, banda, Date.UTC(2026, 11, 3, 22));
  assert.equal(ensaioAntigo.status, 201);
  assert.equal((await marcar(rui, solo.id, Date.UTC(2026, 11, 3, 22))).status, 201);
  const { contatoId } = (await lider.post(`/api/anuncios/${solo.id}/interesse`, { vagas: [vaga] })).dados;
  assert.equal((await lider.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Oi!' })).status, 200);

  // semana 07/12: anotação no Ensaio da semana anterior, resposta do outro lado, um cadastro e um Ensaio cancelado
  a.avancar(7);
  assert.equal((await lider.post(`/api/ensaios/${ensaioAntigo.dados.id}/notas`, { momento: 'pos_ensaio', texto: 'Ficou bom' })).status, 201);
  assert.equal((await rui.post(`/api/conversas/${contatoId}/mensagens`, { texto: 'Olá!' })).status, 200);
  await novaConta(a, { nome: 'Caio' });
  const cancelado = await marcar(lider, banda, Date.UTC(2026, 11, 9, 22));
  assert.equal((await lider.del(`/api/ensaios/${cancelado.dados.id}`)).status, 200);

  // semana 14/12 (atual): Ensaio marcado para sexta, ainda não realizado
  a.avancar(7);
  assert.equal((await marcar(lider, banda, Date.UTC(2026, 11, 18, 22))).status, 201);

  const linhas = await numerosDaSemana(a.db, a.relogio.t, 3);
  const resumo = linhas.map(l => ({ segunda: l.segunda, parcial: l.parcial, ativas: l.bandasAtivas, cadastros: l.cadastros, criadas: l.bandasCriadas, conversa: l.anunciosComConversaDosDoisLados, realizados: l.ensaiosRealizados }));
  assert.deepEqual(resumo, [
    { segunda: '2026-12-14', parcial: true, ativas: 1, cadastros: 0, criadas: 0, conversa: 0, realizados: 0 },
    { segunda: '2026-12-07', parcial: false, ativas: 1, cadastros: 1, criadas: 0, conversa: 1, realizados: 0 },
    { segunda: '2026-11-30', parcial: false, ativas: 1, cadastros: 3, criadas: 2, conversa: 0, realizados: 2 }
  ]);
});

test('virada de domingo para segunda em Brasília, com o servidor em UTC', async () => {
  a = await iniciar();
  a.relogio.t = Date.UTC(2026, 11, 7, 2, 30); // domingo 06/12 23:30 em Brasília (já segunda em UTC)
  await novaConta(a, { nome: 'Domingo' });
  a.relogio.t = Date.UTC(2026, 11, 7, 3, 30); // segunda 07/12 00:30 em Brasília
  await novaConta(a, { nome: 'Segunda' });
  const linhas = await numerosDaSemana(a.db, a.relogio.t, 2);
  assert.deepEqual(linhas.map(l => [l.segunda, l.cadastros]), [['2026-12-07', 1], ['2026-11-30', 1]]);
});

test('o comando imprime cabeçalho e uma linha por semana, da mais recente para a mais antiga', async () => {
  a = await iniciar();
  await novaConta(a);
  const texto = imprimirNumeros(await numerosDaSemana(a.db, a.relogio.t, 2)).split('\n');
  assert.equal(texto.length, 3);
  for (const t of ['Semana (segunda)', 'Bandas ativas', 'Cadastros', 'Bandas criadas', 'Anúncios com Conversa dos dois lados', 'Ensaios realizados']) {
    assert.ok(texto[0].includes(t), t);
  }
  assert.match(texto[1], /^2026-11-30 \(parcial\)\s+0\s+1\s+0\s+0\s+0$/);
  assert.match(texto[2], /^2026-11-23\s+0\s+0\s+0\s+0\s+0$/);
});
