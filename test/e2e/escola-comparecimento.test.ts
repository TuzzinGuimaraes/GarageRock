// Jornada E2E do controle de comparecimento / no-show nas salas (/escola).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { eq } from 'drizzle-orm';
import { ensaios, usuarios } from '../../server/db/schema.js';
import { abrirPglite, type Banco } from '../../server/db/index.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';
import { expedientePadraoSemana } from '../../shared/escola-agenda.js';
import { FUSO_BRASILIA, instanteDe, partesDoInstante } from '../../shared/tempo.js';

const MIN = 60_000;
const DIA = 86_400_000;

let servidor: ReturnType<typeof criarApp>['servidor'];
let db: Banco;
let base: string;
let navegador: Browser;
const errosConsole: string[] = [];

async function abrirContexto(): Promise<Page> {
  const ctx = await navegador.newContext({ viewport: { width: 1366, height: 800 }, locale: 'pt-BR' });
  ctx.setDefaultTimeout(12_000);
  const page = await ctx.newPage();
  page.on('pageerror', e => errosConsole.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errosConsole.push(m.text());
  });
  return page;
}

async function cadastrarViaApi(email: string, nome: string) {
  const r = await fetch(base + '/api/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email, email2: email, senha: 'senha-segura', senha2: 'senha-segura',
      nome, instrumentos: ['Guitarra'], maiorIdade: true
    })
  });
  assert.equal(r.status, 200);
  return (await r.json()).usuario.id as number;
}

async function entrarPelaTela(page: Page, email: string, senha: string) {
  await page.goto(base + '/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(u => !u.pathname.endsWith('/entrar'));
}

function proximaDataUtil(diasAFrente: number, hora: string): number {
  let ms = Date.now() + diasAFrente * DIA;
  while (partesDoInstante(ms, { fuso: FUSO_BRASILIA }).diaSemana === 0) ms += DIA;
  const p = partesDoInstante(ms, { fuso: FUSO_BRASILIA });
  const iso = `${p.ano}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
  return instanteDe(iso, hora, { fuso: FUSO_BRASILIA });
}

before(async () => {
  db = await abrirPglite();
  const push = criarPush({
    db, agora: Date.now, chaves: { publicKey: 'BAAA', privateKey: 'x' },
    assunto: 'mailto:t@t', enviar: async () => {}
  });
  const config = lerConfig();
  ({ servidor } = criarApp({ db, config, push, logar: () => {} }));
  await new Promise<void>(r => servidor.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
});

after(async () => {
  await navegador?.close();
  await new Promise<void>(r => servidor?.close(() => r()));
  await db?.fechar();
  assert.deepEqual(errosConsole, [], 'sem erros inesperados de console/página');
});

test('secretaria registra comparecimento e falta, vê taxa real, horas efetivas e histórico 90d', async () => {
  const adminId = await cadastrarViaApi('adm.comp.e2e@gr.com', 'Admin GR');
  await db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, adminId));
  await cadastrarViaApi('marina.comp.e2e@escola.com', 'Marina Secretaria');
  await cadastrarViaApi('lia.comp.e2e@ex.com', 'Lia Aluna');

  // Admin cria escola
  const adminPage = await abrirContexto();
  await entrarPelaTela(adminPage, 'adm.comp.e2e@gr.com', 'senha-segura');
  const escId = await adminPage.evaluate(async () => {
    const r = await fetch('/api/admin/escolas', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Escola Ritmo Real', regiao: 'Plano Piloto', gestorEmail: 'marina.comp.e2e@escola.com' })
    });
    return (await r.json()).id as number;
  });
  await adminPage.context().close();

  // Gestora vincula aluna e cria Sala 1
  const gestPage = await abrirContexto();
  await entrarPelaTela(gestPage, 'marina.comp.e2e@escola.com', 'senha-segura');
  const salaId = await gestPage.evaluate(async ({ escId: id, exp }) => {
    await fetch(`/api/escola/${id}/alunos/vincular`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'lia.comp.e2e@ex.com' })
    });
    const r = await fetch(`/api/escola/${id}/salas`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Sala 1 · Rock', capacidade: 5, equipamentos: 'Bateria', expediente: exp })
    });
    return (await r.json()).id as number;
  }, { escId, exp: expedientePadraoSemana() });

  // Aluna cria banda e pede 3 reservas (2 serão aprovadas e movidas para hoje já encerradas; 1 fica pendente futura)
  const alunaPage = await abrirContexto();
  await entrarPelaTela(alunaPage, 'lia.comp.e2e@ex.com', 'senha-segura');
  const { e1, e2 } = await alunaPage.evaluate(async ({ salaId: sid, d1, d2, d3 }) => {
    const rb = await fetch('/api/anuncios', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Power Trio Escola', regiao: 'Plano Piloto', estilos: ['Rock'],
        descricao: 'Ensaios presenciais na escola de música.', objetivo: 'Tocar ao vivo', frequencia: 'Semanal',
        horarios: 'Sábados à tarde', vagas: ['Bateria'], formacao: []
      })
    });
    if (!rb.ok) throw new Error('criar banda falhou: ' + await rb.text());
    const b = await rb.json();
    const ids: number[] = [];
    for (const [titulo, dataInicio] of [
      ['Ensaio Aprovado 1', d1],
      ['Ensaio Aprovado 2', d2],
      ['Pedido Futuro', d3]
    ] as const) {
      const r = await fetch('/api/ensaios', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ anuncioId: b.id, titulo, dataInicio, duracaoMin: 120, salaId: sid })
      });
      if (!r.ok) throw new Error(`criar ${titulo} falhou: ` + await r.text());
      ids.push((await r.json()).id as number);
    }
    return { e1: ids[0], e2: ids[1] };
  }, {
    salaId,
    d1: proximaDataUtil(1, '14:00'),
    d2: proximaDataUtil(2, '14:00'),
    d3: proximaDataUtil(4, '14:00')
  });
  await alunaPage.context().close();

  // Gestora aprova e1 e e2
  await gestPage.evaluate(async ({ escId: id, ids }) => {
    for (const eid of ids) {
      const r = await fetch(`/api/escola/${id}/reservas/${eid}/aprovar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}'
      });
      if (!r.ok) throw new Error(`aprovar ${eid} falhou: ` + await r.text());
    }
  }, { escId, ids: [e1, e2] });

  // Move e1 e e2 para horários já encerrados no mesmo mês (evita atravessar mês mesmo logo após meia-noite)
  const agora = Date.now();
  const pAgora = partesDoInstante(agora, { fuso: FUSO_BRASILIA });
  const encerrado1 = pAgora.dia === 1 && pAgora.hora < 5
    ? agora - 35 * MIN
    : agora - 4 * 60 * MIN;
  const encerrado2 = pAgora.dia === 1 && pAgora.hora < 5
    ? agora - 32 * MIN
    : agora - 2 * 60 * MIN - 5 * MIN;
  const dur = pAgora.dia === 1 && pAgora.hora < 5 ? 30 : 120;
  await db.orm.update(ensaios).set({ dataInicio: encerrado1, duracaoMin: dur }).where(eq(ensaios.id, e1));
  await db.orm.update(ensaios).set({ dataInicio: encerrado2, duracaoMin: dur }).where(eq(ensaios.id, e2));

  // 1. Visão geral mostra banner de 2 reservas encerradas aguardando registro
  await gestPage.goto(base + '/escola');
  await gestPage.getByText(/2 reservas encerradas aguardam registro de comparecimento/).waitFor();

  // 2. Clica em "Registrar agora" -> abre Reservas > Aprovadas com filtro "Somente sem registro (2)"
  await gestPage.getByRole('button', { name: 'Registrar agora' }).click();
  await gestPage.waitForURL(u => u.searchParams.get('secao') === 'reservas' && u.searchParams.get('comparecimento') === 'sem-registro');
  await gestPage.getByRole('button', { name: 'Somente sem registro (2)' }).waitFor();

  // Marca Ensaio Aprovado 1 como Compareceu
  const card1 = gestPage.locator('article').filter({ hasText: 'Ensaio Aprovado 1' });
  await card1.getByRole('button', { name: 'Compareceu', exact: true }).click();
  await gestPage.getByRole('button', { name: 'Somente sem registro (1)' }).waitFor();

  // Marca Ensaio Aprovado 2 como Não compareceu
  const card2 = gestPage.locator('article').filter({ hasText: 'Ensaio Aprovado 2' });
  await card2.getByRole('button', { name: 'Não compareceu', exact: true }).click();
  await gestPage.getByRole('button', { name: 'Somente sem registro (0)' }).waitFor();

  // Desliga filtro "Somente sem registro", abre observação no Ensaio Aprovado 2 e salva
  await gestPage.getByRole('button', { name: 'Somente sem registro (0)' }).click();
  const card2Depois = gestPage.locator('article').filter({ hasText: 'Ensaio Aprovado 2' });
  await card2Depois.getByRole('button', { name: 'Observação' }).click();
  await card2Depois.getByLabel('Observação do comparecimento').fill('Avisaram 5 min antes');
  await card2Depois.getByRole('button', { name: 'Salvar obs.' }).click();
  await card2Depois.getByText('Avisaram 5 min antes').waitFor();

  // 3. Na aba Aguardando, o pedido futuro da banda já mostra alerta de 1 falta nos últimos 90 dias
  await gestPage.getByRole('tab', { name: /Aguardando/ }).click();
  await gestPage.getByText(/esta banda teve 1 falta nos últimos 90 dias/).waitFor();

  // 4. Na seção Bandas, aparece o badge "1 falta (90d)"
  await gestPage.getByRole('button', { name: /^Bandas/ }).click();
  await gestPage.getByText('1 falta (90d)').waitFor();

  // 5. Na Visão geral: taxa 50% comparecimento, horas efetivas < reservadas, coluna Comparecimento preenchida
  await gestPage.getByRole('button', { name: /^Visão geral/ }).click();
  await gestPage.getByText('50% comparecimento').waitFor();
  await gestPage.getByText(/1 compareceram · 1 falta\(s\) · 0 sem registro/).waitFor();
  await gestPage.getByText(/efetivas \//).first().waitFor();
  await gestPage.getByRole('columnheader', { name: 'Comparecimento' }).waitFor();
  await gestPage.getByText('Avisaram 5 min antes').waitFor();

  await gestPage.context().close();
});
