// Jornada E2E do painel operacional /admin (Visão geral, Escolas, Contas, Saúde, Moderação e acesso negado).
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
let servicos: ReturnType<typeof criarApp>['servicos'];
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
}

before(async () => {
  db = await abrirPglite();
  const push = criarPush({
    db, agora: Date.now, chaves: { publicKey: 'BAAA', privateKey: 'x' },
    assunto: 'mailto:t@t', enviar: async () => {}
  });
  const config = lerConfig();
  ({ servidor, servicos } = criarApp({ db, config, push, logar: () => {} }));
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

test('painel /admin: Visão geral, editar/desativar escola, Contas (senha temporária + suspender), Saúde (pilha + descartar) e Moderação', async () => {
  const adminId = await cadastrarViaApi('admin.op@gr.com', 'Artur Admin');
  await db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, adminId));
  await cadastrarViaApi('lucas.op@exemplo.com', 'Lucas Guitarra');

  await servicos.observabilidade.registrar({
    origem: 'servidor',
    requestId: 'req-e2e-serv-1',
    rota: '/api/ensaios/42',
    metodo: 'POST',
    status: 500,
    mensagem: 'Falha simulada no servidor',
    pilha: 'Error: Falha simulada no servidor\n  at ensaios.ts:99:12'
  });
  await servicos.observabilidade.registrar({
    origem: 'cliente',
    requestId: 'req-e2e-cli-1',
    rota: '/mural',
    metodo: 'CLIENTE',
    mensagem: 'Falha simulada no cliente'
  });

  const adminPage = await abrirContexto(true);
  await entrarPelaTela(adminPage, 'admin.op@gr.com', 'senha-segura');
  await adminPage.waitForURL(u => !u.pathname.endsWith('/entrar'));

  // 1. Submenu Administração -> Visão geral (padrão de /admin) + aria-current="page"
  const navAdmin = adminPage.getByRole('navigation', { name: 'Navegação administrativa' });
  await navAdmin.getByRole('button', { name: 'Administração' }).click();
  await navAdmin.getByRole('link', { name: 'Visão geral', exact: true }).click();
  await adminPage.waitForURL(u => u.pathname === '/admin' && !u.searchParams.get('aba'));
  await navAdmin.locator('a[aria-current="page"]', { hasText: 'Visão geral' }).waitFor();

  await adminPage.getByText('Usuários totais').waitFor();
  await adminPage.getByText('Escolas parceiras').waitFor();
  await adminPage.getByText('Bandas ativas na semana').waitFor();
  await adminPage.getByText('Erros (últimas 24h)').waitFor();
  await adminPage.getByText(/2 erro\(s\) com atividade nas últimas 24h/).waitFor();

  // Alterna janela semanal 4 / 16 semanas
  await adminPage.getByRole('button', { name: '4 semanas' }).click();
  await adminPage.locator('tbody tr').nth(4).waitFor({ state: 'detached' });
  assert.equal(await adminPage.locator('tbody tr').count(), 4);
  await adminPage.getByRole('button', { name: '16 semanas' }).click();
  await adminPage.locator('tbody tr').nth(15).waitFor();
  assert.equal(await adminPage.locator('tbody tr').count(), 16);

  // 2. Escolas: cria, edita dados, desativa e reativa
  const navSecoes = adminPage.getByRole('navigation', { name: 'Seções da administração' });
  await navSecoes.getByRole('link', { name: 'Escolas', exact: true }).click();
  await adminPage.waitForURL(u => u.searchParams.get('aba') === 'escolas');

  await adminPage.getByLabel('Nome da escola').fill('Escola Som Norte');
  await adminPage.getByLabel('Endereço (opcional)').fill('CLN 201');
  await adminPage.getByRole('button', { name: 'Criar escola' }).click();
  await adminPage.getByText('Escola Som Norte').first().waitFor();

  // Edita nome e região via folha "Mais ações"
  await adminPage.getByRole('button', { name: 'Mais ações para Escola Som Norte' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Editar dados da escola' }).click();
  const dlgEditar = adminPage.locator('dialog[open]');
  await dlgEditar.getByLabel('Nome da escola').fill('Escola Som Brasília');
  await dlgEditar.getByLabel('Região').selectOption('Guará');
  await dlgEditar.getByRole('button', { name: 'Salvar alterações' }).click();
  await adminPage.locator('li', { hasText: 'Escola Som Brasília' }).getByText(/Guará/).waitFor();

  // Desativa e depois reativa escola
  await adminPage.getByRole('button', { name: 'Mais ações para Escola Som Brasília' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Desativar escola' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Desativar escola' }).click();
  await adminPage.getByText('Inativa', { exact: true }).waitFor();

  await adminPage.getByRole('button', { name: 'Reativar escola' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Reativar escola' }).click();
  await adminPage.getByText('Inativa', { exact: true }).waitFor({ state: 'detached' });
  await adminPage.getByRole('link', { name: /Abrir no Painel/ }).waitFor();

  // 3. Contas: busca, Senha temporária, suspender e reativar + bloqueios na própria conta
  await navSecoes.getByRole('link', { name: 'Contas', exact: true }).click();
  await adminPage.waitForURL(u => u.searchParams.get('aba') === 'contas');

  await adminPage.getByPlaceholder('Buscar por nome ou e-mail...').fill('Lucas');
  await adminPage.getByText('lucas.op@exemplo.com').first().waitFor();

  // Gera Senha temporária para Lucas
  await adminPage.getByRole('button', { name: 'Ações para Lucas Guitarra' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Gerar Senha temporária' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Gerar Senha temporária' }).click();
  const senhaTemp = (await adminPage.getByTestId('senha-temporaria-gerada').innerText()).trim();
  assert.match(senhaTemp, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Já copiei, fechar' }).click();

  // Suspende Lucas -> bloqueio de senha temporária -> reativa Lucas
  await adminPage.getByRole('button', { name: 'Ações para Lucas Guitarra' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Suspender conta' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Suspender conta' }).click();
  await adminPage.locator('tbody').getByText('Suspensa', { exact: true }).waitFor();

  await adminPage.getByRole('button', { name: 'Ações para Lucas Guitarra' }).click();
  await adminPage.locator('dialog[open]').getByText(/Reative a conta antes de gerar uma Senha temporária/).waitFor();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Reativar conta' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Reativar conta' }).click();
  await adminPage.locator('tbody').getByText('Suspensa', { exact: true }).waitFor({ state: 'detached' });

  // Limpa filtro e confere bloqueios na própria conta Admin
  await adminPage.getByRole('button', { name: 'Limpar filtros' }).click();
  await adminPage.getByRole('button', { name: 'Ações para Artur Admin' }).click();
  const dlgProprio = adminPage.locator('dialog[open]');
  await dlgProprio.getByText(/própria conta em uso/).waitFor();
  await dlgProprio.getByText(/pela CLI/).waitFor();
  await dlgProprio.getByRole('button', { name: 'Fechar' }).click();

  // 4. Saúde: filtra por servidor, expande pilha e descarta erro
  await navSecoes.getByRole('link', { name: 'Saúde', exact: true }).click();
  await adminPage.waitForURL(u => u.searchParams.get('aba') === 'saude');

  await adminPage.getByText('Falha simulada no servidor').waitFor();
  await adminPage.getByRole('button', { name: 'servidor', exact: true }).click();
  await adminPage.getByText('Falha simulada no cliente').waitFor({ state: 'detached' });

  await adminPage.getByRole('button', { name: 'Ver pilha' }).click();
  await adminPage.getByText(/at ensaios\.ts:99:12/).waitFor();

  await adminPage.getByRole('button', { name: 'Descartar' }).click();
  await adminPage.locator('dialog[open]').getByRole('button', { name: 'Descartar erro' }).click();
  await adminPage.getByText(/Nenhum erro registrado para a origem "servidor"/).waitFor();

  await adminPage.getByRole('button', { name: 'Limpar filtro' }).click();
  await adminPage.getByText('Falha simulada no cliente').waitFor();

  // 5. Moderação continua acessível em /admin?aba=moderacao
  await navSecoes.getByRole('link', { name: 'Moderação', exact: true }).click();
  await adminPage.waitForURL(u => u.searchParams.get('aba') === 'moderacao');
  await adminPage.getByRole('link', { name: 'Abertas' }).waitFor();
  await adminPage.getByRole('link', { name: 'Resolvidas' }).waitFor();
  await adminPage.getByText('Nada na fila.').waitFor();

  await adminPage.context().close();

  // 5b. Admin no celular (390×844) navega pela Folha Gestão para Saúde com aria-current="page"
  const adminMob = await abrirContexto(false);
  await entrarPelaTela(adminMob, 'admin.op@gr.com', 'senha-segura');
  await adminMob.waitForURL(u => !u.pathname.endsWith('/entrar'));
  await adminMob.getByRole('button', { name: 'Gestão' }).click();
  await adminMob.locator('dialog[open]').getByRole('link', { name: /^Saúde/ }).click();
  await adminMob.waitForURL(u => u.pathname === '/admin' && u.searchParams.get('aba') === 'saude');
  await adminMob.getByText('Falha simulada no cliente').waitFor();
  await adminMob.getByRole('button', { name: 'Gestão' }).click();
  await adminMob.locator('dialog[open] a[aria-current="page"]', { hasText: /^Saúde/ }).waitFor();
  await adminMob.context().close();

  // 6. Usuário comum no celular (390×844) recebe tela restrita ao abrir /admin diretamente
  const mobPage = await abrirContexto(false);
  await entrarPelaTela(mobPage, 'lucas.op@exemplo.com', senhaTemp);
  await mobPage.waitForURL(u => u.pathname.endsWith('/nova-senha'));
  await mobPage.locator('input[name=senha]').fill('nova-senha-lucas');
  await mobPage.locator('input[name=senha2]').fill('nova-senha-lucas');
  await mobPage.getByRole('button', { name: 'Salvar senha' }).click();
  await mobPage.waitForURL(u => !u.pathname.endsWith('/nova-senha'));

  await mobPage.goto(base + '/admin');
  await mobPage.getByText(/Área restrita/).waitFor();
  await mobPage.getByRole('link', { name: 'Voltar para o início' }).waitFor();
  await mobPage.context().close();
});
