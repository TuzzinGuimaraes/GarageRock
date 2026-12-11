// Executor de migrações: lista explícita de instruções SQL sem split por regex.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { migrar } from '../../server/db/index.js';
import { MIGRACOES } from '../../server/db/migracoes.js';
import { abrirBancoVazio } from './apoio.js';

test('MIGRACOES declara cada versão como lista não vazia de instruções SQL', () => {
  assert.ok(MIGRACOES.length >= 12, 'esperado ao menos 12 versões de migração');
  for (const [i, comandos] of MIGRACOES.entries()) {
    assert.ok(Array.isArray(comandos), `versão ${i + 1} deve ser uma lista de instruções`);
    assert.ok(comandos.length > 0, `versão ${i + 1} não pode ser vazia`);
    for (const cmd of comandos) {
      assert.equal(typeof cmd, 'string');
      assert.ok(cmd.trim().length > 0, `instrução vazia na versão ${i + 1}`);
    }
  }
});

test('executor roda instrução SQL com ponto-e-vírgula em literal multilinha sem quebrar', async () => {
  const db = await abrirBancoVazio({ migrando: false });
  try {
    const valorComPontoEVirgula = 'primeira parte;\nsegunda parte; fim';
    const listaTeste: readonly (readonly string[])[] = [
      [
        `CREATE TABLE teste_executor (
          id BIGSERIAL PRIMARY KEY,
          texto TEXT NOT NULL DEFAULT 'padrao;
com quebra'
        )`,
        `INSERT INTO teste_executor (texto) VALUES ('primeira parte;
segunda parte; fim')`,
        `INSERT INTO teste_executor DEFAULT VALUES`
      ]
    ];

    await migrar(db, undefined, listaTeste);
    // Segunda chamada deve ser idempotente e não reaplicar os inserts.
    await migrar(db, undefined, listaTeste);

    const r = await db.orm.execute(sql`SELECT texto FROM teste_executor ORDER BY id`);
    const textos = (r.rows as { texto: string }[]).map(l => l.texto);
    assert.deepEqual(textos, [valorComPontoEVirgula, 'padrao;\ncom quebra']);
  } finally {
    await db.fechar();
  }
});
