// Jornada E2E ponta a ponta do Painel da Escola (1366×800 desktop) integrado ao app do músico (390×844 celular).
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
import { chaveDoDia, FUSO_BRASILIA, partesDoInstante } from '../../shared/tempo.js';

const DIA = 86_400_000;

/** Retorna a próxima data útil (Seg–Sex) a partir de amanhã no fuso de Brasília, garantindo expediente aberto. */
function proximoDiaUtil(baseMs: number, puloDias = 1): string {
  let t = baseMs + puloDias * DIA;
  while (true) {
    const p = partesDoInstante(t, { fuso: FUSO_BRASILIA });
    if (p.diaSemana >= 1 && p.diaSemana <= 5) return chaveDoDia(t, { fuso: FUSO_BRASILIA });
    t += DIA;
  }
}

let servidor: ReturnType<typeof criarApp>['servidor'];
let db: Banco;
let base: string;
let navegador: Browser;
const erros: string[] = [];

async function abrirContexto(desktop: boolean): Promise<Page> {
  const ctx = await navegador.newContext(
    desktop
      ? { viewport: { width: 1366, height: 800 }, locale: 'pt-BR' }
      : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' }
  );
  ctx.setDefaultTimeout(12_000);
  const page = await ctx.newPage();
  page.on('pageerror', e => erros.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push(m.text());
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
  ({ servidor } = criarApp({ db, config, push }));
  await new Promise<void>(r => servidor.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
});

after(async () => {
  await navegador?.close();
  await new Promise<void>(r => servidor?.close(() => r()));
  await db?.fechar();
  assert.deepEqual(erros, [], 'sem erros inesperados de console/página');
});

test('jornada completa: /admin cria escola -> /escola configura sala e alunos -> reserva -> recusa + sugestão -> aceite 1-toque -> isolamento -18', async () => {
  const adminId = await cadastrarViaApi('admin.e2e@gr.com', 'Admin GR');
  await db.orm.update(usuarios).set({ papel: 'admin' }).where(eq(usuarios.id, adminId));
  await cadastrarViaApi('marina.e2e@escola.com', 'Marina Secretaria');

  const adminPage = await abrirContexto(true);
  const gestPage = await abrirContexto(true);
  const liaPage = await abrirContexto(false);
  const enzoPage = await abrirContexto(false);

  // 1. Admin abre submenu expansível Administração na NavBar -> Escolas (/admin?aba=escolas) e cria 2 escolas
  await entrarPelaTela(adminPage, 'admin.e2e@gr.com', 'senha-segura');
  await adminPage.waitForURL(u => !u.pathname.endsWith('/entrar'));
  const navAdmin = adminPage.getByRole('navigation', { name: 'Navegação administrativa' });
  const btnSubmenu = navAdmin.getByRole('button', { name: 'Administração' });
  await btnSubmenu.waitFor();
  await btnSubmenu.click();
  await navAdmin.getByRole('link', { name: 'Visão geral', exact: true }).waitFor();
  await navAdmin.getByRole('link', { name: 'Escolas', exact: true }).waitFor();
  await navAdmin.getByRole('link', { name: 'Painel das escolas', exact: true }).waitFor();
  await navAdmin.getByRole('link', { name: 'Contas', exact: true }).waitFor();
  await navAdmin.getByRole('link', { name: 'Saúde', exact: true }).waitFor();
  await adminPage.goto(base + '/perfil');
  await adminPage.getByRole('link', { name: /Editar perfil e instrumentos/ }).waitFor();
  assert.equal(await adminPage.getByRole('link', { name: 'Moderação', exact: true }).count(), 0);

  await btnSubmenu.click();
  await navAdmin.getByRole('link', { name: 'Escolas', exact: true }).click();
  await adminPage.waitForURL(u => u.pathname === '/admin' && u.searchParams.get('aba') === 'escolas');
  await adminPage.getByLabel('Nome da escola').fill('Escola Acorde Brasília');
  await adminPage.getByLabel('Endereço (opcional)').fill('SCLN 206, Bloco B');
  await adminPage.getByLabel(/E-mail do primeiro Gestor/).fill('marina.e2e@escola.com');
  await adminPage.getByRole('button', { name: 'Criar escola' }).click();
  await adminPage.getByText('Escola Acorde Brasília').first().waitFor();

  // Cria uma 2ª escola para validar filtro multi-escola do Admin em /escola
  await adminPage.getByLabel('Nome da escola').fill('Instituto Ritmo Sul');
  await adminPage.getByLabel('Endereço (opcional)').fill('CLS 105');
  await adminPage.getByLabel(/E-mail do primeiro Gestor/).fill('');
  await adminPage.getByRole('button', { name: 'Criar escola' }).click();
  await adminPage.getByText('Instituto Ritmo Sul').first().waitFor();

  // Admin abre Painel das escolas pela NavBar, cria sala escolhendo Escola destino (2 filtradas) e filtra para 1 escola
  await navAdmin.getByRole('link', { name: 'Painel das escolas' }).click();
  await adminPage.waitForURL(u => u.pathname === '/escola');
  const btnFiltroEscolas = adminPage.getByRole('button', { name: /Filtrar escolas:/ });
  await btnFiltroEscolas.waitFor();
  assert.match((await btnFiltroEscolas.textContent())!, /Todas as escolas \(2\)/);

  // Com 2 escolas filtradas, modal Nova sala exige escolher Escola destino (cria sala no Instituto Ritmo Sul)
  await adminPage.getByRole('button', { name: /Salas/ }).click();
  await adminPage.getByRole('button', { name: 'Nova sala' }).click();
  await adminPage.getByLabel('Escola destino').selectOption({ label: 'Instituto Ritmo Sul' });
  await adminPage.getByLabel('Nome da sala').fill('Estúdio Sul 1');
  await adminPage.getByRole('button', { name: 'Criar sala' }).click();
  await adminPage.getByText('Estúdio Sul 1').first().waitFor();

  await btnFiltroEscolas.click();
  await adminPage.getByRole('group', { name: 'Selecionar escolas' }).getByRole('button', { name: 'Filtrar só Escola Acorde Brasília' }).click();
  await adminPage.getByRole('button', { name: 'Filtrar escolas: Escola Acorde Brasília' }).waitFor();
  await adminPage.getByText('Estúdio Sul 1').waitFor({ state: 'detached' });

  // Valida folha compacta de Gestão no celular (390×844) para Admin
  const adminMob = await abrirContexto(false);
  await entrarPelaTela(adminMob, 'admin.e2e@gr.com', 'senha-segura');
  await adminMob.waitForURL(u => !u.pathname.endsWith('/entrar'));
  await adminMob.getByRole('button', { name: 'Gestão' }).click();
  const folhaGestao = adminMob.locator('dialog[open]');
  await folhaGestao.getByRole('link', { name: /^Visão geral/ }).waitFor();
  await folhaGestao.getByRole('link', { name: /^Escolas/ }).waitFor();
  await folhaGestao.getByRole('link', { name: /^Painel das escolas/ }).waitFor();
  await folhaGestao.getByRole('link', { name: /^Contas/ }).waitFor();
  await folhaGestao.getByRole('link', { name: /^Saúde/ }).waitFor();
  await adminMob.context().close();

  // 2. Gestora entra, vê apenas Painel da escola (sem submenu Administração) e abre /escola
  await entrarPelaTela(gestPage, 'marina.e2e@escola.com', 'senha-segura');
  await gestPage.waitForURL(u => !u.pathname.endsWith('/entrar'));
  const navGestora = gestPage.getByRole('navigation', { name: 'Navegação administrativa' });
  await navGestora.getByRole('link', { name: 'Painel da escola' }).waitFor();
  assert.equal(await navGestora.getByRole('button', { name: 'Administração' }).count(), 0);
  await navGestora.getByRole('link', { name: 'Painel da escola' }).click();
  await gestPage.waitForURL(u => u.pathname === '/escola');
  assert.equal(await gestPage.getByRole('button', { name: /Filtrar escolas/ }).count(), 0);
  await gestPage.getByRole('heading', { name: 'Bem-vinda ao Painel da Escola' }).waitFor();

  await gestPage.getByRole('button', { name: 'Cadastrar primeira sala' }).click();
  await gestPage.getByLabel('Nome da sala').fill('Sala 1 · Bateria & Amps');
  await gestPage.getByLabel('Equipamentos e regras').fill('Bateria Mapex e 2 amps');
  await gestPage.getByRole('button', { name: 'Criar sala' }).click();
  await gestPage.getByText('Sala 1 · Bateria & Amps').first().waitFor();

  // Vai para Salas e adiciona um bloqueio recorrente semanal (Segunda 19:00–21:00)
  await gestPage.getByRole('button', { name: /Salas/ }).click();
  await gestPage.getByRole('button', { name: 'Bloqueio', exact: true }).click();
  await gestPage.getByLabel('Motivo').fill('Aula de bateria');
  await gestPage.getByLabel('Início').fill('19:00');
  await gestPage.getByLabel('Fim').fill('21:00');
  await gestPage.getByRole('button', { name: 'Salvar bloqueio' }).click();
  await gestPage.getByText('Aula de bateria').waitFor();

  // 3. Gestora cadastra aluna 18+ (Lia) e aluno -18 (Enzo) em Alunos & Equipe
  await gestPage.getByRole('button', { name: /Alunos & Equipe/ }).click();
  await gestPage.getByRole('button', { name: 'Cadastrar aluno' }).click();
  await gestPage.getByLabel('Nome do aluno').fill('Lia Aluna');
  await gestPage.getByLabel('E-mail do aluno').fill('lia.e2e@escola.com');
  await gestPage.getByRole('button', { name: 'Cadastrar e gerar senha temporária' }).click();
  const senhaLia = (await gestPage.getByTestId('senha-temporaria-gerada').innerText()).trim();
  assert.match(senhaLia, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await gestPage.getByRole('button', { name: 'Fechar' }).last().click();

  // Cadastra Enzo (-18 com responsável + LGPD)
  await gestPage.getByRole('button', { name: 'Cadastrar aluno' }).click();
  await gestPage.getByRole('tab', { name: /Menor de 18/ }).click();
  await gestPage.getByLabel('Nome do aluno').fill('Enzo Juvenil');
  await gestPage.getByLabel('E-mail do aluno').fill('enzo.e2e@escola.com');
  await gestPage.getByLabel('Nome completo do responsável legal').fill('Cláudia Ferreira');
  await gestPage.getByLabel('Telefone ou e-mail do responsável').fill('(61) 99812-3401');
  await gestPage.getByLabel(/Confirmo que a escola possui autorização/).check();
  await gestPage.getByRole('button', { name: 'Cadastrar e gerar senha temporária' }).click();
  const senhaEnzo = (await gestPage.getByTestId('senha-temporaria-gerada').innerText()).trim();
  assert.match(senhaEnzo, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  await gestPage.getByRole('button', { name: 'Fechar' }).last().click();

  // 4. Lia (390×844 celular) entra com Senha temporária, define nova senha, cria banda fechada e pede Sala 1
  await entrarPelaTela(liaPage, 'lia.e2e@escola.com', senhaLia);
  await liaPage.waitForURL(u => u.pathname.endsWith('/nova-senha'));
  await liaPage.locator('input[name=senha]').fill('nova-senha-lia');
  await liaPage.locator('input[name=senha2]').fill('nova-senha-lia');
  await liaPage.getByRole('button', { name: 'Salvar senha' }).click();
  await liaPage.waitForURL(u => !u.pathname.endsWith('/nova-senha'));
  // Usuária comum não vê botão/seção administrativa na NavBar
  assert.equal(await liaPage.getByRole('button', { name: 'Gestão' }).count(), 0);
  assert.equal(await liaPage.getByRole('navigation', { name: 'Navegação administrativa' }).count(), 0);
  assert.equal(await liaPage.getByRole('link', { name: 'Painel da escola' }).count(), 0);

  // Cria banda fechada e agenda ensaio escolhendo Sala 1
  await liaPage.goto(base + '/publicar?modo=fechada');
  await liaPage.getByLabel(/Nome da banda/).fill('Trio Acorde');
  await liaPage.locator('.marcador', { hasText: /^Rock$/ }).click();
  await liaPage.getByRole('button', { name: 'Criar banda' }).click();
  await liaPage.getByRole('heading', { name: 'Chame a banda' }).waitFor();

  const dataPedido = proximoDiaUtil(Date.now(), 2);
  const dataSugestao = proximoDiaUtil(Date.now(), 4);

  await liaPage.goto(base + '/ensaios');
  await liaPage.getByRole('button', { name: /Agendar ensaio|Novo ensaio/i }).first().click();
  await liaPage.getByLabel('Data').fill(dataPedido);
  await liaPage.getByLabel('Horário').fill('15:00');
  await liaPage.getByLabel('Escolher sala da escola ou outro local').selectOption({ label: 'Sala 1 · Bateria & Amps · Escola Acorde Brasília' });
  // Repetir toda semana fica oculto ao escolher sala da escola
  assert.equal(await liaPage.getByText('Repetir toda semana').count(), 0);
  await liaPage.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await liaPage.getByText('Aguardando escola').first().waitFor();

  // 5. Gestora vê o pedido em Reservas, recusa com justificativa + 1 sugestão livre
  await gestPage.getByRole('button', { name: /Reservas/ }).click();
  await gestPage.getByText('Trio Acorde').first().waitFor();
  await gestPage.getByRole('button', { name: /Recusar \/ sugerir data/ }).click();
  await gestPage.getByRole('button', { name: 'Aula fixa no horário' }).click();
  await gestPage.getByLabel('Data da sugestão 1').fill(dataSugestao);
  await gestPage.getByLabel('Hora da sugestão 1').fill('16:00');
  await gestPage.getByRole('button', { name: 'Confirmar recusa e avisar banda' }).click();
  await gestPage.getByText('Nenhuma reserva neste filtro').waitFor();

  // 6. Lia vê "Sala recusada" + justificativa no celular e aceita a sugestão em 1 toque
  await liaPage.reload();
  await liaPage.getByText('Sala recusada').first().waitFor();
  await liaPage.getByText('Horário reservado para aula fixa da escola.').waitFor();
  await liaPage.getByRole('button', { name: /Aceitar/ }).first().click();
  await liaPage.getByText('Sala aprovada').first().waitFor();

  // 7. Gestora confere na Agenda semanal e nas métricas da Visão geral
  await gestPage.getByRole('button', { name: /Visão geral/ }).click();
  await gestPage.getByText('1 adultos · 1 juvenis (-18)').waitFor();

  // 8. Enzo (-18, celular) entra com Senha temporária, não vê Mural/Conversas e perde acesso ao ser desvinculado
  await entrarPelaTela(enzoPage, 'enzo.e2e@escola.com', senhaEnzo);
  await enzoPage.waitForURL(u => u.pathname.endsWith('/nova-senha'));
  await enzoPage.locator('input[name=senha]').fill('nova-senha-enzo');
  await enzoPage.locator('input[name=senha2]').fill('nova-senha-enzo');
  await enzoPage.getByRole('button', { name: 'Salvar senha' }).click();
  await enzoPage.waitForURL(u => !u.pathname.endsWith('/nova-senha'));
  await enzoPage.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Ensaios' }).waitFor();
  assert.equal(await enzoPage.getByRole('link', { name: 'Mural' }).count(), 0);
  assert.equal(await enzoPage.getByRole('link', { name: 'Conversas' }).count(), 0);
  assert.equal(await enzoPage.getByRole('button', { name: 'Gestão' }).count(), 0);
  assert.equal(await enzoPage.getByRole('navigation', { name: 'Navegação administrativa' }).count(), 0);

  const statusMuralEnzo = await enzoPage.evaluate(async () => {
    const r = await fetch('/api/anuncios');
    return r.status;
  });
  assert.equal(statusMuralEnzo, 403);

  // Gestora desvincula Enzo → sessão do Enzo cai na hora
  await gestPage.getByRole('button', { name: /Alunos & Equipe/ }).click();
  const linhaEnzo = gestPage.locator('tr', { hasText: 'Enzo Juvenil' });
  await linhaEnzo.getByRole('button', { name: 'Desvincular' }).click();
  await gestPage.getByRole('button', { name: 'Desvincular aluno' }).click();
  await linhaEnzo.waitFor({ state: 'detached' });

  const sessaoEnzoDepois = await enzoPage.evaluate(async () => {
    const r = await fetch('/api/sessao');
    return (await r.json()).usuario;
  });
  assert.equal(sessaoEnzoDepois, null);
});
