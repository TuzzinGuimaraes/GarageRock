// Migração sobre dados: o banco da versão 2 (as duas primeiras migrações) recebe dados reais por SQL,
// e as migrações seguintes (deploy que migra antes de publicar, ADR 0009) não podem perder nada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { migrar } from '../../server/db/index.js';
import { MIGRACOES } from '../../server/db/migracoes.js';
import { abrirBancoVazio } from './apoio.js';

const VERSAO_ANTIGA = 2;

async function linhas(db: Awaited<ReturnType<typeof abrirBancoVazio>>, consulta: string): Promise<Record<string, any>[]> {
  const r = await db.orm.execute(sql.raw(consulta));
  return r.rows as Record<string, any>[];
}

test('migrações novas preservam os dados da versão 2 e criam as tabelas novas', async () => {
  assert.ok(MIGRACOES.length > VERSAO_ANTIGA, 'o teste precisa de ao menos uma migração depois da versão 2');
  const db = await abrirBancoVazio({ migrando: false });
  try {
    await migrar(db, VERSAO_ANTIGA);
    assert.deepEqual((await linhas(db, 'SELECT versao FROM migracoes ORDER BY versao')).map(m => m.versao), [1, 2]);

    for (const comando of `
      INSERT INTO usuarios (id, email, nome, instrumentos, maior_idade_em, criado_em) VALUES
        (1, 'lia@exemplo.com', 'Lia', '["Guitarra"]', 1000, 1000),
        (2, 'caio@exemplo.com', 'Caio', '["Baixo"]', 1000, 1000);
      INSERT INTO anuncios (id, autor_id, tipo, titulo, estilos, descricao, objetivo, frequencia, publicado_em, atualizado_em)
        VALUES (1, 1, 'musico', 'Trio de garagem', '["Rock"]', 'Procuramos voz.', 'Autoral', 'Semanal', 2000, 2000);
      INSERT INTO vagas (id, anuncio_id, instrumento, ordem) VALUES (1, 1, 'Voz', 0);
      INSERT INTO integrantes (id, anuncio_id, instrumento, nome, usuario_id, estado, ordem)
        VALUES (1, 1, 'Guitarra', 'Lia', 1, 'vinculado', 0);
      INSERT INTO contatos (id, anuncio_id, interessado_id, criado_em) VALUES (1, 1, 2, 3000);
      INSERT INTO mensagens (id, contato_id, autor_id, texto, criada_em) VALUES (1, 1, 2, 'Oi, toco baixo!', 3100);
      INSERT INTO avisos (id, usuario_id, tipo, contato_id, de_id, resumo, criado_em)
        VALUES (1, 1, 'interesse', 1, 2, 'Caio quer entrar', 3200);
      INSERT INTO tentativas (chave, inicio, n) VALUES ('cadastro:127.0.0.1', 3500, 3);
      -- as sequences ainda não sabem dos ids explícitos
      SELECT setval(pg_get_serial_sequence('usuarios', 'id'), 2);
      SELECT setval(pg_get_serial_sequence('anuncios', 'id'), 1);
    `.split(/;\s*$/m).map(c => c.trim()).filter(Boolean)) {
      await db.executarSqlBruto(comando);
    }

    await migrar(db);

    assert.deepEqual((await linhas(db, 'SELECT versao FROM migracoes ORDER BY versao')).map(m => m.versao), MIGRACOES.map((_, i) => i + 1));
    assert.deepEqual((await linhas(db, 'SELECT email, nome, disponibilidade FROM usuarios ORDER BY id')).map(u => `${u.email}:${u.nome}:${u.disponibilidade}`), ['lia@exemplo.com:Lia:[]', 'caio@exemplo.com:Caio:[]']);
    const anuncioMigrado = (await linhas(db, 'SELECT titulo, disponibilidade FROM anuncios'))[0];
    assert.deepEqual({ titulo: anuncioMigrado.titulo, disponibilidade: anuncioMigrado.disponibilidade }, { titulo: 'Trio de garagem', disponibilidade: '[]' });
    assert.equal((await linhas(db, 'SELECT instrumento FROM vagas'))[0].instrumento, 'Voz');
    const integrante = (await linhas(db, 'SELECT nome, estado, papel FROM integrantes'))[0];
    assert.deepEqual({ nome: integrante.nome, estado: integrante.estado, papel: integrante.papel }, { nome: 'Lia', estado: 'vinculado', papel: 'integrante' });
    assert.equal((await linhas(db, 'SELECT criado_em FROM contatos'))[0].criado_em, 3000);
    assert.equal((await linhas(db, 'SELECT texto FROM mensagens'))[0].texto, 'Oi, toco baixo!');
    assert.equal((await linhas(db, 'SELECT resumo FROM avisos'))[0].resumo, 'Caio quer entrar');
    const tent = (await linhas(db, "SELECT chave, n, expira_em FROM tentativas WHERE chave = 'cadastro:127.0.0.1'"))[0];
    assert.deepEqual(tent, { chave: 'cadastro:127.0.0.1', n: 3, expira_em: null });

    // Tabelas das migrações novas existem e aceitam dados ligados aos antigos.
    for (const tabela of ['ensaios', 'ensaio_participantes', 'ensaio_notas', 'erros_app', 'ensaio_enquetes', 'ensaio_enquete_opcoes', 'ensaio_enquete_votos', 'ensaio_enquete_candidatos', 'escolas', 'escola_vinculos', 'escola_salas', 'escola_sala_bloqueios', 'ensaio_sugestoes_horario']) {
      assert.equal((await linhas(db, `SELECT count(*)::int AS n FROM ${tabela}`))[0].n, 0, tabela);
    }
    assert.deepEqual(
      (await linhas(db, 'SELECT email, faixa_etaria FROM usuarios ORDER BY id')).map(u => `${u.email}:${u.faixa_etaria}`),
      ['lia@exemplo.com:adulto', 'caio@exemplo.com:adulto']
    );
    await db.executarSqlBruto(`INSERT INTO ensaios (anuncio_id, criador_id, titulo, data_inicio, criado_em) VALUES (1, 1, 'Ensaio', 5000, 4000)`);
    assert.equal((await linhas(db, 'SELECT titulo FROM ensaios'))[0].titulo, 'Ensaio');

    // Índices da v12 e v14 existem em pg_indexes no schema atual.
    const indices = await linhas(
      db,
      `SELECT indexname, tablename, indexdef FROM pg_indexes
       WHERE schemaname = current_schema() AND indexname IN ('avisos_ensaio', 'ensaios_criador', 'ensaio_enquetes_abertas', 'ensaio_enquete_opcoes_enquete')
       ORDER BY indexname`
    );
    assert.deepEqual(
      indices.map(i => ({ nome: i.indexname, tabela: i.tablename })),
      [
        { nome: 'avisos_ensaio', tabela: 'avisos' },
        { nome: 'ensaio_enquete_opcoes_enquete', tabela: 'ensaio_enquete_opcoes' },
        { nome: 'ensaio_enquetes_abertas', tabela: 'ensaio_enquetes' },
        { nome: 'ensaios_criador', tabela: 'ensaios' }
      ]
    );
    assert.match(String(indices[0].indexdef), /ensaio_id IS NOT NULL/i);
    assert.match(String(indices[2].indexdef), /estado = 'aberta'/i);
    assert.match(String(indices[3].indexdef), /\(criador_id\)/i);
  } finally {
    await db.fechar();
  }
});
