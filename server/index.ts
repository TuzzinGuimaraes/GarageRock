// Servidor local: `npm start` ou `npm run dev:api`. Na Vercel, a entrada é api/index.ts.
import { lerConfig } from './config.ts';
import { montarApp } from './montar.ts';

const config = lerConfig();
const { servidor, db } = await montarApp(config);

servidor.listen(config.porta, config.host, () => {
  console.log(`Garage Rock em http://${config.host}:${config.porta}` + (config.bancoUrl ? '' : ' (banco local PGlite em ' + config.pastaPglite + ')'));
});

for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.on(sinal, async () => { servidor.close(); await db.fechar(); process.exit(0); });
}
