// Comandos locais do responsável pelo piloto: `npm run admin -- <comando>`.
//   promover <email>      dá papel de administrador a uma conta existente
//   rebaixar <email>      remove o papel de administrador
//   vapid                 imprime um par de chaves VAPID novo para o ambiente
// Usa DATABASE_URL (produção) ou o banco local de desenvolvimento.
import * as webpush from 'web-push';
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
    const r = await db.executar('UPDATE usuarios SET papel = ? WHERE email = ?', comando === 'promover' ? 'admin' : 'usuario', arg.trim().toLowerCase());
    if (!r.alteradas) { console.error('Conta não encontrada. Crie a conta pelo app antes.'); process.exitCode = 1; }
    else console.log(comando === 'promover' ? `${arg} agora é administrador.` : `${arg} não é mais administrador.`);
  } finally { await db.fechar(); }
} else {
  console.log('Uso: npm run admin -- promover <email> | rebaixar <email> | vapid');
  process.exit(comando ? 1 : 0);
}
