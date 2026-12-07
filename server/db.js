// Banco PostgreSQL. Em produção: Neon via `pg` (DATABASE_URL). Em desenvolvimento e testes: PGlite
// (Postgres em processo), sem instalar nada. As consultas usam `?` e são convertidas para $1, $2…
//
// Transações usam AsyncLocalStorage: dentro de `db.transacao(fn)`, toda consulta feita com `db`
// vai para a mesma conexão, sem precisar repassar o cliente pelas funções.
import { AsyncLocalStorage } from 'node:async_hooks';
import { MIGRACOES } from './migracoes.js';

const atual = new AsyncLocalStorage();
const convertidas = new Map();
function converter(sql) {
  let r = convertidas.get(sql);
  if (!r) { let n = 0; r = sql.replace(/\?/g, () => `$${++n}`); convertidas.set(sql, r); }
  return r;
}

// `executor` = { consultar(sql, params) -> {rows, alteradas}, transacao(fn(executorTx)) }
function criarBanco(executor, fechar) {
  const exec = () => atual.getStore()?.executor ?? executor;
  const consultar = (sql, params) => exec().consultar(converter(sql), params.map(p => p === undefined ? null : p));
  const db = {
    async todos(sql, ...params) { return (await consultar(sql, params)).rows; },
    async um(sql, ...params) { return (await consultar(sql, params)).rows[0]; },
    async executar(sql, ...params) { const r = await consultar(sql, params); return { alteradas: r.alteradas, linhas: r.rows }; },
    // Reentrante: dentro de uma transação, só executa fn.
    async transacao(fn) {
      if (atual.getStore()) return fn();
      const depois = [];
      const r = await executor.transacao(tx => atual.run({ executor: tx, depois }, fn));
      for (const f of depois) f();
      return r;
    },
    // Roda após o COMMIT (ou já, fora de transação). Usado para push: nada sai se a transação falhar.
    depois(fn) { const s = atual.getStore(); if (s) s.depois.push(fn); else fn(); },
    fechar
  };
  return db;
}

async function migrar(db) {
  await db.executar('CREATE TABLE IF NOT EXISTS migracoes (versao INTEGER PRIMARY KEY, aplicada_em BIGINT NOT NULL)');
  const feitas = new Set((await db.todos('SELECT versao FROM migracoes')).map(m => m.versao));
  for (const [i, sql] of MIGRACOES.entries()) {
    if (feitas.has(i + 1)) continue;
    await db.transacao(async () => {
      for (const comando of sql.split(/;\s*$/m).map(s => s.trim()).filter(Boolean)) await db.executar(comando);
      await db.executar('INSERT INTO migracoes (versao, aplicada_em) VALUES (?, ?)', i + 1, Date.now());
    });
  }
}

// Produção: Neon (pooler) com pool pequeno por instância.
export async function abrirPostgres(url, { maxConexoes = 3 } = {}) {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(20, v => Number(v)); // BIGINT (timestamps em ms e COUNT) como número
  const pool = new pg.Pool({ connectionString: url, max: maxConexoes, idleTimeoutMillis: 10_000 });
  const consultar = async (cliente, sql, params) => { const r = await cliente.query(sql, params); return { rows: r.rows, alteradas: r.rowCount ?? 0 }; };
  return criarBanco({
    consultar: (sql, params) => consultar(pool, sql, params),
    async transacao(fn) {
      const cliente = await pool.connect();
      try {
        await cliente.query('BEGIN');
        const r = await fn({ consultar: (sql, params) => consultar(cliente, sql, params) });
        await cliente.query('COMMIT');
        return r;
      } catch (e) {
        await cliente.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        cliente.release();
      }
    }
  }, () => pool.end());
}

// Desenvolvimento e testes: Postgres embutido. Sem pasta, fica só na memória.
export async function abrirPglite(pasta) {
  const { PGlite, types } = await import('@electric-sql/pglite');
  const pgl = await PGlite.create(pasta ? { dataDir: pasta, parsers: { [types.INT8]: v => Number(v) } } : { parsers: { [types.INT8]: v => Number(v) } });
  const consultar = async (alvo, sql, params) => { const r = await alvo.query(sql, params); return { rows: r.rows, alteradas: r.affectedRows ?? 0 }; };
  const db = criarBanco({
    consultar: (sql, params) => consultar(pgl, sql, params),
    transacao: fn => pgl.transaction(tx => fn({ consultar: (sql, params) => consultar(tx, sql, params) }))
  }, () => pgl.close());
  await migrar(db);
  return db;
}

export { migrar };
