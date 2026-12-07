// Apoio aos testes de API: app em memória, relógio controlável e push falso.
import { abrirPglite, abrirPostgres, migrar } from '../../server/db.js';
import { criarApp } from '../../server/app.js';
import { criarPush } from '../../server/push.js';
import { lerConfig } from '../../server/config.js';

export const DIA = 86_400_000;

export async function iniciar() {
  const relogio = { t: Date.UTC(2026, 11, 1, 12) };
  const agora = () => relogio.t;
  // TEST_DATABASE_URL roda a mesma suíte num Postgres de verdade (o banco é apagado a cada arquivo de teste).
  let db;
  if (process.env.TEST_DATABASE_URL) {
    db = await abrirPostgres(process.env.TEST_DATABASE_URL);
    await db.executar('DROP SCHEMA public CASCADE');
    await db.executar('CREATE SCHEMA public');
    await migrar(db);
  } else db = await abrirPglite();
  const enviados = [];
  const push = criarPush({ db, agora, chaves: { publicKey: 'chave-teste', privateKey: 'x' }, assunto: 'mailto:t@t',
    enviar: async (sub, corpo) => { enviados.push({ endpoint: sub.endpoint, ...JSON.parse(corpo) }); } });
  const config = { ...lerConfig({}), android: { pacote: 'br.app.garagerock.twa', impressoes: ['AA:BB'] } };
  const pendentes = new Set();
  const aoFundo = p => { const q = p.finally(() => pendentes.delete(q)); pendentes.add(q); return q; };
  const { servidor, servicos } = criarApp({ db, config, agora, push, aoFundo, limites: { cadastro: 1000, entrar: 1000 } });
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  return {
    base, db, relogio, enviados, servicos,
    avancar: dias => { relogio.t += dias * DIA; },
    cliente: () => cliente(base),
    // Espera os pushes disparados depois das respostas.
    aguardarPush: async () => { await new Promise(r => setTimeout(r, 5)); await Promise.all(pendentes); },
    fechar: async () => { await new Promise(r => servidor.close(r)); await db.fechar(); }
  };
}

export function cliente(base) {
  let cookie = '';
  async function pedir(metodo, caminho, corpo, extras = {}) {
    const headers = { ...(cookie ? { cookie } : {}), ...(extras.headers || {}) };
    if (metodo !== 'GET') headers['content-type'] ??= 'application/json';
    const r = await fetch(base + caminho, { method: metodo, headers, body: metodo === 'GET' ? undefined : JSON.stringify(corpo ?? {}) });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const tipo = r.headers.get('content-type') || '';
    const dados = tipo.includes('json') ? await r.json() : await r.text();
    return { status: r.status, dados, headers: r.headers };
  }
  return {
    get: (c, e) => pedir('GET', c, undefined, e),
    post: (c, b, e) => pedir('POST', c, b, e),
    put: (c, b) => pedir('PUT', c, b),
    patch: (c, b) => pedir('PATCH', c, b),
    del: (c, b) => pedir('DELETE', c, b),
    get cookie() { return cookie; }
  };
}

let seq = 0;
export async function novaConta(app, dados = {}) {
  const c = app.cliente();
  const email = dados.email || `pessoa${++seq}@exemplo.com`;
  const r = await c.post('/api/cadastro', { email, email2: email, senha: 'senha-segura', nome: dados.nome || `Pessoa ${seq}`,
    instrumentos: dados.instrumentos || ['Voz'], maiorIdade: true });
  if (r.status !== 200) throw new Error('cadastro falhou: ' + JSON.stringify(r.dados));
  c.id = r.dados.usuario.id; c.email = email; c.codigo = r.dados.codigoRecuperacao;
  return c;
}

export const anuncioMusico = (extra = {}) => ({
  tipo: 'musico', titulo: 'Trio de garagem', cidade: 'Recife', bairro: 'Boa Vista', estilos: ['Rock', 'Indie'],
  descricao: 'Já temos guitarra e baixo. Queremos compor músicas próprias.', objetivo: 'Repertório autoral', frequencia: 'Semanal',
  horarios: 'Sábados à tarde', referencias: [{ tipo: 'gravacao', url: 'https://exemplo.com/demo', titulo: 'Demo' }],
  vagas: ['Voz', 'Bateria'], formacao: [{ instrumento: 'Guitarra', nome: 'Lia' }, { instrumento: 'Baixo', nome: 'Caio' }], ...extra
});
export const anuncioBanda = (extra = {}) => ({
  tipo: 'banda', titulo: 'Baterista procura maracatu', cidade: 'Olinda', estilos: ['Maracatu'],
  descricao: 'Toco bateria há seis anos e quero tocar maracatu.', objetivo: 'Tocar no Carnaval', frequencia: 'Semanal', oferece: ['Bateria'], ...extra
});

export async function publicar(c, dados = anuncioMusico()) {
  const r = await c.post('/api/anuncios', dados);
  if (r.status !== 200) throw new Error('publicar falhou: ' + JSON.stringify(r.dados));
  const d = await c.get('/api/anuncios/' + r.dados.id);
  return d.dados;
}
