// Conexão PostgreSQL com Drizzle ORM: Neon (pg) em produção e PGlite em dev/testes.
// AsyncLocalStorage garante que dentro de `db.transacao(fn)` toda consulta use a mesma transação
// e `db.depois(fn)` só execute após o COMMIT (usado para Web Push).
import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { schema, migracoes } from './schema.js';
import { MIGRACOES } from './migracoes.js';

export type Orm = NodePgDatabase<typeof schema>;

interface ContextoTx {
  orm: Orm;
  depois: (() => void)[];
}

export interface Banco {
  readonly orm: Orm;
  transacao<T>(fn: (tx: Orm) => Promise<T>): Promise<T>;
  depois(fn: () => void): void;
  executarSqlBruto(comando: string): Promise<void>;
  saudavel(timeoutMs?: number): Promise<boolean>;
  fechar(): Promise<void>;
}

const atual = new AsyncLocalStorage<ContextoTx>();

function criarBanco(baseOrm: Orm, fechar: () => Promise<void>): Banco {
  return {
    get orm(): Orm {
      return atual.getStore()?.orm ?? baseOrm;
    },
    async transacao<T>(fn: (tx: Orm) => Promise<T>): Promise<T> {
      const ja = atual.getStore();
      if (ja) return fn(ja.orm);
      const depois: (() => void)[] = [];
      const resultado = await baseOrm.transaction(async tx => {
        return atual.run({ orm: tx, depois }, () => fn(tx as unknown as Orm));
      });
      for (const f of depois) f();
      return resultado;
    },
    depois(fn: () => void) {
      const s = atual.getStore();
      if (s) s.depois.push(fn);
      else fn();
    },
    async executarSqlBruto(comando: string) {
      await (atual.getStore()?.orm ?? baseOrm).execute(sql.raw(comando));
    },
    async saudavel(timeoutMs = 3000): Promise<boolean> {
      let temporizador: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          (atual.getStore()?.orm ?? baseOrm).execute(sql`SELECT 1`),
          new Promise<never>((_, rejeitar) => {
            temporizador = setTimeout(() => rejeitar(new Error('timeout')), timeoutMs);
          })
        ]);
        return true;
      } catch {
        return false;
      } finally {
        if (temporizador) clearTimeout(temporizador);
      }
    },
    fechar
  };
}

// `ateVersao` limita quantas migrações são aplicadas (teste de migração sobre dados); sem ele aplica todas.
export async function migrar(
  db: Banco,
  ateVersao?: number,
  lista: readonly (readonly string[])[] = MIGRACOES
): Promise<void> {
  const limite = ateVersao ?? lista.length;
  await db.executarSqlBruto('CREATE TABLE IF NOT EXISTS migracoes (versao INTEGER PRIMARY KEY, aplicada_em BIGINT NOT NULL)');
  const feitas = new Set((await db.orm.select({ versao: migracoes.versao }).from(migracoes)).map(m => m.versao));
  for (const [i, comandos] of lista.entries()) {
    const versao = i + 1;
    if (versao > limite) break;
    if (feitas.has(versao)) continue;
    await db.transacao(async tx => {
      for (const cmd of comandos) {
        const sqlLimpo = cmd.trim();
        if (sqlLimpo) await tx.execute(sql.raw(sqlLimpo));
      }
      await tx.insert(migracoes).values({ versao, aplicadaEm: Date.now() });
    });
  }
}

export async function abrirPostgres(url: string, { maxConexoes = 3 } = {}): Promise<Banco> {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(20, v => Number(v)); // BIGINT como number
  const pool = new pg.Pool({ connectionString: url, max: maxConexoes, idleTimeoutMillis: 10_000 });
  const orm = drizzlePg(pool, { schema });
  return criarBanco(orm, () => pool.end());
}

export async function abrirPglite(pasta?: string, { migrando = true } = {}): Promise<Banco> {
  const [{ PGlite, types }, { drizzle: drizzlePglite }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite')
  ]);
  const pgl = await PGlite.create(
    pasta
      ? { dataDir: pasta, parsers: { [types.INT8]: v => Number(v) } }
      : { parsers: { [types.INT8]: v => Number(v) } }
  );
  const orm = drizzlePglite(pgl, { schema }) as unknown as Orm;
  const db = criarBanco(orm, () => pgl.close());
  if (migrando) await migrar(db);
  return db;
}
