// Jornada E2E do Repertório leve da Banda e ponte 1-toque com a Pauta do Ensaio.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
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

test('Líder cadastra repertório com Cifra Club/YouTube, Integrante adiciona música, leva para a Pauta do Ensaio e só pode remover a própria', async () => {
  await cadastrarViaApi('lider.rep@gr.com', 'Líder Repertório');
  await cadastrarViaApi('integrante.rep@gr.com', 'Integrante Baixo');

  // 1. Líder entra, cria banda e gera link de convite via API autenticada no navegador
  const liderPage = await abrirContexto(true);
  await entrarPelaTela(liderPage, 'lider.rep@gr.com', 'senha-segura');
  const { bandaId, tokenConvite } = await liderPage.evaluate(async () => {
    const rBanda = await fetch('/api/anuncios', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        titulo: 'Banda Repertório Teste',
        estilos: ['Rock'],
        descricao: 'Banda criada para validar repertório leve e pauta do ensaio.',
        objetivo: 'Tocar ao vivo',
        frequencia: 'Semanal',
        horarios: 'Sábado à tarde',
        vagas: ['Baixo']
      })
    });
    const banda = await rBanda.json();
    const rLink = await fetch(`/api/anuncios/${banda.id}/convite-banda`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    });
    if (!rLink.ok) throw new Error(`falhou gerar link (${rLink.status})`);
    const link = await rLink.json();
    return { bandaId: banda.id as number, tokenConvite: link.token as string };
  });

  // 2. Líder abre gestão da banda -> aba Repertório e cadastra 2 músicas
  await liderPage.goto(`${base}/meus-anuncios/${bandaId}`);
  await liderPage.getByRole('tab', { name: 'Repertório' }).click();
  await liderPage.getByText('Nenhuma música no repertório').waitFor();

  await liderPage.getByRole('button', { name: 'Adicionar primeira música' }).click();
  const dlg1 = liderPage.getByRole('dialog', { name: 'Nova música no repertório' });
  await dlg1.getByLabel('Nome da música').fill('Tempo Perdido');
  await dlg1.getByLabel('Artista (opcional)').fill('Legião Urbana');
  await dlg1.getByRole('button', { name: 'Ensaiando' }).click();
  await dlg1.getByLabel('Tom ou observação (opcional)').fill('Em · virada na intro');
  await dlg1.getByLabel('URL do link 1').fill('https://www.cifraclub.com.br/legiao-urbana/tempo-perdido/');
  await dlg1.getByLabel('Descrição do link 1').fill('Cifra');
  await dlg1.getByRole('button', { name: '+ 2º link' }).click();
  await dlg1.getByLabel('URL do link 2').fill('https://youtu.be/abc123');
  await dlg1.getByLabel('Descrição do link 2').fill('Ao vivo');
  await dlg1.getByRole('button', { name: 'Adicionar música' }).click();

  await liderPage.getByText('Tempo Perdido', { exact: true }).waitFor();
  await liderPage.getByRole('link', { name: 'Cifra Club: Cifra' }).waitFor();
  await liderPage.getByRole('link', { name: 'YouTube: Ao vivo' }).waitFor();

  // Segunda música (Pronta)
  await liderPage.getByRole('button', { name: 'Adicionar música' }).click();
  const dlg2 = liderPage.getByRole('dialog', { name: 'Nova música no repertório' });
  await dlg2.getByLabel('Nome da música').fill('Come As You Are');
  await dlg2.getByLabel('Artista (opcional)').fill('Nirvana');
  await dlg2.getByRole('button', { name: 'Pronta' }).click();
  await dlg2.getByRole('button', { name: 'Adicionar música' }).click();

  await liderPage.getByText('Repertório (2)').waitFor();
  await liderPage.getByText('1 pronta(s) · 1 ensaiando · 0 para tirar').waitFor();

  // Troca rápida de status no menu da música
  await liderPage.getByRole('button', { name: 'Ações para Tempo Perdido' }).click();
  await liderPage.getByRole('menuitem', { name: 'Marcar como Pronta' }).click();
  await liderPage.getByText('2 pronta(s) · 0 ensaiando · 0 para tirar').waitFor();
  await liderPage.context().close();

  // 3. Integrante entra no mobile (390px), vincula-se à banda, adiciona própria música e cria ensaio
  const intPage = await abrirContexto(false);
  await entrarPelaTela(intPage, 'integrante.rep@gr.com', 'senha-segura');
  await intPage.evaluate(async ({ token, idBanda }) => {
    const rEntrar = await fetch(`/api/convite-banda/${token}/entrar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ instrumento: 'Baixo' })
    });
    if (!rEntrar.ok) throw new Error(`falhou entrar na banda (${rEntrar.status}): ${await rEntrar.text()}`);
    const dataInicio = Date.now() + 24 * 3600 * 1000;
    const rEnsaio = await fetch('/api/ensaios', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        anuncioId: idBanda,
        titulo: 'Ensaio do Setlist',
        dataInicio,
        duracaoMin: 120,
        localTexto: 'Estúdio 404'
      })
    });
    if (!rEnsaio.ok) throw new Error(`falhou agendar ensaio (${rEnsaio.status}): ${await rEnsaio.text()}`);
  }, { token: tokenConvite, idBanda: bandaId });

  // Integrante abre /meus-anuncios/:id -> aba Repertório
  await intPage.goto(`${base}/meus-anuncios/${bandaId}`);
  await intPage.getByRole('tab', { name: 'Repertório' }).click();
  await intPage.getByText('Tempo Perdido', { exact: true }).waitFor();

  await intPage.getByRole('button', { name: 'Adicionar música' }).click();
  const dlgInt = intPage.getByRole('dialog', { name: 'Nova música no repertório' });
  await dlgInt.getByLabel('Nome da música').fill('Eduardo e Mônica');
  await dlgInt.getByLabel('Artista (opcional)').fill('Legião Urbana');
  await dlgInt.getByRole('button', { name: 'Adicionar música' }).click();
  await intPage.getByText('Eduardo e Mônica', { exact: true }).waitFor();

  // Integrante não vê opção de remover música do Líder, mas consegue levar pro próximo ensaio
  await intPage.getByRole('button', { name: 'Ações para Tempo Perdido' }).click();
  await intPage.getByRole('menuitem', { name: 'Levar pro próximo ensaio' }).waitFor();
  assert.equal(await intPage.getByRole('menuitem', { name: 'Remover música' }).count(), 0);
  await intPage.getByRole('menuitem', { name: 'Levar pro próximo ensaio' }).click();
  await intPage.getByText('Música levada para a pauta do próximo ensaio.').waitFor();

  // Integrante consegue remover a própria música
  await intPage.getByRole('button', { name: 'Ações para Eduardo e Mônica' }).click();
  await intPage.getByRole('menuitem', { name: 'Remover música' }).click();
  await intPage.getByRole('dialog', { name: 'Remover "Eduardo e Mônica"?' }).getByRole('button', { name: 'Remover música' }).click();
  await intPage.getByText('Repertório (2)').waitFor();

  // 4. Na Pauta do Ensaio: "Tempo Perdido" já chegou com tom + links inline, e escolhemos "Come As You Are" via "Do repertório"
  await intPage.goto(`${base}/ensaios`);
  await intPage.getByRole('link', { name: /Ensaio do Setlist/ }).click();
  await intPage.getByText('Tempo Perdido — Legião Urbana').waitFor();
  await intPage.getByText('Em · virada na intro').waitFor();
  await intPage.getByRole('link', { name: 'Cifra Club: Cifra' }).waitFor();
  await intPage.getByRole('link', { name: 'YouTube: Ao vivo' }).waitFor();

  await intPage.getByRole('button', { name: 'Do repertório' }).click();
  const dlgPauta = intPage.getByRole('dialog', { name: 'Adicionar do repertório' });
  await dlgPauta.getByRole('button', { name: /Come As You Are/ }).click();
  await intPage.keyboard.press('Escape');
  await intPage.getByText('Come As You Are — Nirvana').waitFor();
  await intPage.context().close();

  // 5. Líder remove uma música do repertório
  const liderPage2 = await abrirContexto(true);
  await entrarPelaTela(liderPage2, 'lider.rep@gr.com', 'senha-segura');
  await liderPage2.goto(`${base}/meus-anuncios/${bandaId}?aba=repertorio`);
  await liderPage2.getByRole('button', { name: 'Ações para Come As You Are' }).click();
  await liderPage2.getByRole('menuitem', { name: 'Remover música' }).click();
  await liderPage2.getByRole('dialog', { name: 'Remover "Come As You Are"?' }).getByRole('button', { name: 'Remover música' }).click();
  await liderPage2.getByText('Repertório (1)').waitFor();
  await liderPage2.context().close();
});
