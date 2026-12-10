// Comando local do responsável: `npm run metricas [-- semanas]`. Só lê o banco do ambiente.
import { lerConfig } from './config.js';
import { abrirBancoDoAmbiente } from './montar.js';
import { imprimirNumeros, numerosDaSemana } from './dominio/metricas.js';

const semanas = Number(process.argv[2] ?? 8);
if (!Number.isInteger(semanas) || semanas < 1 || semanas > 52) {
  console.error('Uso: npm run metricas [-- semanas (1 a 52, padrão 8)]');
  process.exit(1);
}
const db = await abrirBancoDoAmbiente(lerConfig());
try {
  console.log(imprimirNumeros(await numerosDaSemana(db, Date.now(), semanas)));
} finally {
  await db.fechar();
}
