// E2E do rodapé full-width com autoria/portfólio e cartão compacto nas telas de acesso (390 px e 1366 px).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { abrirPglite, type Banco } from '../../server/db/index.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';
import { AUTORIA, NOTA_RODAPE, RECURSOS_APP, URL_PORTFOLIO } from '../../shared/autoria.js';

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

for (const desktop of [true, false]) {
  const modo = desktop ? 'desktop 1366px' : 'mobile 390px';

  test(`Rodapé full-width no Mural público (${modo}) exibe autoria, recursos e links externos seguros`, async () => {
    const page = await abrirContexto(desktop);
    await page.goto(base + '/');

    const footer = page.getByRole('contentinfo');
    await footer.waitFor();

    // Full-width: cobre a largura toda da área principal (descontando a barra lateral no desktop)
    const caixaFooter = (await footer.boundingBox())!;
    const larguraEsperada = desktop ? 1366 - 248 : 390;
    assert.ok(
      Math.abs(caixaFooter.width - larguraEsperada) <= 2,
      `footer deveria ocupar ${larguraEsperada}px em ${modo}, mas tem ${caixaFooter.width}px`
    );

    // Conteúdo de autoria, sobre o projeto e navegação do rodapé
    await footer.getByText(AUTORIA.convite).waitFor();
    await footer.getByText(AUTORIA.descricao).waitFor();
    await footer.getByText(AUTORIA.sobreProjeto).waitFor();
    await footer.getByText(NOTA_RODAPE).waitFor();

    const navRodape = footer.getByRole('navigation', { name: 'Links do rodapé' });
    await navRodape.waitFor();
    await navRodape.getByRole('link', { name: 'Mural' }).waitFor();

    for (const recurso of RECURSOS_APP) {
      await footer.getByRole('link', { name: new RegExp(recurso.nome) }).waitFor();
    }

    // Todos os links externos têm href estático, target="_blank", rel="noopener noreferrer" e área de toque >= 44px
    const linksExternos = footer.locator(`a[href="${URL_PORTFOLIO}"]`);
    const totalExternos = await linksExternos.count();
    assert.equal(totalExternos, 2, 'esperado CTA do portfólio e crédito "Feito por Artur Guimarães"');
    for (let i = 0; i < totalExternos; i++) {
      const link = linksExternos.nth(i);
      assert.equal(await link.getAttribute('href'), URL_PORTFOLIO);
      assert.equal(await link.getAttribute('target'), '_blank');
      assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
      const caixa = (await link.boundingBox())!;
      assert.ok(caixa.height >= 43.5, `link externo #${i} abaixo do mínimo de 44px (${caixa.height}px)`);
    }

    // Ícone decorativo oculto para leitores de tela
    const iconeCta = footer.getByRole('link', { name: AUTORIA.cta }).locator('svg');
    assert.equal(await iconeCta.getAttribute('aria-hidden'), 'true');
  });

  test(`Telas sem sessão (/entrar e /cadastro) exibem cartão compacto de autoria (${modo})`, async () => {
    const page = await abrirContexto(desktop);

    for (const rota of ['/entrar', '/cadastro']) {
      await page.goto(base + rota);
      const aside = page.getByRole('complementary', { name: 'Sobre o autor' });
      await aside.waitFor();
      await aside.getByText(AUTORIA.convite).waitFor();
      await aside.getByText(AUTORIA.descricao).waitFor();

      const cta = aside.getByRole('link', { name: AUTORIA.cta });
      assert.equal(await cta.getAttribute('href'), URL_PORTFOLIO);
      assert.equal(await cta.getAttribute('target'), '_blank');
      assert.equal(await cta.getAttribute('rel'), 'noopener noreferrer');
      assert.ok((await cta.boundingBox())!.height >= 43.5);
    }
  });
}

test('Usuário autenticado vê o rodapé com atalhos autenticados na casca principal', async () => {
  await cadastrarViaApi('rodape.auth@gr.com', 'Músico Rodapé');
  const page = await abrirContexto(true);

  await page.goto(base + '/entrar');
  await page.getByLabel('E-mail').fill('rodape.auth@gr.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha-segura');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(u => !u.pathname.endsWith('/entrar'));

  await page.goto(base + '/perfil');
  const footer = page.getByRole('contentinfo');
  await footer.waitFor();

  const navRodape = footer.getByRole('navigation', { name: 'Links do rodapé' });
  await navRodape.getByRole('link', { name: 'Início' }).waitFor();
  await navRodape.getByRole('link', { name: 'Ensaios' }).waitFor();
  await navRodape.getByRole('link', { name: 'Bandas' }).waitFor();
  await footer.getByRole('link', { name: AUTORIA.cta }).waitFor();
});
