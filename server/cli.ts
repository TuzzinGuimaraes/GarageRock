// Comandos locais do responsável: `npm run admin -- promover <email> | rebaixar <email> | vapid`.
import * as webpush from 'web-push';
import { eq } from 'drizzle-orm';
import { usuarios } from './db/schema.js';
import { lerConfig } from './config.js';
import { abrirBancoDoAmbiente } from './montar.js';

const [comando, arg] = process.argv.slice(2);

if (comando === 'vapid') {
  const k = webpush.generateVAPIDKeys();
  console.log(`VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`);
} else if (comando === 'promover' || comando === 'rebaixar') {
  if (!arg) { console.error('Informe o e-mail da conta.'); process.exit(1); }
  const db = await abrirBancoDoAmbiente(lerConfig());
  try {
    const r = await db.orm.update(usuarios)
      .set({ papel: comando === 'promover' ? 'admin' : 'usuario' })
      .where(eq(usuarios.email, arg.trim().toLowerCase()))
      .returning({ id: usuarios.id });
    if (!r.length) { console.error('Conta não encontrada. Crie a conta pelo app antes.'); process.exitCode = 1; }
    else console.log(comando === 'promover' ? `${arg} agora é administrador.` : `${arg} não é mais administrador.`);
  } finally {
    await db.fechar();
  }
} else {
  console.log('Uso: npm run admin -- promover <email> | rebaixar <email> | vapid');
  process.exit(comando ? 1 : 0);
}
