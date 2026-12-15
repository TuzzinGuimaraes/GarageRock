// Jornadas E2E na PWA React compilada (dist/), com duas contas. `registrarJornadas` roda as mesmas histórias em 390 px (celular) e em 1366 px (desktop).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { and, eq, sql } from 'drizzle-orm';
import { ensaios, errosApp, usuarios } from '../../server/db/schema.js';
import { ROTULOS_INTENCAO, type Intencao } from '../../shared/catalogo.js';
import { abrirPglite, type Banco } from '../../server/db/index.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';
import { chaveDoDia, formatarHora, partesDoInstante } from '../../shared/tempo.js';

const SEGREDO_DA_ROTINA = 'segredo-da-rotina-e2e';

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

  async function exigirPrimeiraMensagemVisivelSemRolar(pagina: Page, msg: ReturnType<Page['locator']>) {
    await msg.waitFor();
    await pagina.evaluate(() => window.scrollTo(0, 0));
    const caixaMsg = (await msg.boundingBox())!;
    const caixaForm = (await pagina.locator('form:has(textarea)').boundingBox())!;
    assert.ok(
      caixaMsg.y >= 0 && caixaMsg.y + caixaMsg.height <= caixaForm.y,
      `1ª mensagem fora da dobra sem rolar (msg=${caixaMsg.y}..${caixaMsg.y + caixaMsg.height}, form.y=${caixaForm.y})`
    );
  }

  // Cadastro pela tela, com as validações do formulário. `intencao: null` responde "Agora não" à pergunta que vem em seguida.
  // `naTela`: a pessoa já está no formulário (veio de um link com volta).
  async function cadastrar(p: Page, { email, nome, instrumentos, intencao = 'achar', regiao, nivel, naTela = false }: { email: string; nome: string; instrumentos: string[]; intencao?: Intencao | null; regiao?: string; nivel?: string; naTela?: boolean }) {
    if (!naTela) await p.goto(base + '/cadastro');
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
    await p.getByRole('heading', { name: 'O que você veio fazer?' }).waitFor();
    if (intencao) {
      await p.getByRole('radio', { name: new RegExp(ROTULOS_INTENCAO[intencao].titulo) }).check({ force: true });
      if (regiao) await p.getByLabel('Região', { exact: true }).selectOption(regiao);
      if (nivel) await p.locator('label', { has: p.getByRole('radio', { name: nivel, exact: true }) }).click();
      await p.getByRole('button', { name: 'Continuar' }).click();
    } else {
      await p.getByRole('button', { name: 'Agora não' }).click();
    }
    await p.waitForURL(url => !/\/bem-vindo$/.test(url.pathname));
    await p.getByRole('link', { name: /Meu perfil/ }).waitFor();
  }

  before(async () => {
    db = await abrirPglite();
    const push = criarPush({ db, agora: Date.now, chaves: { publicKey: 'BAAA', privateKey: 'x' }, assunto: 'mailto:t@t', enviar: async () => {} });
    const config = { ...lerConfig({ ROTINA_SEGREDO: SEGREDO_DA_ROTINA }) };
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
    await cadastrar(lia, { email: 'lia@exemplo.com', nome: 'Lia', instrumentos: ['Guitarra'], intencao: 'completar' });
    // "completar a minha" leva à criação da Banda com Vagas
    await lia.getByRole('heading', { name: 'Sua banda e estilo' }).waitFor();
    assert.match(lia.url(), /\/publicar$/);

    // Passo 1: nome e estilo
    await lia.getByLabel('Nome da banda ou título').fill('Trio de garagem');
    await lia.locator('.marcador', { hasText: /^Rock$/ }).click();
    await lia.getByRole('button', { name: 'Continuar' }).click();
    // a Região da Banda é obrigatória e filtrada pela busca
    await lia.locator('[role=alert]', { hasText: /Região onde a banda ensaia/ }).waitFor();
    await lia.getByLabel('Buscar Região da banda').fill('taguat');
    assert.deepEqual(await lia.getByLabel('Região da banda', { exact: true }).locator('option').allTextContents(), ['Escolha a Região', 'Taguatinga']);
    await lia.getByLabel('Região da banda', { exact: true }).selectOption('Taguatinga');
    await lia.getByRole('button', { name: 'Continuar' }).click();

    // Passo 2: vagas por toque (Nível de cada vaga) + integrante opcional
    await lia.getByRole('button', { name: 'Voz' }).click();
    await lia.getByRole('button', { name: 'Bateria' }).click();
    assert.equal(await lia.getByLabel('Nível da vaga de Voz').inputValue(), 'Qualquer nível');
    await lia.getByLabel('Nível da vaga de Voz').selectOption('Iniciante');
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
    // Ticket 01 (A2): + Nova banda no topo (não fixo) e atalho claro de candidatura no cartão compatível
    const novaBanda = rui.getByRole('link', { name: 'Nova banda' });
    await novaBanda.waitFor();
    const caixaNovaBanda = (await novaBanda.boundingBox())!;
    assert.ok(caixaNovaBanda.height >= 43.5, `Nova banda com ${caixaNovaBanda.height}px de altura`);
    const ehFixo = await novaBanda.evaluate(el => {
      for (let cur: HTMLElement | null = el as HTMLElement; cur; cur = cur.parentElement) {
        if (getComputedStyle(cur).position === 'fixed') return true;
      }
      return false;
    });
    assert.equal(ehFixo, false, 'Nova banda não deve ficar em container fixo (FAB)');
    const cartaoRui = (await rui.getByRole('link', { name: /Trio de garagem/ }).textContent())!;
    assert.match(cartaoRui, /Candidatar-se/);
    assert.doesNotMatch(cartaoRui, /Ver vagas e candidatar-se/);

    // Cartão da própria banda mostra "Seu" e não exibe atalho de candidatura
    await lia.goto(base + '/mural');
    const cartaoProprio = (await lia.getByRole('link', { name: /Trio de garagem/ }).textContent())!;
    assert.match(cartaoProprio, /Seu/);
    assert.doesNotMatch(cartaoProprio, /Candidatar-se|Ver vagas e candidatar-se/);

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

    // Com a Candidatura em análise, o Início diz de quem é a resposta que falta, não "Comece"
    await rui.goto(base + '/');
    await rui.getByRole('region', { name: 'Próximo passo' }).getByRole('heading', { name: 'Aguardando a resposta de Trio de garagem' }).waitFor();
    assert.equal(await rui.getByText(/Comece pela sua banda/).count(), 0);
  });

  test('Lia vê candidatura em Avisos, aprova Rui e conversa com envio otimista', async () => {
    await lia.goto(base + '/avisos');
    const aviso = lia.locator('.aviso.interesse').first();
    assert.match((await aviso.textContent())!, /Nova candidatura.*Rui.*Voz, Bateria/s);
    await aviso.getByRole('link', { name: 'Ver perfil' }).click();
    await lia.getByRole('heading', { name: 'Rui' }).waitFor();
    await lia.getByRole('link', { name: 'Abrir conversa' }).click();
    await lia.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    // Ticket 03 (A7): fora do menu fica apenas a ação primária do estado (Aprovar candidato); secundárias vão para ⋯
    assert.equal(await lia.getByRole('button', { name: 'Não selecionar' }).count(), 0);
    assert.equal(await lia.getByRole('link', { name: 'Ver perfil' }).count(), 0);
    await lia.getByRole('button', { name: 'Mais ações da conversa' }).click();
    await lia.getByRole('menuitem', { name: 'Ver perfil' }).waitFor();
    await lia.getByRole('menuitem', { name: 'Não selecionar' }).click();
    const confirmaRecusar = lia.locator('dialog[open]', { hasText: /Não selecionar Rui/ });
    await confirmaRecusar.waitFor();
    await confirmaRecusar.getByRole('button', { name: 'Cancelar' }).click();

    await lia.getByRole('button', { name: 'Aprovar candidato' }).click();
    await lia.getByText('Aprovado').first().waitFor();
    await lia.getByRole('button', { name: 'Agendar tryout' }).click();
    const folhaTryout = lia.locator('dialog[open]');
    await folhaTryout.getByLabel('Título do ensaio').waitFor();
    await folhaTryout.getByRole('button', { name: 'Fechar' }).click();
    await folhaTryout.waitFor({ state: 'detached' });
    assert.equal(await lia.getByRole('button', { name: 'Voltar p/ análise' }).count(), 0);

    await lia.getByLabel('Mensagem para Rui').fill('Oi Rui! Topa um ensaio?');
    await lia.getByRole('button', { name: 'Enviar' }).click();
    await exigirPrimeiraMensagemVisivelSemRolar(lia, lia.locator('.mensagens li.minha', { hasText: 'Topa um ensaio' }));
  });

  test('Rui recebe aviso de aprovação, vê banda em destaque em Conversas e responde', async () => {
    await rui.goto(base + '/avisos');
    assert.match((await rui.locator('.aviso.decisao').first().textContent())!, /Candidatura aprovada.*Trio de garagem/s);
    await rui.goto(base + '/conversas');
    const item = rui.locator('.conversa-item').first();
    assert.equal((await item.locator('.banda').textContent())?.trim(), 'Trio de garagem');
    await item.click();
    // Ticket 03 (A7): ao abrir a Conversa em 390 px, a 1ª mensagem já aparece sem rolar e Retirar fica no menu ⋯
    await exigirPrimeiraMensagemVisivelSemRolar(rui, rui.locator('.mensagens li', { hasText: 'Topa um ensaio' }));
    assert.equal(await rui.getByRole('button', { name: 'Retirar minha candidatura' }).count(), 0);
    await rui.getByRole('button', { name: 'Mais ações da conversa' }).click();
    await rui.getByRole('menuitem', { name: 'Retirar minha candidatura' }).waitFor();
    await rui.getByRole('menuitem', { name: 'Ver perfil' }).waitFor();
    await rui.keyboard.press('Escape');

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
    await admin.goto(base + '/admin?aba=moderacao');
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

  test('Lia agenda ensaio com tryout para Rui, Rui confirma em Avisos e Lia vê o Tryout no Início', async () => {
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
    await rui.getByText('Vou', { exact: true }).first().waitFor();

    // No Início de Lia, o Tryout é o próximo passo enxuto; a pauta interativa abre ao clicar em Abrir ensaio
    await lia.goto(base + '/');
    await lia.getByRole('heading', { name: 'Início' }).waitFor();
    const passoTryout = lia.getByRole('region', { name: 'Próximo passo' });
    await passoTryout.getByRole('heading', { name: 'Tryout de sábado' }).waitFor();
    assert.equal(await lia.getByRole('heading', { name: 'Tryout de sábado' }).count(), 1);
    await passoTryout.getByRole('link', { name: 'Abrir ensaio' }).click();
    await lia.waitForURL(/\/ensaios\?ensaio=\d+/);
    await lia.getByText('Pauta do ensaio').waitFor();
    await lia.getByText('Levar baquetas reserva').click();

    // Ticket 03 (A7): com Tryout agendado, faixa compacta mostra Ver em Ensaios, + Novo tryout vai ao menu ⋯ e 1ª mensagem segue visível
    await lia.goto(base + '/conversas');
    await lia.locator('.conversa-item').first().click();
    await lia.getByRole('link', { name: 'Ver em Ensaios' }).waitFor();
    assert.equal(await lia.getByRole('button', { name: '+ Novo tryout' }).count(), 0);
    await exigirPrimeiraMensagemVisivelSemRolar(lia, lia.locator('.mensagens li', { hasText: 'Topa um ensaio' }));
    await lia.getByRole('button', { name: 'Mais ações da conversa' }).click();
    await lia.getByRole('menuitem', { name: '+ Novo tryout' }).waitFor();
    await lia.keyboard.press('Escape');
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
      await lia.getByRole('button', { name: 'Mais ações de Rui' }).click();
      await lia.getByRole('menuitem', { name: 'Conversar' }).click();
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
    await nova.getByRole('link', { name: 'Entrar' }).first().waitFor();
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

  // ---- Ticket 10: entrada por intenção e correções de UX ----

  // Outra Banda no Mural, publicada pela API, para provar a ordem por Região sem depender de outra conta na tela.
  async function publicarPelaApi({ email, nome, titulo, regiao }: { email: string; nome: string; titulo: string; regiao: string }) {
    const json = { 'content-type': 'application/json' };
    const cad = await fetch(base + '/api/cadastro', {
      method: 'POST', headers: json,
      body: JSON.stringify({ email, email2: email, senha: 'senha-segura', senha2: 'senha-segura', nome, instrumentos: ['Guitarra'], maiorIdade: true })
    });
    assert.equal(cad.status, 200);
    const cookie = cad.headers.get('set-cookie')!.split(';')[0];
    const pub = await fetch(base + '/api/anuncios', {
      method: 'POST', headers: { ...json, cookie },
      body: JSON.stringify({
        titulo, estilos: ['Jazz'], regiao, vagas: ['Bateria'], formacao: [{ instrumento: 'Guitarra', nome }],
        descricao: 'Banda de teste para a ordem do Mural.', objetivo: 'Tocar por diversão', frequencia: 'Semanal'
      })
    });
    assert.equal(pub.status, 200);
  }

  const alturaDe = async (p: Page, alvo: ReturnType<Page['getByRole']>) => (await alvo.first().boundingBox())!;

  test('iniciante: visitante entende o app, cria conta, escolhe "achar banda", cai no Mural e se candidata', async () => {
    const duda = await pessoa();
    await publicarPelaApi({ email: 'caio@exemplo.com', nome: 'Caio', titulo: 'Jazz de Ceilândia', regiao: 'Ceilândia' });
    await duda.goto(base + '/mural');
    await duda.getByRole('region', { name: 'Sobre o Garage Rock' }).waitFor();

    // visitante: sem Região, a Banda mais nova vem primeiro; escolhendo a Região, a da mesma Região sobe e nada some
    const primeiroCartao = async () => (await duda.locator('a[href^="/anuncio/"]').first().textContent())!;
    await duda.getByRole('link', { name: /Jazz de Ceilândia/ }).waitFor();
    assert.equal(await duda.getByRole('link', { name: 'Nova banda' }).count(), 0, 'visitante não vê Nova banda');
    assert.match(await primeiroCartao(), /Jazz de Ceilândia/);
    assert.match(await primeiroCartao(), /Ver vagas e candidatar-se/);
    assert.match(await duda.getByRole('link', { name: /Jazz de Ceilândia/ }).textContent() ?? '', /Ceilândia/);
    await duda.getByRole('button', { name: 'Sua Região' }).click();
    await duda.getByLabel('Região', { exact: true }).selectOption('Taguatinga');
    await duda.getByRole('button', { name: 'Pronto' }).click();
    await duda.getByRole('link', { name: /Trio de garagem/ }).waitFor();
    assert.match(await primeiroCartao(), /Trio de garagem/);
    assert.equal(await duda.locator('a[href^="/anuncio/"]').count(), 2, 'nenhuma Banda some');
    await duda.reload();
    await duda.getByRole('button', { name: 'Taguatinga' }).waitFor();
    assert.match(await primeiroCartao(), /Trio de garagem/);

    // visitante: só o que funciona sem conta
    const abas = duda.getByRole('navigation', { name: desktop ? 'Navegação lateral' : 'Navegação principal' });
    assert.equal(await abas.getByRole('link', { name: 'Mural' }).count(), 1);
    await duda.getByRole('link', { name: /Criar conta/ }).first().waitFor();
    for (const fechado of ['Ensaios', 'Conversas', 'Bandas', 'Minha banda', 'Início']) {
      assert.equal(await abas.getByRole('link', { name: fechado, exact: true }).count(), 0, `visitante não deve ver ${fechado}`);
    }
    const entrar = await alturaDe(duda, duda.getByRole('link', { name: 'Entrar', exact: true }));
    assert.ok(entrar.height >= 43.5, `Entrar com ${entrar.height}px de altura`);

    // formulários de cadastro e entrar: sem a barra de abas e com o botão de ação sempre à vista
    for (const rota of ['/cadastro', '/entrar']) {
      await duda.goto(base + rota);
      assert.equal(await duda.getByRole('navigation', { name: 'Navegação principal' }).count(), 0, `sem abas em ${rota}`);
      const botao = await alturaDe(duda, duda.locator('button[type=submit]'));
      assert.ok(botao.y + botao.height <= (duda.viewportSize()!.height), `botão de ${rota} visível sem rolar`);
    }

    await cadastrar(duda, { email: 'duda@exemplo.com', nome: 'Duda', instrumentos: ['Voz'], intencao: 'achar', regiao: 'Taguatinga', nivel: 'Iniciante' });
    assert.match(duda.url(), /\/mural$/);

    // com Região e Nível na etapa de intenção: a Banda da Região vem primeiro e o cartão mostra Região e Nível das Vagas
    await duda.getByRole('link', { name: /Trio de garagem/ }).waitFor();
    assert.match(await primeiroCartao(), /Trio de garagem/);
    const cartaoTrio = (await duda.getByRole('link', { name: /Trio de garagem/ }).textContent())!;
    assert.match(cartaoTrio, /Taguatinga/);
    assert.match(cartaoTrio, /Voz\s*· Iniciante/);
    assert.match(cartaoTrio, /Candidatar-se/);
    assert.doesNotMatch(cartaoTrio, /Ver vagas e candidatar-se/);
    const cartaoJazz = (await duda.getByRole('link', { name: /Jazz de Ceilândia/ }).textContent())!;
    assert.match(cartaoJazz, /Bateria\s*· Qualquer nível/);
    assert.match(cartaoJazz, /Ver vagas e candidatar-se/);

    await duda.getByRole('link', { name: /Trio de garagem/ }).click();
    await duda.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    await duda.getByRole('button', { name: /Voz/ }).click();
    await duda.getByRole('button', { name: /Candidatar-se para Voz/ }).click();
    await duda.locator('dialog[open]').getByRole('button', { name: /Enviar candidatura/ }).click();
    await duda.getByText(/Candidatura enviada: Voz/).waitFor();
    const pushDlg = duda.locator('dialog[open]', { hasText: /avisado no celular/ });
    if (await pushDlg.isVisible().catch(() => false)) await pushDlg.getByRole('button', { name: 'Agora não' }).click();

    // sino e perfil com área de toque de 44 px
    for (const nome of [/^Avisos/, /Meu perfil/]) {
      const caixa = await alturaDe(duda, duda.getByRole('link', { name: nome }));
      assert.ok(caixa.height >= 43.5, `${nome} com ${caixa.height}px de altura`);
    }

    // Região, Nível e Intenção ficam em Busca de banda e preferências (a partir do perfil)
    await duda.goto(base + '/perfil');
    await duda.getByRole('link', { name: /Busca de banda e preferências/ }).click();
    await duda.waitForURL(/\/perfil\/preferencias$/);
    assert.equal(await duda.getByLabel('Região', { exact: true }).inputValue(), 'Taguatinga');
    assert.equal(await duda.getByRole('radio', { name: 'Iniciante', exact: true }).isChecked(), true);
    await duda.getByLabel('Região', { exact: true }).selectOption('Gama');
    await duda.locator('label', { has: duda.getByRole('radio', { name: 'Intermediário', exact: true }) }).click();
    await duda.getByText('Pronto, anotei.').first().waitFor();
    await duda.reload();
    assert.equal(await duda.getByLabel('Região', { exact: true }).inputValue(), 'Gama');
    assert.equal(await duda.getByRole('radio', { name: 'Intermediário', exact: true }).isChecked(), true);
    // o Nível é opcional: dá para voltar para "Sem preferência"
    await duda.locator('label', { has: duda.getByRole('radio', { name: 'Sem preferência', exact: true }) }).click();
    await duda.getByText('Pronto, anotei.').first().waitFor();
    await duda.reload();
    assert.equal(await duda.getByRole('radio', { name: 'Sem preferência', exact: true }).isChecked(), true);
    assert.equal(await duda.getByRole('radio', { name: 'Intermediário', exact: true }).isChecked(), false);

    // mudar a intenção fica no perfil
    await duda.getByRole('radio', { name: 'Organizar a minha' }).click();
    await duda.getByText('anotei o que você veio fazer').waitFor();
    await duda.reload();
    assert.equal(await duda.getByRole('radio', { name: 'Organizar a minha' }).isChecked(), true);
    assert.deepEqual(erros, []);
  });

  test('triagem: uma ação principal por estado; Candidato aprovado vê o próximo passo no topo do Início', async () => {
    await lia.goto(base + '/meus-anuncios');
    await lia.getByRole('link', { name: /Trio de garagem/ }).click();
    await lia.getByRole('tab', { name: /Candidatos/ }).click();

    // Duda (em análise): Aprovar; Recusar fica no menu
    const cartaDuda = lia.getByRole('listitem').filter({ hasText: 'Duda' });
    await cartaDuda.getByRole('button', { name: 'Aprovar Duda' }).waitFor();
    assert.equal(await cartaDuda.getByRole('button', { name: /^Recusar/ }).count(), 0);
    await cartaDuda.getByRole('button', { name: 'Mais ações de Duda' }).click();
    await cartaDuda.getByRole('menuitem', { name: 'Recusar' }).waitFor();
    await lia.keyboard.press('Escape');

    // Rui (aprovado, com tryout marcado): Efetivar
    const cartaRui = lia.getByRole('listitem').filter({ hasText: 'Rui' });
    await cartaRui.getByRole('button', { name: 'Efetivar Rui' }).waitFor();
    assert.equal(await cartaRui.getByRole('button', { name: /Agendar tryout/ }).count(), 0);

    await cartaDuda.getByRole('button', { name: 'Aprovar Duda' }).click();
    await cartaDuda.getByRole('button', { name: 'Agendar tryout' }).waitFor();
    assert.equal(await cartaDuda.getByRole('button', { name: 'Aprovar Duda' }).count(), 0);


    // Duda abre o Início e vê a aprovação sem rolar
    const duda = await pessoa();
    await duda.goto(base + '/entrar');
    await duda.locator('input[name=email]').fill('duda@exemplo.com');
    await duda.locator('input[name=senha]').fill('senha-segura');
    await duda.getByRole('button', { name: 'Entrar' }).click();
    const passo = duda.getByRole('region', { name: 'Próximo passo' });
    await passo.getByRole('heading', { name: 'Trio de garagem aprovou você' }).waitFor();
    const caixa = (await passo.boundingBox())!;
    assert.ok(caixa.y + caixa.height <= duda.viewportSize()!.height, 'o próximo passo cabe na primeira tela');
    await passo.getByRole('link', { name: 'Abrir conversa' }).click();
    await duda.getByLabel('Mensagem para Lia').waitFor();

    // Depois de marcar o Tryout, a ação principal passa a ser Efetivar, sem recarregar a tela
    await cartaDuda.getByRole('button', { name: 'Agendar tryout' }).click();
    const folhaTryout = lia.locator('dialog[open]');
    await folhaTryout.getByLabel('Título do ensaio').fill('Tryout da Duda');
    await folhaTryout.getByRole('button', { name: 'Confirmar agendamento' }).click();
    await cartaDuda.getByRole('button', { name: 'Efetivar Duda' }).waitFor();
    assert.deepEqual(erros, []);
  });

  test('Líder e Integrante: o próximo ensaio e a resposta cabem na primeira tela; calendário fica em Ensaios', async () => {
    await lia.goto(base + '/');
    const passo = lia.getByRole('region', { name: 'Próximo passo' });
    await passo.waitFor();
    const caixa = (await passo.boundingBox())!;
    assert.ok(caixa.y + caixa.height <= lia.viewportSize()!.height, 'o próximo passo cabe na primeira tela');
    assert.equal(await lia.getByRole('region', { name: 'Calendário de ensaios' }).count(), 0, 'calendário mensal não polui o Início');

    await lia.goto(base + '/ensaios');
    if (desktop) {
      await lia.getByRole('region', { name: 'Calendário de ensaios' }).waitFor();
    } else {
      // no celular o calendário mensal fica recolhido atrás de um botão em Ensaios
      assert.equal(await lia.getByRole('region', { name: 'Calendário de ensaios' }).count(), 0);
      const botao = lia.getByRole('button', { name: 'Calendário do mês' });
      assert.equal(await botao.getAttribute('aria-expanded'), 'false');
      await botao.click();
      await lia.getByRole('region', { name: 'Calendário de ensaios' }).waitFor();
    }
  });

  test('organizar a minha: cadastro, Banda fechada em poucos passos e Link da banda', async () => {
    const beto = await pessoa();
    await cadastrar(beto, { email: 'beto@exemplo.com', nome: 'Beto', instrumentos: ['Baixo'], intencao: 'organizar' });
    await beto.getByRole('heading', { name: 'Sua banda e estilo' }).waitFor();
    assert.equal(await beto.getByRole('navigation', { name: 'Navegação principal' }).count(), 0);
    assert.equal(await beto.getByText(/Vagas específicas/).count(), 0, 'sem escolher Vagas');

    await beto.getByLabel('Nome da banda ou título').fill('Garagem do Beto');
    await beto.locator('.marcador', { hasText: /^Rock$/ }).click();
    await beto.getByRole('button', { name: 'Criar banda' }).click();

    await beto.getByRole('heading', { name: 'Chame a banda' }).waitFor();
    assert.match(await beto.getByLabel('Link da banda').inputValue(), /\/entrar-banda\/.+/);
    await beto.getByRole('button', { name: 'Ir para a banda' }).click();
    await beto.getByRole('heading', { name: 'Garagem do Beto' }).waitFor();

    // Banda fechada: não aparece no Mural
    await rui.goto(base + '/mural');
    await rui.getByText(/anúncio/).first().waitFor();
    assert.equal(await rui.getByRole('link', { name: /Garagem do Beto/ }).count(), 0);

    // No wizard com Vagas, "Só gerenciar ensaios" leva ao mesmo caminho da Banda fechada, com o que já foi preenchido
    await beto.goto(base + '/publicar');
    await beto.getByLabel('Nome da banda ou título').fill('Segunda do Beto');
    await beto.locator('.marcador', { hasText: /^Jazz$/ }).click();
    await beto.getByLabel('Região da banda', { exact: true }).selectOption('Gama');
    await beto.getByRole('button', { name: 'Continuar' }).click();
    await beto.getByRole('button', { name: /Só gerenciar ensaios/ }).click();
    await beto.waitForURL(/\/publicar\?modo=fechada$/);
    await beto.getByRole('button', { name: 'Criar banda' }).waitFor();
    assert.equal(await beto.getByLabel('Nome da banda ou título').inputValue(), 'Segunda do Beto');
    assert.equal(await beto.locator('.marcador', { hasText: /^Jazz$/ }).locator('input').isChecked(), true);
    assert.equal(await beto.getByLabel('Região da banda (opcional)', { exact: true }).inputValue(), 'Gama');
    assert.deepEqual(erros, []);
  });

  test('conta antiga sem intenção: o app pergunta uma vez e respeita "Agora não"', async () => {
    await contas.cadastrar({
      email: 'velha@exemplo.com', email2: 'velha@exemplo.com', senha: 'senha-segura', senha2: 'senha-segura',
      nome: 'Velha Guarda', instrumentos: ['Violão'], maiorIdade: true
    });
    const velha = await pessoa();
    await velha.goto(base + '/entrar');
    await velha.locator('input[name=email]').fill('velha@exemplo.com');
    await velha.locator('input[name=senha]').fill('senha-segura');
    await velha.getByRole('button', { name: 'Entrar' }).click();
    await velha.getByRole('heading', { name: 'O que você veio fazer?' }).waitFor();
    await velha.getByRole('button', { name: 'Continuar' }).click();
    await velha.getByRole('alert').filter({ hasText: /Escolha uma das três/ }).waitFor();
    await velha.getByRole('button', { name: 'Agora não' }).click();
    await velha.getByRole('heading', { name: 'Início' }).waitFor();
    await velha.reload();
    await velha.getByRole('heading', { name: 'Início' }).waitFor();

    // sem Região nem Nível: Início fica enxuto (sem banner redundante) e o ajuste fica em Perfil -> Busca de banda e preferências
    assert.equal(await velha.getByRole('link', { name: /Informe sua/ }).count(), 0);
    await velha.goto(base + '/perfil');
    await velha.getByRole('link', { name: /Busca de banda e preferências/ }).click();
    await velha.waitForURL(/\/perfil\/preferencias$/);
    const secao = velha.getByRole('region', { name: 'Região e Nível' });
    await secao.waitFor();
    await velha.getByLabel('Região', { exact: true }).selectOption('Gama');
    await velha.locator('label', { has: velha.getByRole('radio', { name: 'Experiente', exact: true }) }).click();
    await velha.getByText('Pronto, anotei.').first().waitFor();
    await velha.goto(base + '/');
    await velha.getByRole('heading', { name: 'Início' }).waitFor();
    assert.deepEqual(erros, []);
  });

  // ---- Ticket 12: Estou disponível ----

  test('Estou disponível: o iniciante publica, a Líder o vê na Vaga e convida, e ele recebe o Aviso e responde na Conversa', async () => {
    const nina = await pessoa();
    await cadastrar(nina, { email: 'nina@exemplo.com', nome: 'Nina', instrumentos: ['Bateria'], intencao: 'achar', regiao: 'Taguatinga', nivel: 'Iniciante' });
    assert.match(nina.url(), /\/mural$/);

    // O atalho do Mural leva a um fluxo curto, sem abas e sem passar pela criação de Banda
    await nina.getByRole('link', { name: /Não achou\? Diga que está disponível/ }).click();
    await nina.getByRole('heading', { name: 'Estou disponível' }).waitFor();
    assert.equal(await nina.getByRole('navigation', { name: 'Navegação principal' }).count(), 0);
    // instrumento, Região e Nível vêm do perfil
    assert.equal(await nina.getByRole('checkbox', { name: /Bateria/ }).isChecked(), true);
    assert.equal(await nina.getByLabel('Região', { exact: true }).inputValue(), 'Taguatinga');
    assert.equal(await nina.getByRole('radio', { name: 'Iniciante', exact: true }).isChecked(), true);
    await nina.getByLabel(/Uma frase/).fill('Comecei este ano e quero tocar rock.');
    const publicar = await alturaDe(nina, nina.getByRole('button', { name: 'Publicar Estou disponível' }));
    assert.ok(publicar.y + publicar.height <= nina.viewportSize()!.height, 'o botão de publicar fica à vista');
    await nina.getByRole('button', { name: 'Publicar Estou disponível' }).click();
    await nina.getByRole('heading', { name: 'Pronto, você está disponível' }).waitFor();
    await nina.getByRole('button', { name: 'Ir para o Início' }).click();
    const pushDlg = nina.locator('dialog[open]', { hasText: /avisado no celular/ });
    if (await pushDlg.isVisible().catch(() => false)) await pushDlg.getByRole('button', { name: 'Agora não' }).click();
    const cartao = nina.getByRole('region', { name: 'Estou disponível' });
    await cartao.getByRole('heading', { name: 'Você está disponível' }).waitFor();
    assert.match((await cartao.textContent())!, /Taguatinga · Iniciante/);
    // com a oferta publicada, o atalho do Mural sai
    await nina.goto(base + '/mural');
    await nina.getByRole('link', { name: /Trio de garagem/ }).waitFor();
    assert.equal(await nina.getByRole('link', { name: /Não achou\?/ }).count(), 0);

    // A Líder reabre a Vaga de Bateria e vê Nina entre os músicos disponíveis, da Região da banda
    await lia.goto(base + '/meus-anuncios');
    await lia.getByRole('link', { name: /Trio de garagem/ }).click();
    await lia.getByRole('tab', { name: /Vagas/ }).click();
    await lia.getByRole('switch', { name: 'Reabrir vaga de Bateria' }).click();
    await lia.getByRole('switch', { name: 'Fechar vaga de Bateria' }).waitFor();
    await lia.getByRole('button', { name: 'Músicos disponíveis para Bateria' }).click();
    assert.match(lia.url(), /aba=vagas&vaga=\d+/);
    const lista = lia.getByRole('region', { name: 'Músicos disponíveis para Bateria' });
    const itemNina = lista.getByRole('listitem').filter({ hasText: 'Nina' });
    assert.match((await itemNina.textContent())!, /Bateria · Iniciante.*Taguatinga · Região da banda.*Comecei este ano/s);
    await itemNina.getByRole('button', { name: 'Convidar Nina' }).click();
    await lia.getByText(/Convite enviado para Nina/).waitFor();
    await itemNina.getByRole('link', { name: 'Abrir conversa' }).waitFor();

    // Nina recebe o Aviso, abre a Conversa, que explica o convite, e responde
    await nina.goto(base + '/avisos');
    const aviso = nina.locator('.aviso.decisao', { hasText: 'Convite para tocar' });
    assert.match((await aviso.textContent())!, /Trio de garagem viu seu Estou disponível e convidou você/);
    await aviso.click();
    await nina.getByText('A banda convidou você para tocar Bateria').waitFor();
    await nina.getByRole('button', { name: 'Não tenho interesse' }).waitFor();
    await nina.getByLabel('Mensagem para Lia').fill('Oi! Topo sim, quando é o ensaio?');
    await nina.getByRole('button', { name: 'Enviar' }).click();
    await nina.locator('.mensagens li.minha', { hasText: 'Topo sim' }).waitFor();
    await nina.goto(base + '/');
    await nina.getByRole('region', { name: 'Próximo passo' }).getByRole('heading', { name: 'Trio de garagem convidou você' }).waitFor();

    // Para a Líder, Nina já é Candidata aprovada: o próximo passo é o mesmo da Candidatura
    await lia.getByRole('tab', { name: /Candidatos/ }).click();
    const cartaNina = lia.getByRole('listitem').filter({ hasText: 'Nina' }).filter({ has: lia.getByRole('button', { name: 'Agendar tryout' }) });
    await cartaNina.waitFor();
    assert.match((await cartaNina.textContent())!, /convidado pela banda/);
    assert.deepEqual(erros, []);
  });

  // ---- Ticket 13: Alerta de vaga nova ----

  test('Alerta de vaga: o músico liga "Avise-me de vagas" ao escolher achar banda, a Líder abre uma Vaga compatível e ele vê o Aviso', async () => {
    const otto = await pessoa();
    await cadastrar(otto, { email: 'otto@exemplo.com', nome: 'Otto', instrumentos: ['Teclado'], intencao: null });
    await otto.goto(base + '/bem-vindo');
    await otto.getByRole('radio', { name: /Achar banda/ }).check({ force: true });
    // o alerta começa desligado e só liga com Região e Nível
    const alerta = otto.getByRole('switch', { name: 'Avise-me de vagas' });
    assert.equal(await alerta.getAttribute('aria-checked'), 'false');
    await alerta.click();
    await otto.getByRole('button', { name: 'Continuar' }).click();
    await otto.getByRole('alert').filter({ hasText: /escolha sua Região e seu Nível/ }).waitFor();
    await otto.getByLabel('Região', { exact: true }).selectOption('Taguatinga');
    await otto.locator('label', { has: otto.getByRole('radio', { name: 'Intermediário', exact: true }) }).click();
    await otto.getByRole('button', { name: 'Continuar' }).click();
    await otto.waitForURL(/\/mural$/);
    await otto.goto(base + '/perfil');
    await otto.getByRole('link', { name: /Busca de banda e preferências/ }).click();
    await otto.waitForURL(/\/perfil\/preferencias$/);
    assert.equal(await otto.getByRole('switch', { name: 'Avise-me de vagas' }).getAttribute('aria-checked'), 'true');

    // A Líder abre uma Vaga de Teclado para Intermediário na Banda de Taguatinga
    await lia.goto(base + '/meus-anuncios');
    await lia.getByRole('link', { name: /Trio de garagem/ }).click();
    await lia.getByRole('tab', { name: /Vagas/ }).click();
    await lia.getByRole('button', { name: /Adicionar outra vaga/ }).click();
    const folha = lia.locator('dialog[open]');
    await folha.locator('label', { has: lia.getByRole('radio', { name: 'Intermediário', exact: true }) }).click();
    await folha.getByRole('button', { name: '+ Teclado' }).click();
    await lia.getByText('Vaga de Teclado adicionada.').waitFor();

    // Otto vê o Aviso da Vaga e chega ao Anúncio
    await otto.goto(base + '/avisos');
    const aviso = otto.locator('.aviso.vaga', { hasText: 'Vaga nova' });
    assert.match((await aviso.textContent())!, /Trio de garagem.*Teclado · Intermediário.*Taguatinga/s);
    await aviso.getByRole('link', { name: /Ver a vaga/ }).click();
    await otto.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    assert.match(otto.url(), /\/anuncio\/\d+$/);

    // A Líder muda o Nível da Vaga que já existe, e o Anúncio mostra o Nível novo
    await lia.getByRole('button', { name: 'Mudar o Nível da vaga de Teclado: Intermediário' }).click();
    const folhaNivel = lia.locator('dialog[open]');
    await folhaNivel.locator('label', { has: lia.getByRole('radio', { name: 'Qualquer nível', exact: true }) }).click();
    await lia.getByText('Vaga de Teclado: Qualquer nível.').waitFor();
    await lia.getByRole('button', { name: 'Mudar o Nível da vaga de Teclado: Qualquer nível' }).waitFor();
    await otto.goto(base + '/mural');
    const cartaoTrio = otto.getByRole('link', { name: /Trio de garagem/ });
    await cartaoTrio.waitFor();
    assert.match((await cartaoTrio.textContent())!, /Teclado\s*· Qualquer nível/);
    assert.deepEqual(erros, []);
  });

  // ---- Ticket 14: Link da banda aberto sem conta ----

  test('Link da banda: o visitante vê a Banda sem conta, cria conta, passa pela intenção e volta ao convite para entrar', async () => {
    await lia.goto(base + '/meus-anuncios');
    await lia.getByRole('link', { name: /Trio de garagem/ }).click();
    await lia.getByRole('tab', { name: 'Banda' }).click();
    await lia.getByRole('button', { name: 'Gerar link' }).click();
    const folha = lia.locator('dialog[open]');
    await folha.getByText(/Quem abrir vê a banda, mesmo sem conta/).waitFor();
    const link = await folha.getByLabel('Link da banda').inputValue();
    assert.match(link, /\/entrar-banda\/[\w-]+$/);
    await folha.getByRole('button', { name: 'Fechar' }).click();

    // Sem conta: a Banda aparece com nome, estilos, Região e Formação, e os dois caminhos para entrar
    const vera = await pessoa();
    await vera.goto(link);
    await vera.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    const convite = vera.getByRole('region', { name: 'Convite para a banda' });
    assert.match((await convite.textContent())!, /Rock.*Taguatinga.*Líder: Lia/s);
    assert.match((await vera.getByRole('list', { name: 'Formação' }).textContent())!, /Lia.*Guitarra/s);
    const comoEntrar = vera.getByRole('region', { name: 'Como entrar na banda' });
    assert.match((await comoEntrar.getByRole('link', { name: 'Entrar', exact: true }).getAttribute('href'))!, /^\/entrar\?volta=%2Fentrar-banda%2F/);
    await comoEntrar.getByRole('link', { name: 'Criar conta e entrar' }).click();
    await vera.waitForURL(/\/cadastro\?volta=/);

    // Conta nova: passa pela pergunta de intenção e volta ao convite, não ao caminho da intenção
    await cadastrar(vera, { email: 'vera@exemplo.com', nome: 'Vera', instrumentos: ['Teclado'], intencao: 'organizar', naTela: true });
    await vera.waitForURL(url => url.pathname === new URL(link).pathname);
    await vera.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
    assert.equal(await vera.getByLabel('Qual instrumento você toca na banda?').inputValue(), 'Teclado');
    await vera.getByRole('button', { name: 'Entrar em Trio de garagem' }).click();
    await vera.waitForURL(/\/meus-anuncios\/\d+/);
    await vera.getByRole('heading', { name: 'Trio de garagem' }).waitFor();

    // De volta ao link, já faz parte; um link trocado mostra o erro claro
    await vera.goto(link);
    await vera.getByText('Você já faz parte desta banda.').waitFor();
    const outra = await pessoa();
    await outra.goto(base + '/entrar-banda/link-trocado');
    await outra.getByRole('heading', { name: 'Este link não funciona mais' }).waitFor();
    await outra.getByRole('link', { name: 'Ver o Mural' }).waitFor();
    assert.deepEqual(erros, []);
  });

  test('Link do Mural de uma Região: o visitante abre /mural?regiao= e a Região fica escolhida neste aparelho', async () => {
    const escola = await pessoa();
    await escola.goto(base + '/mural?regiao=' + encodeURIComponent('Taguatinga'));
    const botao = escola.getByRole('button', { name: /Taguatinga/ });
    await botao.waitFor();
    await escola.getByText(/Taguatinga · sua Região/).first().waitFor();
    assert.doesNotMatch(escola.url(), /regiao=/, 'a escolha sai da URL e fica no aparelho');
    await escola.reload();
    await escola.getByRole('button', { name: /Taguatinga/ }).waitFor();
    // Região fora da lista não muda nada
    await escola.goto(base + '/mural?regiao=Atlantida');
    await escola.getByRole('button', { name: /Taguatinga/ }).waitFor();
    assert.deepEqual(erros, []);
  });

  // ---- Ticket 15: Lembrete na véspera ----

  test('Lembrete na véspera: a rotina avisa o Integrante do Ensaio de daqui a 3 horas, e ele responde a Presença pelo Aviso', async () => {
    // Lia marca pela tela um Ensaio que começa em cerca de 3 horas (na hora do aparelho, como a folha usa).
    const cincoMin = 5 * 60_000;
    const inicio = Math.ceil((Date.now() + 3 * 3_600_000) / cincoMin) * cincoMin;
    await lia.goto(base + '/ensaios');
    await lia.getByRole('button', { name: 'Novo' }).click();
    const folha = lia.locator('dialog[open]');
    await folha.getByLabel('Título do ensaio').fill('Ensaio de véspera');
    await folha.getByLabel('Data', { exact: true }).fill(chaveDoDia(inicio));
    await folha.getByLabel('Horário', { exact: true }).fill(formatarHora(inicio));
    await folha.getByRole('button', { name: 'Confirmar agendamento' }).click();
    await lia.getByText('Ensaio de véspera').first().waitFor();

    // A rotina de hora em hora roda (o cron-job.org, em produção)
    const r = await fetch(base + '/api/rotina', { method: 'POST', headers: { authorization: `Bearer ${SEGREDO_DA_ROTINA}` } });
    assert.equal(r.status, 200);
    assert.equal(((await r.json()) as { ensaios: number }).ensaios, 1);

    // Vera, Integrante desde o Link da banda, vê o lembrete e responde direto dele
    const vera = await pessoa();
    await vera.goto(base + '/entrar');
    await vera.locator('input[name=email]').fill('vera@exemplo.com');
    await vera.locator('input[name=senha]').fill('senha-segura');
    await vera.getByRole('button', { name: 'Entrar' }).click();
    await vera.getByRole('link', { name: /Meu perfil/ }).waitFor();
    await vera.goto(base + '/avisos');
    const lembrete = vera.locator('.aviso.ensaio', { hasText: 'Lembrete de ensaio' });
    assert.match((await lembrete.textContent())!, /Trio de garagem.*"Ensaio de véspera" começa (hoje|amanhã) às \d{2}:\d{2}\./s);
    // O Aviso de "Ensaio marcado" do mesmo Ensaio não oferece a Presença outra vez: só o Lembrete, mais recente
    const marcado = vera.locator('.aviso.ensaio', { hasText: 'marcou "Ensaio de véspera"' });
    await marcado.getByRole('link', { name: 'Ver em Ensaios' }).waitFor();
    assert.equal(await marcado.getByRole('button', { name: 'Confirmar presença' }).count(), 0);
    await lembrete.getByRole('button', { name: 'Confirmar presença' }).click();
    await lembrete.getByText('Vou', { exact: true }).waitFor();
    await lembrete.getByRole('link', { name: 'Ver o ensaio' }).click();
    await vera.waitForURL(/\/ensaios\?ensaio=\d+/);
    await vera.getByRole('heading', { name: 'Ensaio de véspera' }).first().waitFor();
    assert.deepEqual(erros, []);
  });

  // ---- Ticket 16: Ensaio que se repete e pendências na Pauta ----

  test('Ensaio que se repete: o Líder marca toda semana, vê as próximas, cancela só uma e traz uma pendência para a Pauta da seguinte', async () => {
    // Beto, Líder da Garagem do Beto (Banda fechada, ainda sem Ensaio), marca toda sexta às 19:00.
    const beto = await pessoa();
    await beto.goto(base + '/entrar');
    await beto.locator('input[name=email]').fill('beto@exemplo.com');
    await beto.locator('input[name=senha]').fill('senha-segura');
    await beto.getByRole('button', { name: 'Entrar' }).click();
    await beto.getByRole('link', { name: /Meu perfil/ }).waitFor();
    let sexta = Date.now() + 86_400_000;
    while (partesDoInstante(sexta).diaSemana !== 5) sexta += 86_400_000;
    // Abre uma ocorrência: ao lado da lista no desktop, numa tela própria no celular.
    const abrir = async (link: ReturnType<Page['getByRole']>) => {
      const destino = (await link.getAttribute('href'))!;
      await link.click();
      await beto.waitForURL(u => u.pathname + u.search === destino);
      if (!desktop) await beto.getByRole('button', { name: 'Ensaios', exact: true }).waitFor();
    };

    await beto.goto(base + '/ensaios');
    await beto.getByRole('button', { name: 'Novo' }).click();
    const folha = beto.locator('dialog[open]');
    await folha.getByLabel('Título do ensaio').fill('Ensaio de sexta');
    await folha.getByLabel('Data', { exact: true }).fill(chaveDoDia(sexta));
    await folha.getByLabel('Horário', { exact: true }).fill('19:00');
    await folha.getByLabel(/Primeira anotação/).fill('Fechar o arranjo de "Rua 7"');
    await folha.getByLabel(/Repetir toda semana/).check();
    await folha.getByText('toda sexta às 19:00, já marcado para as próximas 8 semanas.').waitFor();
    await folha.getByRole('button', { name: 'Confirmar agendamento' }).click();
    await beto.getByText('Ensaio marcado toda sexta às 19:00! A banda foi avisada.').waitFor();

    // As próximas 8 sextas já estão marcadas: a primeira aparece completa, com o selo "toda semana", e as outras 7
    // ficam juntas em "e mais 7 semanas", que abre a lista.
    await beto.getByRole('button', { name: 'Próximos (8)' }).waitFor();
    const ocorrencias = beto.getByRole('link', { name: /Ensaio de sexta/ });
    assert.equal(await ocorrencias.count(), 1);
    assert.match((await ocorrencias.first().textContent())!, desktop ? /toda semana/ : /Ensaio de sexta/);
    await beto.getByText('toda semana').first().waitFor();
    const maisSemanas = beto.getByRole('button', { name: 'e mais 7 semanas' });
    assert.equal(await maisSemanas.getAttribute('aria-expanded'), 'false');
    await maisSemanas.click();
    await beto.getByRole('list', { name: 'Próximas semanas de Ensaio de sexta' }).waitFor();
    assert.equal(await ocorrencias.count(), 8);

    // Cancela só a segunda sexta (um feriado, por exemplo) pelo menu ⋯ do ensaio.
    await abrir(ocorrencias.nth(1));
    await beto.getByRole('button', { name: 'Mais ações de Ensaio de sexta' }).first().click();
    await beto.getByRole('menuitem', { name: 'Cancelar ensaio' }).click();
    const cancelar = beto.locator('dialog[open]');
    await cancelar.getByText(/se repete toda sexta às 19:00/).waitFor();
    await cancelar.getByRole('button', { name: 'Só este' }).click();
    await beto.getByText('Ensaio cancelado. Participantes notificados.').waitFor();
    await beto.goto(base + '/ensaios');
    await beto.getByRole('button', { name: 'Próximos (7)' }).waitFor();

    // Duas semanas para trás: garante que a primeira sexta já terminou mesmo quando o teste roda numa sexta-feira.
    await db.orm.update(ensaios).set({ dataInicio: sql`${ensaios.dataInicio} - ${14 * 86_400_000}` })
      .where(and(eq(ensaios.titulo, 'Ensaio de sexta'), eq(ensaios.serieOrdem, 0)));
    await beto.reload();
    await beto.getByRole('button', { name: 'Histórico (1)' }).waitFor();
    await beto.getByRole('button', { name: 'Próximos (6)' }).waitFor();

    // A sexta seguinte à cancelada é o próximo Ensaio: abre detalhe, vê pendência da última e traz para a Pauta.
    await abrir(ocorrencias.first());
    const pendencias = beto.getByRole('region', { name: 'Pendências do último ensaio' });
    await pendencias.waitFor();
    await pendencias.getByRole('button', { name: 'Trazer para esta Pauta: Fechar o arranjo de "Rua 7"' }).click();
    await beto.getByText('Item trazido para esta Pauta.').waitFor();
    await pendencias.waitFor({ state: 'detached' });
    await beto.getByText('Pauta do ensaio').waitFor();
    assert.equal(await beto.getByText('Fechar o arranjo de "Rua 7"').count(), 1);

    // No Início, o próximo passo é este Ensaio enxuto, com selo de série e sem duplicar a pauta inline.
    await beto.goto(base + '/');
    await beto.getByRole('region', { name: 'Próximo passo' }).getByRole('heading', { name: 'Ensaio de sexta toda semana' }).waitFor();
    assert.equal(await beto.getByRole('heading', { name: 'Ensaio de sexta toda semana' }).count(), 1);
    assert.deepEqual(erros, []);
  });

  // ---- Observabilidade e limite de tentativas ----

  test('Barreira de erro exibe tela de recuperação, registra o erro no servidor e permite voltar ao início; 429 mostra espera amigável', async () => {
    const contexto = await navegador.newContext(
      desktop
        ? { viewport: { width: 1366, height: 800 }, locale: 'pt-BR' }
        : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' }
    );
    contexto.setDefaultTimeout(10_000);
    const p = await contexto.newPage();
    try {
      // Simula payload inesperado em /api/anuncios para derrubar a renderização do MuralPage.
      await p.route('**/api/anuncios*', route =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '"invalido"' })
      );
      const envioErro = p.waitForResponse(r => r.url().endsWith('/api/erros-cliente') && r.status() === 202);
      await p.goto(base + '/mural');
      await p.getByRole('heading', { name: 'Algo deu errado nesta tela' }).waitFor();
      await p.getByRole('button', { name: 'Recarregar' }).waitFor();
      const voltar = p.getByRole('link', { name: 'Voltar ao início' });
      await voltar.waitFor();
      await envioErro;

      const gravados = await db.orm.select().from(errosApp);
      assert.ok(gravados.some(e => e.origem === 'cliente' && e.rota === '/mural'), 'erro do cliente não foi registrado');

      // Remove a falha simulada e volta ao início pelo botão de recuperação.
      await p.unroute('**/api/anuncios*');
      await voltar.click();
      await p.waitForURL(u => u.pathname === '/');

      // Limite de tentativas no /entrar: 10 tentativas erradas + 11ª devolve 429 com mensagem amigável.
      await p.goto(base + '/entrar');
      const emailTeste = `limite-${desktop ? 'desk' : 'mob'}@exemplo.com`;
      await p.locator('input[name=email]').fill(emailTeste);
      await p.locator('input[name=senha]').fill('senha-errada-123');
      for (let i = 0; i < 11; i++) {
        const resp = p.waitForResponse(r => r.url().endsWith('/api/entrar'));
        await p.getByRole('button', { name: 'Entrar' }).click();
        const r = await resp;
        if (i === 10) {
          assert.equal(r.status(), 429);
          assert.ok(Number(r.headers()['retry-after']) >= 1);
        }
      }
      await p.locator('[role=alert]', { hasText: /Espere cerca de \d+ minutos/ }).waitFor();
    } finally {
      await contexto.close();
    }
  });

  // ---- Sessões em outros aparelhos ----

  test('Sair de outros aparelhos: a conta entra em dois aparelhos, encerra os demais pela tela Conta e o segundo perde a sessão', async () => {
    const aparelho1 = await pessoa();
    const aparelho2 = await pessoa();
    try {
      const email = `sessoes-${desktop ? 'desk' : 'mob'}@exemplo.com`;
      await cadastrar(aparelho1, { email, nome: 'Tomás', instrumentos: ['Baixo'], intencao: null });

      await aparelho1.goto(base + '/conta');
      await aparelho1.getByRole('heading', { name: 'Outros aparelhos' }).waitFor();
      await aparelho1.getByText('Nenhum outro aparelho conectado.').waitFor();
      assert.equal(await aparelho1.getByRole('button', { name: 'Sair de outros aparelhos' }).count(), 0);

      // Segundo aparelho entra na mesma conta.
      await aparelho2.goto(base + '/entrar');
      await aparelho2.locator('input[name=email]').fill(email);
      await aparelho2.locator('input[name=senha]').fill('senha-segura');
      await aparelho2.getByRole('button', { name: 'Entrar' }).click();
      await aparelho2.getByRole('link', { name: /Meu perfil/ }).waitFor();
      await aparelho2.goto(base + '/conta');
      await aparelho2.getByText('1 outro aparelho conectado.').waitFor();

      // Primeiro aparelho recarrega /conta, vê o outro aparelho e encerra pela folha de confirmação.
      await aparelho1.reload();
      await aparelho1.getByText('1 outro aparelho conectado.').waitFor();
      await aparelho1.getByRole('button', { name: 'Sair de outros aparelhos' }).click();

      const folha = aparelho1.locator('dialog[open]');
      await folha.getByRole('heading', { name: 'Sair de outros aparelhos?' }).waitFor();
      await folha.getByRole('button', { name: 'Sair de outros aparelhos' }).click();

      await aparelho1.getByText('1 outro aparelho foi desconectado.').waitFor();
      await aparelho1.getByText('Nenhum outro aparelho conectado.').waitFor();
      assert.equal(await aparelho1.getByRole('button', { name: 'Sair de outros aparelhos' }).count(), 0);

      // Primeiro aparelho segue logado ao recarregar; o segundo perde a sessão.
      await aparelho1.reload();
      await aparelho1.getByRole('heading', { name: 'Conta', exact: true }).waitFor();
      await aparelho1.getByText('Nenhum outro aparelho conectado.').waitFor();

      await aparelho2.reload();
      await aparelho2.waitForURL(/\/entrar/);
      await aparelho2.getByRole('heading', { name: 'Entrar' }).waitFor();

      assert.deepEqual(erros, []);
    } finally {
      await aparelho1.context().close();
      await aparelho2.context().close();
    }
  });

  // ---- Disponibilidade de turnos e Enquete de ensaio ----

  test('Disponibilidade: definir turno no Perfil, ver sugestão no Estou disponível e destaque no Mural', async () => {
    const fabi = await pessoa();
    try {
      // Lia define turnos habituais na banda "Trio de garagem" pelo menu ⋯ no cartaz
      await lia.goto(base + '/meus-anuncios');
      await lia.getByRole('link', { name: /Trio de garagem/ }).click();
      await lia.getByRole('button', { name: 'Ações da banda' }).click();
      await lia.getByRole('menuitem', { name: 'Editar textos' }).click();
      await lia.getByRole('heading', { name: 'Editar anúncio' }).waitFor();
      await lia.locator('.marcador', { hasText: /^Semana à noite$/ }).click();
      await lia.locator('.marcador', { hasText: /^Sábado$/ }).click();
      await lia.getByRole('button', { name: 'Salvar alterações' }).click();
      await lia.getByText('Alterações salvas.').waitFor();

      // Fabi cria conta, define Sábado no Perfil e vê sugestão no Estou disponível
      const email = `fabi-disp-${desktop ? 'desk' : 'mob'}@exemplo.com`;
      await cadastrar(fabi, { email, nome: 'Fabi', instrumentos: ['Bateria'], intencao: 'achar', regiao: 'Taguatinga', nivel: 'Iniciante' });
      await fabi.goto(base + '/perfil/editar');
      await fabi.getByRole('heading', { name: 'Editar perfil' }).waitFor();
      await fabi.locator('.marcador', { hasText: /^Sábado$/ }).click();
      await fabi.getByRole('button', { name: 'Salvar perfil' }).click();
      await fabi.getByText('Perfil salvo.').waitFor();

      // No Estou disponível, o turno Sábado já vem marcado a partir do Perfil
      await fabi.goto(base + '/estou-disponivel');
      await fabi.getByRole('heading', { name: 'Estou disponível' }).waitFor();
      assert.equal(await fabi.getByRole('checkbox', { name: /^Sábado$/ }).isChecked(), true);
      await fabi.getByRole('button', { name: 'Publicar Estou disponível' }).click();
      await fabi.getByRole('heading', { name: 'Pronto, você está disponível' }).waitFor();

      // No Mural, vê ambos os turnos da banda e o destaque de turno em comum ("bate com você") sem esconder nada
      await fabi.goto(base + '/mural');
      const cartaoTrio = fabi.getByRole('link', { name: /Trio de garagem/ });
      await cartaoTrio.waitFor();
      const textoCard = (await cartaoTrio.textContent())!;
      assert.match(textoCard, /Semana à noite/);
      assert.match(textoCard, /Sábado\s*\(bate com você\)/);
      assert.deepEqual(erros, []);
    } finally {
      await fabi.context().close();
    }
  });

  test('Enquete de ensaio: Líder abre com 2 opções, Integrante recebe Aviso e vota na 2ª opção, Líder confirma e ambos aparecem confirmados no Ensaio', async () => {
    const vera = await pessoa();
    try {
      await lia.goto(base + '/ensaios');
      await lia.getByRole('button', { name: 'Novo' }).click();
      const folha = lia.locator('dialog[open]');
      await folha.getByRole('tab', { name: 'Combinar horário' }).click();
      assert.equal(await folha.getByLabel(/Repetir toda semana/).count(), 0, 'Repetir toda semana fica oculto na enquete');

      await folha.getByLabel('Título do ensaio').fill('Ensaio de repertório');
      const d1 = chaveDoDia(Date.now() + 4 * 86_400_000);
      const d2 = chaveDoDia(Date.now() + 5 * 86_400_000);
      await folha.getByLabel('Data da opção 1').fill(d1);
      await folha.getByLabel('Horário da opção 1').fill('19:00');
      await folha.getByLabel('Data da opção 2').fill(d2);
      await folha.getByLabel('Horário da opção 2').fill('20:00');

      // Testa adicionar e remover uma 3ª opção
      await folha.getByRole('button', { name: 'Outra opção' }).click();
      await folha.getByLabel('Data da opção 3').waitFor();
      await folha.getByRole('button', { name: 'Remover opção 3' }).click();
      assert.equal(await folha.getByLabel('Data da opção 3').count(), 0);

      await folha.getByRole('button', { name: 'Abrir enquete' }).click();
      await lia.getByText('Enquete aberta! Os participantes foram avisados.').waitFor();

      const secaoLia = lia.getByRole('region', { name: 'Horários em votação' });
      await secaoLia.getByRole('heading', { name: 'Ensaio de repertório' }).waitFor();
      await secaoLia.getByRole('button', { name: 'Confirmar este horário' }).first().waitFor();
      await secaoLia.getByRole('button', { name: 'Cancelar enquete' }).waitFor();

      // Vera (Integrante) recebe o Aviso, vai para Ensaios e vota na 2ª opção (sem ver botões de confirmar/cancelar)
      await vera.goto(base + '/entrar');
      await vera.locator('input[name=email]').fill('vera@exemplo.com');
      await vera.locator('input[name=senha]').fill('senha-segura');
      await vera.getByRole('button', { name: 'Entrar' }).click();
      await vera.getByRole('link', { name: /Meu perfil/ }).waitFor();

      await vera.goto(base + '/avisos');
      const avisoEnq = vera.locator('.aviso.ensaio', { hasText: 'Enquete de ensaio' }).first();
      await avisoEnq.waitFor();
      assert.match((await avisoEnq.textContent())!, /Ensaio de repertório/);
      await avisoEnq.getByRole('link', { name: 'Ver em Ensaios' }).click();
      await vera.waitForURL(/\/ensaios/);

      const secaoVera = vera.getByRole('region', { name: 'Horários em votação' });
      await secaoVera.getByRole('heading', { name: 'Ensaio de repertório' }).waitFor();
      assert.equal(await secaoVera.getByRole('button', { name: 'Confirmar este horário' }).count(), 0);
      assert.equal(await secaoVera.getByRole('button', { name: 'Cancelar enquete' }).count(), 0);

      const opcoesVera = secaoVera.getByRole('list', { name: 'Opções de Ensaio de repertório' }).getByRole('listitem');
      await opcoesVera.nth(0).getByRole('button', { name: 'Não posso' }).click();
      await opcoesVera.nth(1).getByRole('button', { name: 'Posso', exact: true }).click();
      await opcoesVera.nth(1).getByText('2 podem').waitFor();

      // Lia recarrega, vê "2 podem" na 2ª opção e confirma esse horário
      await lia.reload();
      const opcoesLia = lia.getByRole('list', { name: 'Opções de Ensaio de repertório' }).getByRole('listitem');
      await opcoesLia.nth(1).getByText('2 podem').waitFor();
      await opcoesLia.nth(1).getByRole('button', { name: 'Confirmar este horário' }).click();
      await lia.getByText('Horário confirmado! O ensaio já está em Próximos.').waitFor();

      // Enquete some e o Ensaio oficial aparece em Próximos já com Lia e Vera confirmadas
      await lia.getByRole('region', { name: 'Horários em votação' }).waitFor({ state: 'detached' });
      const linkEnsaio = lia.getByRole('link', { name: /Ensaio de repertório/ }).first();
      await linkEnsaio.waitFor();
      await linkEnsaio.click();
      await lia.waitForURL(/\/ensaios\?ensaio=\d+/);
      const cartaoDet = lia.locator('article', { hasText: 'Ensaio de repertório' });
      await cartaoDet.getByText('Pauta do ensaio').waitFor();
      const textoDet = (await cartaoDet.textContent())!;
      assert.match(textoDet, /Lia.*Vou/s);
      assert.match(textoDet, /Vera.*Vou/s);
      assert.deepEqual(erros, []);
    } finally {
      await vera.context().close();
    }
  });

  // ---- Extras do piloto: prévia padrão, referências vivas, compartilhar Ensaio e agenda (.ics / Google Agenda) ----

  test('Extras do piloto: convite de gravação, referências com plataforma, compartilhar Ensaio e exportar agenda', async () => {
    // 1. Perfil sem gravação exibe convite discreto; adicionar gravação e referência destaca plataforma e some com o convite.
    await lia.goto(base + '/perfil');
    const convite = lia.getByRole('link', { name: /Adicione 1 link seu tocando/ });
    await convite.waitFor();
    assert.equal(await convite.getAttribute('href'), '/perfil/editar');
    await convite.click();
    await lia.waitForURL(/\/perfil\/editar$/);

    await lia.getByRole('button', { name: '+ Adicionar link' }).click();
    await lia.getByLabel('Link', { exact: true }).nth(0).fill('https://youtu.be/dQw4w9WgXcQ');
    await lia.getByLabel('Descrição do link').nth(0).fill('Solo de guitarra ao vivo');

    await lia.getByRole('button', { name: '+ Adicionar link' }).click();
    await lia.getByLabel('Tipo do link').nth(1).selectOption('referencia');
    await lia.getByLabel('Link', { exact: true }).nth(1).fill('https://open.spotify.com/track/123456');
    await lia.getByLabel('Descrição do link').nth(1).fill('Referência de timbre');

    await lia.getByRole('button', { name: 'Salvar perfil' }).click();
    await lia.waitForURL(/\/perfil$/);
    await lia.getByText('Perfil salvo.').waitFor();

    assert.equal(await lia.getByRole('link', { name: /Adicione 1 link seu tocando/ }).count(), 0);
    const listaRefs = lia.getByRole('list', { name: 'Links de referências e gravações' });
    await listaRefs.waitFor();
    const linkYt = listaRefs.getByRole('link', { name: /Solo de guitarra ao vivo/ });
    const linkSp = listaRefs.getByRole('link', { name: /Referência de timbre/ });
    assert.match((await linkYt.textContent())!, /YouTube.*Gravação própria/);
    assert.match((await linkSp.textContent())!, /Spotify.*Referência/);
    assert.equal(await linkYt.getAttribute('rel'), 'noopener noreferrer nofollow');
    assert.ok((await linkYt.boundingBox())!.height >= 43.5);

    // 2. Compartilhar Ensaio no WhatsApp e adicionar Ensaio que se repete à agenda (Google Agenda + .ics).
    const beto = await pessoa();
    try {
      await beto.goto(base + '/entrar');
      await beto.locator('input[name=email]').fill('beto@exemplo.com');
      await beto.locator('input[name=senha]').fill('senha-segura');
      await beto.getByRole('button', { name: 'Entrar' }).click();
      await beto.getByRole('link', { name: /Meu perfil/ }).waitFor();

      await beto.goto(base + '/ensaios');
      if (!desktop) {
        await beto.getByRole('link', { name: /Pauta e detalhes/ }).first().click();
        await beto.waitForURL(/\/ensaios\?ensaio=\d+/);
        await beto.getByRole('button', { name: 'Ensaios', exact: true }).waitFor();
      }

      const menuEnsaio = beto.getByRole('button', { name: 'Mais ações de Ensaio de sexta' }).first();
      await menuEnsaio.waitFor();
      assert.ok((await menuEnsaio.boundingBox())!.height >= 43.5);

      // Compartilhar (pelo menu ⋯ -> folha com WhatsApp e copiar).
      await menuEnsaio.click();
      const itemCompartilhar = beto.getByRole('menuitem', { name: 'Compartilhar' });
      assert.ok((await itemCompartilhar.boundingBox())!.height >= 43.5);
      await itemCompartilhar.click();
      const folhaShare = beto.locator('dialog[open]');
      await folhaShare.getByRole('heading', { name: 'Compartilhar ensaio' }).waitFor();
      const linkWa = folhaShare.getByRole('link', { name: 'Abrir no WhatsApp' });
      const hrefWa = (await linkWa.getAttribute('href'))!;
      assert.match(hrefWa, /^https:\/\/wa\.me\/\?text=/);
      const textoWa = decodeURIComponent(hrefWa.replace(/^https:\/\/wa\.me\/\?text=/, ''));
      assert.match(textoWa, /Garagem do Beto/);
      assert.match(textoWa, /Ensaio de sexta/);
      assert.match(textoWa, /\/ensaios\?ensaio=\d+/);
      await folhaShare.getByRole('button', { name: 'Fechar' }).click();
      await folhaShare.waitFor({ state: 'detached' });

      // Agenda: link Google Agenda com RRULE semanal + download do .ics válido.
      await menuEnsaio.click();
      const itemAgenda = beto.getByRole('menuitem', { name: 'Agenda' });
      assert.ok((await itemAgenda.boundingBox())!.height >= 43.5);
      await itemAgenda.click();
      const folhaAgenda = beto.locator('dialog[open]');
      await folhaAgenda.getByRole('heading', { name: 'Adicionar à agenda' }).waitFor();
      const linkGoogle = folhaAgenda.getByRole('link', { name: 'Google Agenda' });
      const hrefGoogle = (await linkGoogle.getAttribute('href'))!;
      const uGoogle = new URL(hrefGoogle);
      assert.equal(uGoogle.origin + uGoogle.pathname, 'https://calendar.google.com/calendar/render');
      assert.equal(uGoogle.searchParams.get('action'), 'TEMPLATE');
      assert.equal(uGoogle.searchParams.get('recur'), 'RRULE:FREQ=WEEKLY');
      assert.match(uGoogle.searchParams.get('dates') ?? '', /^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/);
      assert.equal(await linkGoogle.getAttribute('rel'), 'noopener noreferrer');

      const esperaDownload = beto.waitForEvent('download');
      await folhaAgenda.getByRole('button', { name: 'Baixar .ics (Apple/Outlook)' }).click();
      const download = await esperaDownload;
      assert.match(download.suggestedFilename(), /^ensaio-\d+\.ics$/);
      const caminho = await download.path();
      assert.ok(caminho, 'arquivo .ics baixado deve ter caminho em disco');
      const conteudoIcs = readFileSync(caminho, 'utf8');
      assert.match(conteudoIcs, /BEGIN:VCALENDAR\r\n/);
      assert.match(conteudoIcs, /UID:ensaio-\d+@garage-rock\r\n/);
      assert.match(conteudoIcs, /RRULE:FREQ=WEEKLY\r\n/);
      assert.match(conteudoIcs, /SUMMARY:Garagem do Beto — Ensaio de sexta\r\n/);

      assert.deepEqual(erros, []);
    } finally {
      await beto.context().close();
    }
  });
}
