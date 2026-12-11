// Observabilidade: gravação em erros_app, agrupamento por assinatura, zero PII,
// captura em push/segundo plano, limpeza >30 dias na rotina e resiliência quando o banco falha.
process.env.TZ = 'UTC';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desc } from 'drizzle-orm';
import { errosApp } from '../../server/db/schema.js';
import { criarObservabilidade, formatarListaErros } from '../../server/dominio/observabilidade.js';
import { iniciar, novaConta, publicar, anuncioMusico, DIA } from './apoio.js';

const SEGREDO = 'segredo-rotina-obs';

test('agrupa erros iguais por assinatura, sanitiza PII/segredos e limpa registros com mais de 30 dias na rotina', async () => {
  const logs: string[] = [];
  const app = await iniciar({
    env: { ROTINA_SEGREDO: SEGREDO },
    logar: (...args) => logs.push(args.map(String).join(' '))
  });
  try {
    const obs = app.servicos.observabilidade;
    await obs.registrar({
      origem: 'servidor',
      requestId: 'req-a',
      rota: '/api/anuncios/12?token=secreto',
      metodo: 'POST',
      status: 500,
      erro: new Error('Falha para lia@exemplo.com com Bearer xyz987 senha=supersecreta')
    });
    app.relogio.t += 60_000;
    await obs.registrar({
      origem: 'servidor',
      requestId: 'req-b',
      rota: '/api/anuncios/99',
      metodo: 'POST',
      status: 500,
      erro: new Error('Falha para rui@exemplo.com com Bearer abc123 senha=outrasenha')
    });

    const linhas = await obs.listarRecentes(10);
    assert.equal(linhas.length, 1, 'erros equivalentes devem agrupar numa linha');
    assert.equal(linhas[0].ocorrencias, 2);
    assert.equal(linhas[0].requestId, 'req-b');
    assert.equal(linhas[0].rota, '/api/anuncios/:id');
    assert.ok(!linhas[0].mensagem.includes('lia@exemplo.com'));
    assert.ok(!linhas[0].mensagem.includes('rui@exemplo.com'));
    assert.ok(!linhas[0].mensagem.includes('supersecreta'));
    assert.ok(!linhas[0].mensagem.includes('xyz987'));
    assert.ok(logs.length >= 2);
    const jsonLog = JSON.parse(logs[0]);
    assert.equal(jsonLog.nivel, 'erro');
    assert.equal(jsonLog.requestId, 'req-a');

    // Formatação do CLI funciona com os registros reais do banco.
    const saidaCli = formatarListaErros(linhas);
    assert.match(saidaCli, /\[servidor\]/);
    assert.match(saidaCli, /2x/);

    // 29 dias depois ainda mantém; 31 dias depois a rotina remove.
    app.relogio.t += 29 * DIA;
    const r1 = await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: `Bearer ${SEGREDO}` } });
    assert.equal(r1.status, 200);
    assert.equal(((await r1.json()) as { errosLimpos: number }).errosLimpos, 0);
    assert.equal((await obs.listarRecentes(10)).length, 1);

    app.relogio.t += 2 * DIA;
    const r2 = await fetch(app.base + '/api/rotina', { method: 'POST', headers: { authorization: `Bearer ${SEGREDO}` } });
    assert.equal(r2.status, 200);
    assert.equal(((await r2.json()) as { errosLimpos: number }).errosLimpos, 1);
    assert.equal((await obs.listarRecentes(10)).length, 0);
  } finally {
    await app.fechar();
  }
});

test('falha real de Web Push (500) grava em erros_app; assinatura expirada (410) não gera erro', async () => {
  let codigoFalha = 500;
  const app = await iniciar({
    logar: () => {},
    enviarPush: () => Promise.reject(Object.assign(new Error(`Falha ${codigoFalha}`), { statusCode: codigoFalha }))
  });
  try {
    const lia = await novaConta(app, { nome: 'Lia', instrumentos: ['Guitarra'] });
    const rui = await novaConta(app, { nome: 'Rui', instrumentos: ['Voz'] });
    await lia.post('/api/push/assinatura', { endpoint: 'https://push.exemplo/lia-1', keys: { p256dh: 'p', auth: 'a' } });
    const banda = await publicar(lia, anuncioMusico());

    // 500 no serviço de push gera registro com origem 'push'.
    codigoFalha = 500;
    await rui.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[0].id] });
    await app.aguardarPush();

    const apos500 = await app.db.orm.select().from(errosApp).orderBy(desc(errosApp.ultimoEm));
    assert.equal(apos500.length, 1);
    assert.equal(apos500[0].origem, 'push');

    // 410 (assinatura expirada) remove assinatura sem registrar erro novo.
    codigoFalha = 410;
    const bia = await novaConta(app, { nome: 'Bia', instrumentos: ['Bateria'] });
    await bia.post(`/api/anuncios/${banda.id}/interesse`, { vagas: [banda.vagasAbertas[1].id] });
    await app.aguardarPush();

    const apos410 = await app.db.orm.select().from(errosApp);
    assert.equal(apos410.length, 1);
    assert.equal(apos410[0].ocorrencias, 1);
  } finally {
    await app.fechar();
  }
});

test('falha ao persistir em erros_app (banco fechado) não lança exceção nem entra em recursão', async () => {
  const logs: string[] = [];
  const app = await iniciar({ logar: (...args) => logs.push(args.map(String).join(' ')) });
  const obs = criarObservabilidade({
    db: app.db,
    agora: () => app.relogio.t,
    logar: (...args) => logs.push(args.map(String).join(' '))
  });
  await app.fechar();

  // Mesmo com banco fechado, registrar não rejeita.
  await obs.registrar({ origem: 'servidor', rota: '/api/teste', metodo: 'GET', status: 500, erro: new Error('Quebrou') });
  assert.ok(logs.some(l => l.includes('Quebrou')));
});

test('erro 500 em rota HTTP grava em erros_app com o mesmo X-Request-Id da resposta', async () => {
  const app = await iniciar({ logar: () => {} });
  try {
    // Remove tabela anuncios para provocar erro 500 real em GET /api/anuncios enquanto erros_app segue íntegra.
    await app.db.executarSqlBruto('DROP TABLE anuncios CASCADE');
    const r = await app.cliente().get('/api/anuncios');
    assert.equal(r.status, 500);
    const reqId = r.headers.get('x-request-id');
    assert.ok(reqId);

    const linhas = await app.servicos.observabilidade.listarRecentes(5);
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].origem, 'servidor');
    assert.equal(linhas[0].requestId, reqId);
    assert.equal(linhas[0].rota, '/api/anuncios');
    assert.equal(linhas[0].metodo, 'GET');
    assert.equal(linhas[0].status, 500);
  } finally {
    await app.fechar();
  }
});

test('webhook de alerta dispara no 1º erro, respeita cooldown de 15 min, reenvia após 15 min e não quebra se falhar', async () => {
  const logs: string[] = [];
  let falharWebhook = false;
  const enviados: { url: string; headers: Record<string, string>; corpo: string }[] = [];
  const app = await iniciar({
    env: { ALERTA_WEBHOOK_URL: 'https://discord.com/api/webhooks/123/abc' },
    logar: (...args) => logs.push(args.map(String).join(' ')),
    enviarAlerta: envio => {
      if (falharWebhook) return Promise.reject(new Error('discord indisponivel'));
      enviados.push(envio);
      return Promise.resolve();
    }
  });
  try {
    const obs = app.servicos.observabilidade;

    // 1º erro dispara alerta.
    await obs.registrar({ origem: 'servidor', rota: '/api/ensaios', metodo: 'POST', status: 500, erro: new Error('Falha X') });
    await app.aguardarPush();
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0].url, 'https://discord.com/api/webhooks/123/abc');
    assert.match(JSON.parse(enviados[0].corpo).content, /Falha X/);

    // 5 min depois: mesmo erro fica em cooldown (não dispara).
    app.relogio.t += 5 * 60_000;
    await obs.registrar({ origem: 'servidor', rota: '/api/ensaios', metodo: 'POST', status: 500, erro: new Error('Falha X') });
    await app.aguardarPush();
    assert.equal(enviados.length, 1);

    // Erro com assinatura diferente dispara mesmo durante cooldown do anterior.
    await obs.registrar({ origem: 'push', rota: '', mensagem: 'Falha Y' });
    await app.aguardarPush();
    assert.equal(enviados.length, 2);

    // 11 min depois (total 16 min desde o 1º alerta de Falha X): dispara de novo.
    app.relogio.t += 11 * 60_000;
    await obs.registrar({ origem: 'servidor', rota: '/api/ensaios', metodo: 'POST', status: 500, erro: new Error('Falha X') });
    await app.aguardarPush();
    assert.equal(enviados.length, 3);

    // Se o webhook falhar, apenas loga e não cria novo erro em erros_app nem lança exceção.
    falharWebhook = true;
    await obs.registrar({ origem: 'rotina', rota: '/api/rotina', mensagem: 'Falha Z' });
    await app.aguardarPush();
    assert.ok(logs.some(l => l.includes('discord indisponivel')));
    const todos = await obs.listarRecentes(10);
    assert.equal(todos.some(e => e.mensagem.includes('discord indisponivel')), false);
  } finally {
    await app.fechar();
  }
});

test('sem ALERTA_WEBHOOK_URL configurado nenhum disparo externo é feito', async () => {
  let chamou = 0;
  const app = await iniciar({
    logar: () => {},
    enviarAlerta: () => { chamou++; return Promise.resolve(); }
  });
  try {
    await app.servicos.observabilidade.registrar({ origem: 'servidor', rota: '/api/x', mensagem: 'Silencioso' });
    await app.aguardarPush();
    assert.equal(chamou, 0);
  } finally {
    await app.fechar();
  }
});

test('POST /api/erros-cliente valida corpo, grava com origem cliente e respeita limite de tentativas', async () => {
  const app = await iniciar({ logar: () => {}, limites: { erroCliente: 2 } });
  try {
    const visitante = app.cliente();
    // Corpo vazio / mensagem vazia é recusado com 400.
    assert.equal((await visitante.post('/api/erros-cliente', { mensagem: '   ' })).status, 400);

    // 1º relato do visitante passa (202) e grava com origem 'cliente'.
    const r1 = await visitante.post('/api/erros-cliente', {
      mensagem: 'Cannot read properties of undefined',
      pilha: 'TypeError: Cannot read...\n  at MuralPage',
      rota: '/mural?regiao=Asa%20Norte'
    });
    assert.equal(r1.status, 202);
    assert.deepEqual(r1.dados, { ok: true });

    // Conta autenticada tem cota própria (não divide com o visitante no mesmo IP) e grava usuarioId.
    const lia = await novaConta(app, { nome: 'Lia' });
    const r2 = await lia.post('/api/erros-cliente', { mensagem: 'Crash na tela da banda', rota: '/meus-anuncios/12' });
    assert.equal(r2.status, 202);

    // Visitante já usou 2 tentativas no IP (o 400 também conta antes da validação): próxima bate em 429.
    const r3 = await visitante.post('/api/erros-cliente', { mensagem: 'Outro erro', rota: '/mural' });
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers.get('retry-after')) >= 1);

    const linhas = await app.servicos.observabilidade.listarRecentes(10);
    assert.equal(linhas.length, 2);
    assert.ok(linhas.every(l => l.origem === 'cliente'));
    const daLia = linhas.find(l => l.rota === '/meus-anuncios/:id');
    assert.ok(daLia);
    assert.equal(daLia.usuarioId, lia.id);
  } finally {
    await app.fechar();
  }
});

test('falha inesperada na rotina horária grava em erros_app com origem rotina', async () => {
  const app = await iniciar({ env: { ROTINA_SEGREDO: SEGREDO }, logar: () => {} });
  try {
    await app.db.executarSqlBruto('DROP TABLE ensaio_series CASCADE');
    const r = await fetch(app.base + '/api/rotina', {
      method: 'POST',
      headers: { authorization: `Bearer ${SEGREDO}` }
    });
    assert.equal(r.status, 500);
    const reqId = r.headers.get('x-request-id');
    assert.ok(reqId);
    const linhas = await app.servicos.observabilidade.listarRecentes(5);
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].origem, 'rotina');
    assert.equal(linhas[0].requestId, reqId);
    assert.equal(linhas[0].rota, '/api/rotina');
  } finally {
    await app.fechar();
  }
});
