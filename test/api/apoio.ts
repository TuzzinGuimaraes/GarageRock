// Apoio aos testes de API: app Hono + Drizzle em memória (PGlite), relógio controlável e push falso.
import type { AddressInfo } from 'node:net';
import { abrirPglite, abrirPostgres, migrar, type Banco } from '../../server/db/index.js';
import { criarApp } from '../../server/app.js';
import { REGRAS_LIMITE, type AcaoLimite, type LimitesPersonalizados } from '../../server/dominio/limites.js';
import { criarObservabilidade, type EnviadorAlerta } from '../../server/dominio/observabilidade.js';
import { criarPush } from '../../server/push.js';
import type * as webpush from 'web-push';
import { lerConfig } from '../../server/config.js';

export const DIA = 86_400_000;

// Banco vazio no PGlite ou, com TEST_DATABASE_URL, no Postgres de verdade (apaga e recria o schema public).
// `migrando: false` devolve o banco sem nenhuma migração, para o teste aplicá-las por conta própria.
export async function abrirBancoVazio({ migrando = true } = {}): Promise<Banco> {
  if (!process.env.TEST_DATABASE_URL) return abrirPglite(undefined, { migrando });
  const db = await abrirPostgres(process.env.TEST_DATABASE_URL);
  await db.executarSqlBruto('DROP SCHEMA public CASCADE');
  await db.executarSqlBruto('CREATE SCHEMA public');
  if (migrando) await migrar(db);
  return db;
}


export interface RespostaTeste<T = any> {
  status: number;
  dados: T;
  headers: Headers;
}

export interface ClienteTeste {
  get<T = any>(c: string, e?: { headers?: Record<string, string> }): Promise<RespostaTeste<T>>;
  post<T = any>(c: string, b?: unknown, e?: { headers?: Record<string, string> }): Promise<RespostaTeste<T>>;
  put<T = any>(c: string, b?: unknown): Promise<RespostaTeste<T>>;
  patch<T = any>(c: string, b?: unknown): Promise<RespostaTeste<T>>;
  del<T = any>(c: string, b?: unknown): Promise<RespostaTeste<T>>;
  readonly cookie: string;
  id?: number;
  email?: string;
}

const LIMITES_FOLGADOS = Object.fromEntries(
  (Object.keys(REGRAS_LIMITE) as AcaoLimite[]).map(k => [k, 1000])
) as LimitesPersonalizados;

// `env`: variáveis de ambiente lidas pela configuração do app (por exemplo, ROTINA_SEGREDO).
export async function iniciar({
  env = {},
  limites = {},
  logar = () => {},
  enviarPush,
  enviarAlerta
}: {
  env?: NodeJS.ProcessEnv;
  limites?: LimitesPersonalizados;
  logar?: (...args: unknown[]) => void;
  enviarPush?: (sub: webpush.PushSubscription, corpo: string) => Promise<unknown>;
  enviarAlerta?: EnviadorAlerta;
} = {}) {
  const relogio = { t: Date.UTC(2026, 11, 1, 12) };
  const agora = () => relogio.t;
  let db: Banco;
  if (process.env.TEST_DATABASE_URL) {
    db = await abrirPostgres(process.env.TEST_DATABASE_URL);
    await db.executarSqlBruto('DROP SCHEMA public CASCADE');
    await db.executarSqlBruto('CREATE SCHEMA public');
    await migrar(db);
  } else {
    db = await abrirPglite();
  }
  const pendentes = new Set<Promise<unknown>>();
  const aoFundo = (p: Promise<unknown>) => {
    const q = p.finally(() => pendentes.delete(q));
    pendentes.add(q);
    return q;
  };
  const config = { ...lerConfig(env), android: { pacote: 'br.app.garagerock.twa', impressoes: ['AA:BB'] } };
  const observabilidade = criarObservabilidade({
    db,
    agora,
    logar,
    alertaWebhookUrl: config.alertaWebhookUrl,
    enviarAlerta,
    aoFundo
  });
  const enviados: { endpoint: string; titulo: string; corpo: string; url: string }[] = [];
  const push = criarPush({
    db,
    agora,
    chaves: { publicKey: 'chave-teste', privateKey: 'x' },
    assunto: 'mailto:t@t',
    enviar: enviarPush ?? ((sub, corpo) => { enviados.push({ endpoint: sub.endpoint, ...JSON.parse(corpo) }); return Promise.resolve(); }),
    registrar: (...args) => {
      aoFundo(observabilidade.registrar({ origem: 'push', mensagem: args.map(String).join(': ') }));
    }
  });
  const { servidor, servicos } = criarApp({ db, config, agora, push, observabilidade, logar, aoFundo, limites: { ...LIMITES_FOLGADOS, ...limites } });
  await new Promise<void>(r => servidor.listen(0, '127.0.0.1', () => r()));
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  return {
    base, db, relogio, enviados, servicos,
    avancar: (dias: number) => { relogio.t += dias * DIA; },
    cliente: () => cliente(base),
    aguardarPush: async () => { await new Promise(r => setTimeout(r, 5)); await Promise.all(pendentes); },
    fechar: async () => { await new Promise<void>(r => servidor.close(() => r())); await db.fechar(); }
  };
}

export type AppTeste = Awaited<ReturnType<typeof iniciar>>;

export function cliente(base: string): ClienteTeste {
  let cookie = '';
  async function pedir(metodo: string, caminho: string, corpo?: unknown, extras: { headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...(cookie ? { cookie } : {}), ...(extras.headers || {}) };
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
export async function novaConta(app: AppTeste, dados: { email?: string; nome?: string; instrumentos?: string[] } = {}) {
  const c = app.cliente();
  const email = dados.email || `pessoa${++seq}@exemplo.com`;
  const r = await c.post('/api/cadastro', {
    email, email2: email, senha: 'senha-segura', senha2: 'senha-segura',
    nome: dados.nome || `Pessoa ${seq}`,
    instrumentos: dados.instrumentos || ['Voz'], maiorIdade: true
  });
  if (r.status !== 200) throw new Error('cadastro falhou: ' + JSON.stringify(r.dados));
  c.id = r.dados.usuario.id; c.email = email;
  return c;
}

export const anuncioMusico = (extra: Record<string, unknown> = {}) => ({
  titulo: 'Trio de garagem', estilos: ['Rock', 'Indie'],
  descricao: 'Já temos guitarra e baixo. Queremos compor músicas próprias.', objetivo: 'Repertório autoral', frequencia: 'Semanal',
  horarios: 'Sábados à tarde', referencias: [{ tipo: 'gravacao', url: 'https://exemplo.com/demo', titulo: 'Demo' }],
  vagas: ['Voz', 'Bateria'], formacao: [{ instrumento: 'Guitarra', nome: 'Lia' }, { instrumento: 'Baixo', nome: 'Caio' }], ...extra
});

export async function publicar(c: ClienteTeste, dados = anuncioMusico()) {
  const r = await c.post('/api/anuncios', dados);
  if (r.status !== 200) throw new Error('publicar falhou: ' + JSON.stringify(r.dados));
  const d = await c.get('/api/anuncios/' + r.dados.id);
  return d.dados;
}
