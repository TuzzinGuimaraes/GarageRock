// Jornada E2E dos Aceleradores da secretaria no /escola: CSV em lote, Bandas fechadas (-18) e relatório mensal.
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
      nome, instrumentos: ['Baixo'], maiorIdade: true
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

test('secretaria importa alunos via CSV (lote parcial + 7 dias), monta Banda fechada com -18 e consulta/exporta relatório mensal', async () => {
  const adminId = await cadastrarViaApi('adm.acel@gr.com', 'Admin GR');
  await db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, adminId));
  await cadastrarViaApi('marina.acel@escola.com', 'Marina Secretaria');
  await cadastrarViaApi('rui.existente@exemplo.com', 'Rui Existente');

  // Admin cria a escola com Marina como gestora via API
  const adminPage = await abrirContexto(true);
  await entrarPelaTela(adminPage, 'adm.acel@gr.com', 'senha-segura');
  await adminPage.waitForURL(u => !u.pathname.endsWith('/entrar'));
  const statusCriar = await adminPage.evaluate(async () => {
    const r = await fetch('/api/admin/escolas', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Escola Acorde Lote', regiao: 'Plano Piloto', gestorEmail: 'marina.acel@escola.com' })
    });
    return r.status;
  });
  assert.equal(statusCriar, 201);
  await adminPage.context().close();

  // 1. Gestora abre /escola -> Alunos & Equipe -> Importar CSV (2 novos + 1 existente + 1 erro LGPD)
  const gestPage = await abrirContexto(true);
  await entrarPelaTela(gestPage, 'marina.acel@escola.com', 'senha-segura');
  await gestPage.waitForURL(u => !u.pathname.endsWith('/entrar'));
  await gestPage.goto(base + '/escola?secao=alunos');

  await gestPage.getByRole('button', { name: 'Importar CSV' }).click();
  const dlgCsv = gestPage.getByRole('dialog', { name: 'Importar alunos em lote (CSV)' });
  const csvConteudo = [
    'nome,email,instrumentos,faixa,responsavel_nome,responsavel_contato,autorizacao_lgpd',
    'Lia Lote,lia.lote@escola.com,Guitarra;Voz,adulto,,,',
    'Enzo Lote,enzo.lote@escola.com,Bateria,menor,Cláudia Silva,(61) 99999-0000,sim',
    'Rui,rui.existente@exemplo.com,Baixo,adulto,,,',
    'Menor Sem LGPD,erro.lgpd@escola.com,Piano,menor,Pai,123,nao'
  ].join('\n');
  await dlgCsv.getByLabel('Ou cole o conteúdo CSV aqui').fill(csvConteudo);
  await dlgCsv.getByText(/4 linha\(s\) pronta\(s\) para envio/).waitFor();
  await dlgCsv.getByRole('button', { name: /Importar \(4\)/ }).click();

  // Modal única de resultado (bloqueia Escape) mostra 2 criados, 1 vinculado e 1 erro + senhas
  const dlgRes = gestPage.getByRole('dialog', { name: 'Resultado da importação' });
  await dlgRes.getByText('2 criado(s)').waitFor();
  await dlgRes.getByText('1 vinculado(s)').waitFor();
  await dlgRes.getByText('1 erro(s)').waitFor();
  await dlgRes.getByText(/valem por 7 dias/).waitFor();

  const senhasLote = await dlgRes.getByTestId('senha-lote-gerada').allInnerTexts();
  assert.equal(senhasLote.length, 2);
  const senhaLia = senhasLote[0].trim();
  const senhaEnzo = senhasLote[1].trim();
  assert.match(senhaLia, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.match(senhaEnzo, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  // Escape não fecha a modal de credenciais; baixa CSV de credenciais e fecha no botão explícito
  await gestPage.keyboard.press('Escape');
  await dlgRes.waitFor();
  const [downloadCred] = await Promise.all([
    gestPage.waitForEvent('download'),
    dlgRes.getByRole('button', { name: 'Baixar CSV de credenciais' }).click()
  ]);
  assert.equal(downloadCred.suggestedFilename(), 'credenciais-alunos-garage-rock.csv');
  await dlgRes.getByRole('button', { name: 'Já salvei, fechar' }).click();
  await dlgRes.waitFor({ state: 'detached' });

  // Confere os 3 alunos na tabela
  await gestPage.getByText('Lia Lote').waitFor();
  await gestPage.getByText('Enzo Lote').waitFor();
  await gestPage.getByText('Rui Existente').waitFor();

  // 2. Gestora vai em Bandas e monta uma Banda fechada com Lia (18+) e Enzo (-18)
  await gestPage.getByRole('button', { name: /^Bandas/ }).click();
  await gestPage.getByRole('button', { name: 'Montar banda' }).click();
  const dlgBanda = gestPage.getByRole('dialog', { name: 'Montar banda da escola' });
  await dlgBanda.getByLabel('Nome da banda').fill('Turma Quinta 19h');
  await dlgBanda.getByLabel(/Lia Lote/).check();
  await dlgBanda.getByLabel(/Enzo Lote/).check();
  await dlgBanda.getByRole('button', { name: 'Criar banda fechada' }).click();

  await gestPage.getByRole('heading', { name: 'Turma Quinta 19h' }).waitFor();
  await gestPage.getByText('Banda fechada').waitFor();
  await gestPage.getByText('Contém -18').waitFor();

  // 3. Visão geral: seletor de mês + Exportar CSV + Imprimir / PDF
  await gestPage.getByRole('button', { name: /^Visão geral/ }).click();
  const seletorMes = gestPage.getByLabel('Mês de referência');
  await seletorMes.waitFor();
  const qtdMeses = await seletorMes.locator('option').count();
  assert.equal(qtdMeses, 12);
  const mesAnterior = await seletorMes.locator('option').nth(1).getAttribute('value');
  assert.ok(mesAnterior);
  await seletorMes.selectOption(mesAnterior);
  await gestPage.waitForURL(u => u.searchParams.get('mes') === mesAnterior);

  const [download] = await Promise.all([
    gestPage.waitForEvent('download'),
    gestPage.getByRole('button', { name: 'Exportar CSV' }).click()
  ]);
  assert.equal(download.suggestedFilename(), `relatorio-escola-${mesAnterior}.csv`);
  await gestPage.getByRole('button', { name: 'Imprimir / Salvar PDF' }).waitFor();

  await gestPage.context().close();

  // 4. Enzo (-18, celular) entra com a senha temporária do lote, define nova senha e vê a banda em /meus-anuncios
  const enzoPage = await abrirContexto(false);
  await entrarPelaTela(enzoPage, 'enzo.lote@escola.com', senhaEnzo);
  await enzoPage.waitForURL(u => u.pathname.endsWith('/nova-senha'));
  await enzoPage.locator('input[name=senha]').fill('nova-senha-enzo');
  await enzoPage.locator('input[name=senha2]').fill('nova-senha-enzo');
  await enzoPage.getByRole('button', { name: 'Salvar senha' }).click();
  await enzoPage.waitForURL(u => !u.pathname.endsWith('/nova-senha'));

  await enzoPage.goto(base + '/meus-anuncios');
  await enzoPage.getByRole('link', { name: /Turma Quinta 19h/ }).waitFor();
  await enzoPage.context().close();

  // 5. Confirma que a banda fechada NÃO aparece no Mural público (visitante)
  const visitante = await abrirContexto(false);
  await visitante.goto(base + '/mural');
  await visitante.waitForLoadState('networkidle');
  assert.equal(await visitante.getByText('Turma Quinta 19h').count(), 0);
  await visitante.context().close();
});
