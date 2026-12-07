// Aplica as migrações no Postgres de produção com o usuário dono (DATABASE_OWNER_URL) e,
// se APP_DB_ROLE estiver definido, dá ao usuário da aplicação só permissões de dados (DML).
// Uso: DATABASE_OWNER_URL=... APP_DB_ROLE=garage_rock_app npm run migrar
import { lerConfig } from '../server/config.js';
import { abrirPostgres, migrar } from '../server/db.js';

const config = lerConfig();
if (!config.bancoDonoUrl) { console.error('Defina DATABASE_OWNER_URL (conexão direta, usuário dono).'); process.exit(1); }
const db = await abrirPostgres(config.bancoDonoUrl, { maxConexoes: 1 });
try {
  await migrar(db);
  console.log('Migrações aplicadas.');
  const papel = config.appRoleBanco;
  if (papel) {
    if (!/^[a-z_][a-z0-9_]*$/.test(papel)) throw new Error('APP_DB_ROLE inválido.');
    await db.executar(`GRANT USAGE ON SCHEMA public TO ${papel}`);
    await db.executar(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${papel}`);
    await db.executar(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${papel}`);
    await db.executar(`REVOKE INSERT, UPDATE, DELETE ON migracoes FROM ${papel}`);
    console.log(`Permissões de dados concedidas a ${papel}.`);
  }
} finally {
  await db.fechar();
}
