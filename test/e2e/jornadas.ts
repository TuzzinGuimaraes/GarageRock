// Jornadas E2E na PWA React compilada (dist/), com duas contas. `registrarJornadas` roda as mesmas histórias em 390 px (celular) e em 1366 px (desktop).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { eq } from 'drizzle-orm';
import { usuarios } from '../../server/db/schema.js';
import { abrirPglite, type Banco } from '../../server/db/index.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';

export function registrarJornadas(desktop: boolean) {
  let servidor: ReturnType<typeof criarApp>['servidor'];
  let contas: ReturnType<typeof criarApp>['servicos']['contas'];
  let base: string;
  let db: Banco;
  let navegador: Browser;
  let lia: Page, rui: Page, admin: Page;
  const erros: string[] = [];

  async function pessoa(): Promise<Page> {
    const contexto = await navegador.newContext(
      desktop
        ? { viewport: { width: 1366, height: 800 }, locale: 'pt-BR' }
        : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' }
    );
    contexto.setDefaultTimeout(10_000);
    const pagina = await contexto.newPage();
    pagina.on('pageerror', e => erros.push(String(e)));
    pagina.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push(m.text()); });
    return pagina;
  }

  async function cadastrar(p: Page, { email, nome, instrumentos }: { email: string; nome: string; instrumentos: string[] }) {
    await p.goto(base + '/cadastro');
    await p.locator('input[name=email]').fill(email);
    await p.locator('input[name=email2]').fill(email);
    await p.locator('input[name=senha]').fill('senha-segura');
    await p.locator('input[name=senha2]').fill('diferente-1');
    await p.locator('input[name=nome]').fill(nome);
    for (const i of instrumentos) await p.locator('.marcador', { hasText: new RegExp(`^${i}$`) }).click();
    await p.getByRole('button', { name: 'Criar conta' }).click();
    await p.locator('[role=alert]', { hasText: /duas senhas/ }).waitFor();
    await p.locator('input[name=senha2]').fill('senha-segura');
    await p.getByRole('button', { name: 'Criar conta' }).click();
    await p.locator('[role=alert]', { hasText: /18 anos/ }).waitFor();
    await p.getByLabel('Declaro que tenho 18 anos ou mais.').check();
    await p.getByRole('button', { name: 'Criar conta' }).click();
    await p.getByRole('link', { name: /Meu perfil/ }).waitFor();
  }

  before(async () => {
    db = await abrirPglite();
    const push = criarPush({ db, agora: Date.now, chaves: { publicKey: 'BAAA', privateKey: 'x' }, assunto: 'mailto:t@t', enviar: async () => {} });
    const config = { ...lerConfig({}) };
    ({ servidor, servicos: { contas } } = criarApp({ db, config, push }));
    await new Promise<void>(r => servidor.listen(0, '127.0.0.1', () => r()));
    base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    [lia, rui, admin] = [await pessoa(), await pessoa(), await pessoa()];
  });
  after(async () => { await navegador?.close(); servidor?.close(); await db?.fechar(); });

  test('Lia cria conta e publica anúncio da banda em 3 passos com duas vagas', async () => {
    await lia.goto(base + '/');
    await lia.getByText('Nenhum anúncio publicado ainda').waitFor();
    await cadastrar(lia, { email: 'lia@exemplo.com', nome: 'Lia', instrumentos: ['Guitarra'] });
    await lia.goto(base + '/publicar');

    // Passo 1: nome e estilo
    await lia.getByLabel('Nome da banda ou título').fill('Trio de garagem');
    await lia.locator('.marcador', { hasText: /^Rock$/ }).click();
    await lia.getByRole('button', { name: 'Continuar' }).click();

    // Passo 2: vagas por toque + integrante opcional
    await lia.getByRole('button', { name: 'Voz' }).click();
    await lia.getByRole('button', { name: 'Bateria' }).click();
    await lia.getByRole('button', { name: /Quem já está na banda/ }).click();
    await lia.getByRole('button', { name: '+ Adicionar integrante' }).click();
    await lia.locator('.lista-editavel select').selectOption('Guitarra');
    await lia.getByLabel('Nome do integrante').fill('Lia');
    await lia.getByRole('button', { name: 'Continuar' }).click();

    // Passo 3: combinados e publicação
    await lia.getByLabel('Frequência pretendida').fill('Semanal');
    await lia.getByLabel('Objetivo').fill('Repertório autoral');
    await lia.getByLabel(/O que querem tocar/).fill('Já temos guitarra e queremos compor músicas próprias.');
    await lia.getByRole('button', { name: 'Publicar anúncio' }).click();

    await lia.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    assert.match((await lia.locator('.situacao').textContent())!, /No mural/);
  });

  test('Rui vê destaque Para seu perfil, filtra em folha única, recarrega e se candidata em duas etapas', async () => {
    await cadastrar(rui, { email: 'rui@exemplo.com', nome: 'Rui', instrumentos: ['Voz', 'Bateria'] });
    await rui.goto(base + '/mural');
    await rui.getByText('Para seu perfil', { exact: true }).waitFor();

    await rui.getByRole('button', { name: /Filtros/ }).click();
    const folhaFiltros = rui.locator('dialog[open]');
    await folhaFiltros.getByRole('button', { name: 'Voz' }).click();
    await folhaFiltros.getByRole('button', { name: 'Ver resultados' }).click();
    await rui.getByRole('link', { name: /Trio de garagem/ }).waitFor();
    assert.match((await rui.getByRole('button', { name: /Filtros/ }).textContent())!, /\(1\)/);

    await rui.reload();
    assert.equal((await rui.getByRole('button', { name: /Filtros/ }).textContent())?.trim(), 'Filtros');

    await rui.getByRole('link', { name: /Trio de garagem/ }).click();
    await rui.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    await rui.getByRole('button', { name: /Voz/ }).click();
    await rui.getByRole('button', { name: /Candidatar-se para Voz/ }).click();
    let folha = rui.locator('dialog[open]');
    await folha.getByRole('button', { name: /Enviar candidatura/ }).click();
    await rui.getByText(/Candidatura enviada: Voz/).waitFor();
    const pushDlg = rui.locator('dialog[open]', { hasText: /avisado no celular/ });
    if (await pushDlg.isVisible().catch(() => false)) await pushDlg.getByRole('button', { name: 'Agora não' }).click();

    await rui.getByRole('button', { name: /Adicionar outra vaga/ }).click();
    folha = rui.locator('dialog[open]');
    await folha.getByRole('button', { name: /Enviar candidatura/ }).click();
    await rui.getByText(/Candidatura enviada: Voz e Bateria/).waitFor();
  });

  test('Lia vê candidatura em Avisos, aprova Rui e conversa com envio otimista', async () => {
    await lia.goto(base + '/avisos');
    const aviso = lia.locator('.aviso.interesse').first();
    assert.match((await aviso.textContent())!, /Nova candidatura.*Rui.*Voz, Bateria/s);
    await aviso.getByRole('link', { name: 'Ver perfil' }).click();
    await lia.getByRole('heading', { name: 'Rui' }).waitFor();
    await lia.getByRole('link', { name: 'Abrir conversa' }).click();
    await lia.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    await lia.getByRole('button', { name: 'Aprovar candidato' }).click();
    await lia.getByText('Aprovado').first().waitFor();
    await lia.getByLabel('Mensagem para Rui').fill('Oi Rui! Topa um ensaio?');
    await lia.getByRole('button', { name: 'Enviar' }).click();
    await lia.locator('.mensagens li.minha', { hasText: 'Topa um ensaio' }).waitFor();
  });

  test('Rui recebe aviso de aprovação, vê banda em destaque em Conversas e responde', async () => {
    await rui.goto(base + '/avisos');
    assert.match((await rui.locator('.aviso.decisao').first().textContent())!, /Candidatura aprovada.*Trio de garagem/s);
    await rui.goto(base + '/conversas');
    const item = rui.locator('.conversa-item').first();
    assert.equal((await item.locator('.banda').textContent())?.trim(), 'Trio de garagem');
    await item.click();
    await rui.getByLabel('Mensagem para Lia').fill('Topo! Sábado?');
    await rui.getByRole('button', { name: 'Enviar' }).click();
    await rui.locator('.mensagens li.minha', { hasText: 'Topo!' }).waitFor();
  });

  test('Lia fecha as duas vagas na aba Vagas: sai do mural; reabre uma: volta sem reativar interesse', async () => {
    await lia.goto(base + '/meus-anuncios');
    await lia.getByRole('link', { name: /Trio de garagem/ }).click();
    await lia.getByRole('tab', { name: /Vagas/ }).click();
    await lia.getByRole('switch', { name: 'Fechar vaga de Voz' }).click();
    await lia.getByRole('switch', { name: 'Reabrir vaga de Voz' }).waitFor();
    await lia.getByRole('switch', { name: 'Fechar vaga de Bateria' }).click();
    await lia.getByRole('switch', { name: 'Reabrir vaga de Bateria' }).waitFor();
    assert.match((await lia.locator('.situacao').textContent())!, /Fora do mural/);
    await rui.goto(base + '/mural');
    await rui.getByText(/anúncio/).first().waitFor();
    assert.equal(await rui.getByRole('link', { name: /Trio de garagem/ }).count(), 0);
    await lia.getByRole('switch', { name: 'Reabrir vaga de Voz' }).click();
    await lia.getByRole('switch', { name: 'Fechar vaga de Voz' }).waitFor();
    assert.match((await lia.locator('.situacao').textContent())!, /No mural/);
  });

  test('denúncia de mensagem chega à moderação e é resolvida por folha acessível; Conta com seletor de tema', async () => {
    await lia.goto(base + '/conversas');
    await lia.locator('.conversa-item').first().click();
    await lia.locator('.mensagens li', { hasText: 'Topo!' }).getByRole('button', { name: 'Denunciar' }).click();
    const folha = lia.locator('dialog[open]');
    await folha.getByLabel('Assédio ou ofensa').check();
    await folha.getByRole('button', { name: 'Enviar denúncia' }).click();
    await lia.getByText('Denúncia enviada').waitFor();

    await cadastrar(admin, { email: 'resp@exemplo.com', nome: 'Responsável', instrumentos: ['Outro'] });
    await admin.goto(base + '/admin');
    await admin.getByText('Área restrita.').waitFor();
    await db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.email, 'resp@exemplo.com'));
    await admin.reload();
    await admin.getByText('Mensagem de Rui').waitFor();
    assert.doesNotMatch((await admin.locator('main').textContent())!, /Topa um ensaio/);
    await admin.getByRole('button', { name: 'Resolver' }).click();
    await admin.locator('dialog[open]').getByRole('button', { name: 'Marcar como resolvida' }).click();
    await admin.getByText('Denúncia resolvida').waitFor();

    await rui.goto(base + '/conta');
    assert.equal(await rui.locator('input[type=password]').count(), 0);
    await rui.getByRole('button', { name: 'Escuro' }).click();
    assert.ok(await rui.evaluate(() => document.documentElement.classList.contains('escuro')));
    await rui.getByRole('button', { name: 'Claro' }).click();
    assert.ok(await rui.evaluate(() => document.documentElement.classList.contains('claro')));
    await rui.goto(base + '/instalar');
    await rui.getByText('Adicionar à Tela de Início').waitFor();
    assert.deepEqual(erros, []);
  });

  test('Lia agenda ensaio com tryout para Rui, Rui confirma em Avisos e Lia vê checklist no Início', async () => {
    await lia.goto(base + '/ensaios');
    await lia.getByRole('button', { name: 'Novo' }).click();
    const folha = lia.locator('dialog[open]');
    await folha.getByLabel('Título do ensaio').fill('Tryout de sábado');
    await folha.getByLabel('Local (opcional)').fill('Estúdio 44');
    await folha.getByRole('button', { name: /Rui/ }).click();
    await folha.getByLabel(/Primeira anotação/).fill('Levar baquetas reserva');
    await folha.getByRole('button', { name: 'Confirmar agendamento' }).click();
    await lia.getByText('Tryout de sábado').first().waitFor();

    // Rui vê o convite direto em Avisos (sino do cabeçalho) e confirma presença em 1 toque
    await rui.goto(base + '/avisos');
    await rui.getByRole('button', { name: 'Confirmar presença' }).click();
    await rui.getByText('✓ Vou').first().waitFor();

    // Lia vê calendário mensal + checklist interativa no Início
    await lia.goto(base + '/');
    await lia.getByRole('heading', { name: 'Início' }).waitFor();
    await lia.getByText('Tryout de sábado').first().waitFor();
    await lia.getByText('Levar baquetas reserva').click();
    assert.deepEqual(erros, []);
  });

  test('Rui perde o acesso, entra com a Senha temporária, define a senha nova e chega ao Início', async () => {
    const temp = await contas.gerarSenhaTemporaria('rui@exemplo.com');
    const perdido = await pessoa();
    await perdido.goto(base + '/entrar');
    await perdido.getByRole('button', { name: 'Perdi o acesso' }).click();
    await perdido.getByText(/Senha temporária/).first().waitFor();
    await perdido.locator('input[name=email]').fill('rui@exemplo.com');
    await perdido.locator('input[name=senha]').fill(temp);
    await perdido.getByRole('button', { name: 'Entrar' }).click();
    await perdido.getByRole('heading', { name: 'Defina uma senha nova' }).waitFor();

    // não sai da tela: qualquer outro endereço volta para ela
    await perdido.goto(base + '/mural');
    await perdido.getByRole('heading', { name: 'Defina uma senha nova' }).waitFor();

    await perdido.locator('input[name=senha]').fill('senha-nova-1');
    await perdido.locator('input[name=senha2]').fill('senha-nova-2');
    await perdido.getByRole('button', { name: 'Salvar senha nova' }).click();
    await perdido.locator('[role=alert]', { hasText: /duas senhas/ }).waitFor();
    await perdido.locator('input[name=senha2]').fill('senha-nova-1');
    await perdido.getByRole('button', { name: 'Salvar senha nova' }).click();
    await perdido.getByRole('heading', { name: 'Início' }).waitFor();
    assert.deepEqual(erros, []);
  });

  test('Ensaio escolhido fica na URL: lado a lado no desktop, tela própria com "voltar" no celular', async () => {
    await lia.goto(base + '/ensaios');
    if (desktop) {
      await lia.getByRole('region', { name: 'Calendário de ensaios' }).waitFor();
      assert.equal(await lia.getByRole('navigation', { name: 'Navegação lateral' }).isVisible(), true);
      assert.equal(await lia.getByRole('navigation', { name: 'Navegação principal' }).isVisible(), false);
      await lia.getByRole('link', { name: /Tryout de sábado/ }).click();
      assert.match(lia.url(), /ensaio=\d+/);
      await lia.getByRole('heading', { name: 'Tryout de sábado' }).waitFor();
      await lia.getByRole('link', { name: /Tryout de sábado/ }).waitFor();
    } else {
      assert.equal(await lia.getByRole('navigation', { name: 'Navegação principal' }).isVisible(), true);
      assert.equal(await lia.getByRole('navigation', { name: 'Navegação lateral' }).isVisible(), false);
      await lia.getByRole('link', { name: 'Tryout de sábado' }).click();
      assert.match(lia.url(), /ensaio=\d+/);
      await lia.getByRole('button', { name: 'Ensaios' }).waitFor();
      await lia.goBack();
      await lia.getByRole('link', { name: 'Tryout de sábado' }).waitFor();
      await lia.goForward();
    }
    // abrir o link direto leva ao mesmo Ensaio
    const link = lia.url();
    await lia.goto(base + '/');
    await lia.goto(link);
    await lia.getByRole('heading', { name: 'Tryout de sábado' }).waitFor();
    assert.equal(await lia.getByText('Levar baquetas reserva').isVisible(), true);
  });

  test('Minha banda: aba e Candidato escolhido ficam na URL; no desktop a Conversa abre ao lado da lista', async () => {
    await lia.goto(base + '/meus-anuncios');
    await lia.getByRole('link', { name: /Trio de garagem/ }).click();
    await lia.getByRole('tab', { name: /Candidatos/ }).waitFor();
    if (desktop) {
      await lia.getByRole('heading', { name: 'Conversa com Rui' }).waitFor();
      await lia.getByLabel('Mensagem para Rui').waitFor();
      await lia.getByRole('link', { name: 'Conversar' }).click();
      assert.match(lia.url(), /candidato=\d+/);
      await lia.getByRole('heading', { name: 'Conversa com Rui' }).waitFor();
    } else {
      assert.equal(await lia.getByRole('heading', { name: 'Conversa com Rui' }).count(), 0);
    }
    await lia.getByRole('tab', { name: /Vagas/ }).click();
    assert.match(lia.url(), /aba=vagas/);
    await lia.goBack();
    assert.equal(await lia.getByRole('tab', { name: /Candidatos/ }).getAttribute('aria-selected'), 'true');
    await lia.goForward();
    await lia.reload();
    assert.equal(await lia.getByRole('tab', { name: /Vagas/ }).getAttribute('aria-selected'), 'true');
  });

  test('o Admin é carregado à parte e o manifesto não trava a orientação', async () => {
    const baixados: string[] = [];
    const nova = await pessoa();
    nova.on('response', r => baixados.push(r.url()));
    await nova.goto(base + '/mural');
    await nova.getByRole('link', { name: 'Entrar' }).waitFor();
    assert.equal(baixados.some(u => /AdminPage/.test(u)), false);
    // identidade: fontes servidas pelo próprio app e carregadas, e capa gerada em cada Banda do Mural
    await nova.waitForFunction(() => {
      const carregadas = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family);
      return carregadas.some(f => /DM Sans/.test(f)) && carregadas.some(f => /Fraunces/.test(f));
    });
    assert.ok(baixados.some(u => /\.woff2/.test(u) && u.startsWith(base)));
    await nova.locator('a[href^="/anuncio/"] svg').first().waitFor();
    const manifesto = await (await fetch(base + '/manifest.webmanifest')).json() as Record<string, unknown>;
    assert.equal('orientation' in manifesto, false);
    assert.deepEqual(erros, []);
  });
}
