// Jornada E2E de Transferência de liderança da Banda (app + /escola).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { abrirPglite, type Banco } from '../../server/db/index.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';

let servidor: ReturnType<typeof criarApp>['servidor'];
let db: Banco;
let base: string;
let navegador: Browser;
const errosConsole: string[] = [];

async function abrirContexto(desktop: boolean): Promise<Page> {
  const ctx = await navegador.newContext(
    desktop
      ? { viewport: { width: 1366, height: 800 }, locale: 'pt-BR' }
      : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' }
  );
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
  const dados = await r.json();
  return dados.usuario.id as number;
}

async function entrarPelaTela(page: Page, email: string, senha: string) {
  await page.goto(base + '/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(u => !u.pathname.endsWith('/entrar'));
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

test('Líder transfere liderança no app (vira Integrante, novo Líder recebe Aviso e gere banda) e secretaria troca líder em /escola', async () => {
  const adminId = await cadastrarViaApi('adm.tl@gr.com', 'Admin GR');
  await db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, adminId));
  await cadastrarViaApi('lia.tl@gr.com', 'Lia Líder');
  await cadastrarViaApi('rui.tl@gr.com', 'Rui Baixo');
  await cadastrarViaApi('marina.tl@escola.com', 'Marina Secretaria');

  // 1. Lia cria banda e gera link de convite; Rui entra pelo link
  const liaPage = await abrirContexto(false);
  await entrarPelaTela(liaPage, 'lia.tl@gr.com', 'senha-segura');
  const { bandaId, token } = await liaPage.evaluate(async () => {
    const rB = await fetch('/api/anuncios', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Banda Troca Líder',
        estilos: ['Rock'],
        descricao: 'Banda para validar transferência de liderança.',
        objetivo: 'Tocar ao vivo',
        frequencia: 'Semanal',
        horarios: 'Sábado',
        vagas: ['Voz']
      })
    });
    const banda = await rB.json();
    const rL = await fetch(`/api/anuncios/${banda.id}/convite-banda`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    });
    const link = await rL.json();
    return { bandaId: banda.id as number, token: link.token as string };
  });

  const ruiPage = await abrirContexto(true);
  await entrarPelaTela(ruiPage, 'rui.tl@gr.com', 'senha-segura');
  await ruiPage.evaluate(async tok => {
    const r = await fetch(`/api/convite-banda/${tok}/entrar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ instrumento: 'Baixo' })
    });
    if (!r.ok) throw new Error(`falhou entrar (${r.status})`);
  }, token);

  // 2. Lia transfere liderança para Rui na aba Banda e vira Integrante imediatamente
  await liaPage.goto(`${base}/meus-anuncios/${bandaId}?aba=banda`);
  await liaPage.getByRole('button', { name: 'Ações para Rui Baixo' }).click();
  await liaPage.getByRole('menuitem', { name: 'Transferir liderança' }).click();
  const dlgConfirmar = liaPage.getByRole('dialog', { name: 'Transferir liderança para Rui Baixo?' });
  await dlgConfirmar.getByRole('button', { name: 'Transferir liderança' }).click();

  await liaPage.getByText(/Líder: Rui Baixo/).waitFor();
  await liaPage.context().close();

  // 3. Rui recebe o Aviso, clica e abre a banda já como Líder (com Lia na lista de integrantes)
  await ruiPage.goto(`${base}/avisos`);
  const linkAviso = ruiPage.getByRole('link', { name: /Lia Líder passou a liderança da banda para você/ });
  await linkAviso.waitFor();
  await linkAviso.click();
  await ruiPage.getByRole('tab', { name: 'Banda' }).click();
  await ruiPage.getByText('Lia Líder · Guitarra').waitFor();
  await ruiPage.context().close();

  // 4. Secretaria no /escola troca líder de uma banda fechada (com aluno -18)
  const adminPage = await abrirContexto(true);
  await entrarPelaTela(adminPage, 'adm.tl@gr.com', 'senha-segura');
  const escolaId = await adminPage.evaluate(async () => {
    const r = await fetch('/api/admin/escolas', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Escola Troca', regiao: 'Plano Piloto', gestorEmail: 'marina.tl@escola.com' })
    });
    return (await r.json()).id as number;
  });
  await adminPage.context().close();

  const gestPage = await abrirContexto(true);
  await entrarPelaTela(gestPage, 'marina.tl@escola.com', 'senha-segura');
  await gestPage.evaluate(async eid => {
    const r1 = await fetch(`/api/escola/${eid}/alunos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Clara Adulta', email: 'clara.tl@escola.com', instrumentos: ['Voz'], faixaEtaria: 'adulto' })
    });
    const claraId = (await r1.json()).aluno.usuarioId;
    const r2 = await fetch(`/api/escola/${eid}/alunos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        nome: 'Enzo Jovem', email: 'enzo.tl@escola.com', instrumentos: ['Bateria'], faixaEtaria: 'menor',
        responsavelNome: 'Mãe do Enzo', responsavelContato: '(61) 99999-0000', consentimentoResponsavel: true
      })
    });
    const enzoId = (await r2.json()).aluno.usuarioId;
    const rB = await fetch(`/api/escola/${eid}/bandas`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Turma Sábado',
        estilos: ['Rock'],
        liderId: claraId,
        integrantes: [
          { usuarioId: claraId, instrumento: 'Voz' },
          { usuarioId: enzoId, instrumento: 'Bateria' }
        ]
      })
    });
    if (!rB.ok) throw new Error(`falhou criar banda escola (${rB.status})`);
  }, escolaId);

  await gestPage.goto(`${base}/escola?secao=bandas`);
  const cardTurma = gestPage.locator('li', { hasText: 'Turma Sábado' });
  await cardTurma.getByText(/Líder: Clara Adulta/).waitFor();
  await cardTurma.getByRole('button', { name: 'Trocar líder' }).click();
  const dlgEscola = gestPage.getByRole('dialog', { name: 'Trocar líder da banda' });
  await dlgEscola.getByRole('radio', { name: /Enzo Jovem/ }).check();
  await dlgEscola.getByRole('button', { name: 'Confirmar troca de líder' }).click();

  await cardTurma.getByText(/Líder: Enzo Jovem/).waitFor();
  await gestPage.context().close();
});
