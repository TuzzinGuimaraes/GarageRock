// Jornadas da spec pela interface, com duas pessoas em navegadores separados (largura de celular).
// Requer um Chromium: CHROMIUM_PATH=/caminho/do/chrome npm run test:e2e
// (ou `npx playwright-core install chromium`).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { abrirPglite } from '../../server/db.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';

let servidor, base, db, navegador, lia, rui, admin;
const erros = [];
const enviados = [];

async function pessoa() {
  const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' });
  contexto.setDefaultTimeout(10_000);
  const pagina = await contexto.newPage();
  pagina.on('pageerror', e => erros.push(String(e)));
  pagina.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push(m.text()); });
  pagina.on('dialog', d => d.accept());
  return pagina;
}

async function cadastrar(p, { email, nome, instrumentos }) {
  await p.goto(base + '/cadastro');
  await p.getByLabel('E-mail', { exact: true }).fill(email);
  await p.getByLabel('Confirme o e-mail').fill(email);
  await p.getByLabel('Senha').fill('senha-segura');
  await p.getByLabel('Nome de exibição').fill(nome);
  for (const i of instrumentos) await p.locator('.marcador', { hasText: new RegExp(`^${i}$`) }).click();
  await p.getByRole('button', { name: 'Criar conta' }).click();
  await p.locator('[role=alert]', { hasText: /18 anos/ }).waitFor(); // sem declarar 18+ não cria conta
  await p.getByLabel('Declaro que tenho 18 anos ou mais.').check();
  await p.getByRole('button', { name: 'Criar conta' }).click();
  const codigo = (await p.locator('.codigo').textContent()).trim();
  assert.match(codigo, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  await p.getByLabel('Guardei meu código de recuperação').check();
  await p.getByRole('button', { name: 'Continuar' }).click();
  return codigo;
}

before(async () => {
  db = await abrirPglite();
  const push = criarPush({ db, agora: Date.now, chaves: { publicKey: 'BAAA', privateKey: 'x' }, assunto: 'mailto:t@t', enviar: async (s, c) => { enviados.push(JSON.parse(c)); } });
  const config = { ...lerConfig({}), emailSuporte: 'suporte@exemplo.com' };
  ({ servidor } = criarApp({ db, config, push }));
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${servidor.address().port}`;
  navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  [lia, rui, admin] = [await pessoa(), await pessoa(), await pessoa()];
});
after(async () => { await navegador?.close(); servidor?.close(); await db?.fechar(); });

let codigoRui;

test('Lia cria conta e publica Procuro músico com duas vagas', async () => {
  await lia.goto(base + '/');
  await lia.getByText('Nenhum anúncio com esses filtros').waitFor();
  await cadastrar(lia, { email: 'lia@exemplo.com', nome: 'Lia', instrumentos: ['Guitarra'] });
  await lia.goto(base + '/publicar');
  await lia.getByLabel('Título').fill('Trio de garagem');
  await lia.getByLabel('Cidade de referência').fill('Recife');
  await lia.getByLabel('Bairro ou região').fill('Boa Vista');
  await lia.locator('.lista-editavel select').first().selectOption('Voz');
  await lia.getByRole('button', { name: '+ Adicionar vaga' }).click();
  await lia.locator('.lista-editavel select').nth(1).selectOption('Bateria');
  await lia.getByRole('button', { name: '+ Adicionar integrante' }).click();
  await lia.locator('.lista-editavel').nth(1).locator('select').selectOption('Guitarra');
  await lia.getByLabel('Nome do integrante').fill('Lia');
  await lia.locator('.marcador', { hasText: /^Rock$/ }).click();
  await lia.getByLabel('O que querem tocar').fill('Já temos guitarra e queremos compor músicas próprias.');
  await lia.getByLabel('Objetivo').fill('Repertório autoral');
  await lia.getByLabel('Frequência pretendida').fill('Semanal');
  await lia.getByRole('button', { name: 'Publicar anúncio' }).click();
  await lia.getByRole('heading', { name: 'Meu anúncio' }).waitFor();
  assert.match(await lia.locator('.situacao').textContent(), /No mural/);
});

test('Rui encontra a vaga no mural e demonstra interesse sem escrever', async () => {
  codigoRui = await cadastrar(rui, { email: 'rui@exemplo.com', nome: 'Rui', instrumentos: ['Voz', 'Bateria'] });
  await rui.goto(base + '/');
  await rui.getByLabel('Cidade de referência').selectOption('Recife');
  await rui.getByLabel('Instrumento').selectOption('Voz');
  await rui.getByRole('link', { name: /Trio de garagem/ }).click();
  await rui.getByRole('heading', { name: 'Trio de garagem' }).waitFor();
  await rui.getByText('Publicado por Lia').waitFor();
  await rui.getByRole('button', { name: /Tenho interesse/ }).click();
  const folha = rui.locator('dialog[open]');
  await folha.getByLabel('Voz').check();
  await folha.getByLabel('Bateria').check();
  await folha.getByText('Lia vai ver seu perfil:').waitFor();
  await folha.getByRole('button', { name: 'Avisar Lia' }).click();
  await rui.getByText(/Interesse enviado: Voz e Bateria/).waitFor();
});

test('Lia vê o aviso de interesse (sem mensagem), abre o perfil do candidato e escreve primeiro', async () => {
  await lia.goto(base + '/avisos');
  const aviso = lia.locator('.aviso.interesse').first();
  assert.match(await aviso.textContent(), /Interesse sem mensagem.*Rui.*Voz, Bateria/s);
  assert.equal(await lia.locator('.aviso.mensagem').count(), 0);
  await aviso.getByRole('link', { name: 'Ver perfil' }).click();
  await lia.getByRole('heading', { name: 'Rui' }).waitFor();
  await lia.getByRole('link', { name: 'Conversar' }).click();
  await lia.getByRole('heading', { name: 'Rui' }).waitFor();
  assert.match(await lia.locator('.faixa').textContent(), /Interesse de Rui: Voz e Bateria/);
  await lia.getByLabel('Mensagem para Rui').fill('Oi Rui! Topa um ensaio?');
  await lia.getByRole('button', { name: 'Enviar' }).click();
  await lia.locator('.mensagens li.minha', { hasText: 'Topa um ensaio' }).waitFor();
});

test('Rui recebe aviso de mensagem distinto e responde na mesma conversa', async () => {
  await rui.goto(base + '/avisos');
  assert.match(await rui.locator('.aviso.mensagem').first().textContent(), /Mensagem.*Lia.*Topa um ensaio/s);
  assert.equal(await rui.locator('.aviso.interesse').count(), 0);
  await rui.locator('.aviso.mensagem').first().click();
  await rui.getByLabel('Mensagem para Lia').fill('Topo! Sábado?');
  await rui.getByRole('button', { name: 'Enviar' }).click();
  await rui.locator('.mensagens li.minha', { hasText: 'Topo!' }).waitFor();
  await lia.goto(base + '/conversas');
  assert.equal(await lia.locator('.conversa-item').count(), 1, 'uma conversa por anúncio e par');
});

test('Lia fecha as duas vagas: sai do mural; reabre uma: volta sem reativar interesse', async () => {
  await lia.goto(base + '/meus-anuncios');
  await lia.getByRole('link', { name: /Trio de garagem/ }).click();
  await lia.getByRole('button', { name: 'Fechar vaga de Voz' }).click();
  await lia.getByRole('button', { name: 'Reabrir vaga de Voz' }).waitFor();
  await lia.getByRole('button', { name: 'Fechar vaga de Bateria' }).click();
  await lia.getByRole('button', { name: 'Reabrir vaga de Bateria' }).waitFor();
  assert.match(await lia.locator('.situacao').textContent(), /Fora do mural/);
  await rui.goto(base + '/');
  await rui.getByText(/anúncio/).first().waitFor();
  assert.equal(await rui.getByRole('link', { name: /Trio de garagem/ }).count(), 0);
  await rui.goto(base + '/conversas');
  assert.equal(await rui.locator('.conversa-item').count(), 1, 'a conversa continua');
  await lia.getByRole('button', { name: 'Reabrir vaga de Voz' }).click();
  await lia.getByRole('button', { name: 'Fechar vaga de Voz' }).waitFor();
  assert.match(await lia.locator('.situacao').textContent(), /No mural/);
  assert.match(await lia.locator('.casa.vaga').first().textContent(), /Nenhum interessado/);
  await lia.getByRole('button', { name: 'Pausar anúncio inteiro' }).click();
  await lia.getByRole('button', { name: 'Retomar anúncio' }).click();
  await lia.getByRole('button', { name: 'Pausar anúncio inteiro' }).waitFor();
  assert.equal(await lia.getByRole('button', { name: 'Reabrir vaga de Bateria' }).count(), 1, 'retomar não reabre vagas');
});

test('denúncia de mensagem chega à moderação; admin recupera o acesso de Rui', async () => {
  await lia.goto(base + '/conversas');
  await lia.locator('.conversa-item').first().click();
  await lia.locator('.mensagens li', { hasText: 'Topo!' }).getByRole('button', { name: 'Denunciar' }).click();
  const folha = lia.locator('dialog[open]');
  await folha.getByLabel('Assédio ou ofensa').check();
  await folha.getByRole('button', { name: 'Enviar denúncia' }).click();
  await lia.getByText('Denúncia enviada').waitFor();

  await cadastrar(admin, { email: 'resp@exemplo.com', nome: 'Responsável', instrumentos: ['Outro'] });
  await admin.goto(base + '/admin');
  assert.match(await admin.locator('main').textContent(), /Área restrita/, 'sem papel de admin, nada aparece');
  await db.executar("UPDATE usuarios SET papel = 'admin' WHERE email = 'resp@exemplo.com'");
  await admin.reload();
  await admin.getByText('Mensagem de Rui').waitFor();
  assert.match(await admin.locator('main').textContent(), /Topo! Sábado\?/);
  assert.doesNotMatch(await admin.locator('main').textContent(), /Topa um ensaio/, 'sem contexto não anexado');

  await admin.getByLabel('E-mail da conta').fill('rui@exemplo.com');
  await admin.getByLabel('Código de recuperação').fill(codigoRui);
  await admin.getByRole('button', { name: 'Gerar senha temporária' }).click();
  const temporaria = (await admin.locator('.alerta .codigo').textContent()).trim();

  await rui.goto(base + '/conversas');
  await rui.getByRole('heading', { name: 'Entrar' }).waitFor();
  await rui.getByLabel('E-mail').fill('rui@exemplo.com');
  await rui.getByLabel('Senha').fill(temporaria);
  await rui.getByRole('button', { name: 'Entrar' }).click();
  await rui.getByRole('heading', { name: 'Defina uma nova senha' }).waitFor();
  await rui.goto(base + '/conversas');
  await rui.getByRole('heading', { name: 'Defina uma nova senha' }).waitFor();
  await rui.getByLabel('Nova senha', { exact: true }).fill('outra-senha-123');
  await rui.getByLabel('Repita a nova senha').fill('outra-senha-123');
  await rui.getByRole('button', { name: 'Definir nova senha' }).click();
  assert.notEqual((await rui.locator('.codigo').textContent()).trim(), codigoRui);
});

test('páginas públicas: Perdi o acesso e Instalar; sem erros de script', async () => {
  const p = await pessoa();
  await p.goto(base + '/perdi-acesso');
  await p.getByRole('link', { name: 'suporte@exemplo.com' }).waitFor();
  await p.goto(base + '/instalar');
  await p.getByText('Adicionar à Tela de Início').waitFor();
  const manifesto = await (await fetch(base + '/manifest.webmanifest')).json();
  assert.equal(manifesto.display, 'standalone');
  assert.deepEqual(erros, []);
});
