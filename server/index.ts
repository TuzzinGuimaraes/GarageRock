// Servidor local: `npm start` ou `npm run dev:api`. Na Vercel, a entrada é api/index.ts.
import { lerConfig } from './config.js';
import { montarApp } from './montar.js';

const config = lerConfig();
const { servidor, db } = await montarApp(config);

servidor.listen(config.porta, config.host, () => {
  console.log(`Garage Rock em http://${config.host}:${config.porta}` + (config.bancoUrl ? '' : ' (banco local PGlite em ' + config.pastaPglite + ')'));
});

for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.on(sinal, () => { servidor.close(); void db.fechar().then(() => process.exit(0)); });
}
