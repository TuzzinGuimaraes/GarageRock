// O schema do Drizzle e as migrações descrevem as mesmas tabelas e colunas (nome, tipo e obrigatoriedade).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, getTableName } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { schema } from '../../server/db/schema.js';
import { abrirBancoVazio } from './apoio.js';

// Tipo do information_schema para o tipo SQL do Drizzle.
const TIPO: Record<string, string> = { bigserial: 'bigint', bigint: 'bigint', smallint: 'smallint', integer: 'integer', text: 'text', bytea: 'bytea' };

test('tabelas e colunas do schema do Drizzle batem com o banco migrado', async () => {
  const db = await abrirBancoVazio();
  try {
    const r = await db.orm.execute(sql`
      SELECT table_name, column_name, data_type, is_nullable
      FROM information_schema.columns WHERE table_schema = current_schema()`);
    const banco = new Map<string, string>();
    for (const c of r.rows as { table_name: string; column_name: string; data_type: string; is_nullable: string }[]) {
      banco.set(`${c.table_name}.${c.column_name}`, `${c.data_type} ${c.is_nullable === 'NO' ? 'not null' : 'null'}`);
    }

    const drizzle = new Map<string, string>();
    for (const tabela of Object.values(schema)) {
      const cfg = getTableConfig(tabela as PgTable);
      for (const col of cfg.columns) {
        // bigserial e primary key são NOT NULL no Postgres mesmo sem `.notNull()` no Drizzle.
        const obrigatoria = col.notNull || col.primary;
        drizzle.set(`${getTableName(tabela as PgTable)}.${col.name}`, `${TIPO[col.getSQLType()] ?? col.getSQLType()} ${obrigatoria ? 'not null' : 'null'}`);
      }
    }

    const divergencias: string[] = [];
    for (const [chave, def] of drizzle) {
      if (!banco.has(chave)) divergencias.push(`só no schema do Drizzle: ${chave} (${def})`);
      else if (banco.get(chave) !== def) divergencias.push(`definição diferente em ${chave}: Drizzle "${def}", banco "${banco.get(chave)}"`);
    }
    for (const [chave, def] of banco) {
      if (!drizzle.has(chave)) divergencias.push(`só nas migrações: ${chave} (${def})`);
    }
    assert.deepEqual(divergencias, [], divergencias.join('\n'));
  } finally {
    await db.fechar();
  }
});
