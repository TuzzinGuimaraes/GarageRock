// Aplica as migrações no Postgres de produção com o usuário dono (DATABASE_OWNER_URL) e,
// se APP_DB_ROLE estiver definido, dá ao usuário da aplicação só permissões de dados (DML).
import { lerConfig } from '../server/config.js';
import { abrirPostgres, migrar } from '../server/db/index.js';

const config = lerConfig();
if (!config.bancoDonoUrl) { console.error('Defina DATABASE_OWNER_URL (conexão direta, usuário dono).'); process.exit(1); }
const db = await abrirPostgres(config.bancoDonoUrl, { maxConexoes: 1 });
try {
  await migrar(db);
  console.log('Migrações aplicadas.');
  const papel = config.appRoleBanco;
  if (papel) {
    if (!/^[a-z_][a-z0-9_]*$/.test(papel)) throw new Error('APP_DB_ROLE inválido.');
    await db.executarSqlBruto(`GRANT USAGE ON SCHEMA public TO ${papel}`);
    await db.executarSqlBruto(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${papel}`);
    await db.executarSqlBruto(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${papel}`);
    await db.executarSqlBruto(`REVOKE INSERT, UPDATE, DELETE ON migracoes FROM ${papel}`);
    console.log(`Permissões de dados concedidas a ${papel}.`);
  }
} finally {
  await db.fechar();
}
