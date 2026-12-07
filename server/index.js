// Servidor local: `npm start`. Em produção na Vercel, a entrada é api/index.js.
import { lerConfig } from './config.js';
import { montarApp } from './montar.js';

const config = lerConfig();
const { servidor, db } = await montarApp(config);

servidor.listen(config.porta, config.host, () => {
  console.log(`Garage Rock em http://${config.host}:${config.porta}` + (config.bancoUrl ? '' : ' (banco local PGlite em ' + config.pastaPglite + ')'));
  if (!config.emailSuporte) console.warn('Aviso: defina SUPPORT_EMAIL para a página Perdi o acesso.');
});

for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, async () => { servidor.close(); await db.fechar(); process.exit(0); });
