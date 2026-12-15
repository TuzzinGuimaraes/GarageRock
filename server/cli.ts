// Comandos locais do responsável: `npm run admin -- promover <email> | rebaixar <email> | senha-temporaria <email> | criar-escola <nome> <regiao> [gestorEmail] | erros [limite] | vapid`.
import * as webpush from 'web-push';
import { eq } from 'drizzle-orm';
import { usuarios } from './db/schema.js';
import { lerConfig } from './config.js';
import { criarContas } from './dominio/contas.js';
import { criarEscolaNoBanco } from './dominio/escola.js';
import { criarObservabilidade, formatarListaErros } from './dominio/observabilidade.js';
import { abrirBancoDoAmbiente } from './montar.js';

const [comando, arg, arg2, arg3, arg4, arg5] = process.argv.slice(2);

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
} else if (comando === 'senha-temporaria') {
  if (!arg) { console.error('Informe o e-mail da conta.'); process.exit(1); }
  const config = lerConfig();
  const db = await abrirBancoDoAmbiente(config);
  try {
    const senha = await criarContas({ db, agora: Date.now }).gerarSenhaTemporaria(arg);
    console.log(`Senha temporária de ${arg.trim().toLowerCase()} (vale 30 minutos e uma vez; mostrada só agora):\n${senha}\nTodas as sessões da conta foram encerradas.`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await db.fechar();
  }
} else if (comando === 'criar-escola') {
  if (!arg || !arg2) {
    console.error('Uso: npm run admin -- criar-escola "<nome>" "<regiao>" [gestorEmail] [endereco] [contato]');
    process.exit(1);
  }
  const db = await abrirBancoDoAmbiente(lerConfig());
  try {
    const criada = await criarEscolaNoBanco(db, Date.now, null, {
      nome: arg,
      regiao: arg2,
      gestorEmail: arg3,
      endereco: arg4 ?? '',
      contato: arg5 ?? ''
    });
    console.log(`Escola #${criada.id} "${criada.nome}" (${criada.regiao}) criada.${arg3 ? ` Gestor inicial: ${arg3.trim().toLowerCase()}.` : ''}`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await db.fechar();
  }
} else if (comando === 'erros') {
  const limite = arg === undefined ? 20 : Number(arg);
  if (!Number.isInteger(limite) || limite < 1 || limite > 100) {
    console.error('Uso: npm run admin -- erros [limite (1 a 100, padrão 20)]');
    process.exit(1);
  }
  const db = await abrirBancoDoAmbiente(lerConfig());
  try {
    const obs = criarObservabilidade({ db, agora: Date.now });
    console.log(formatarListaErros(await obs.listarRecentes(limite)));
  } finally {
    await db.fechar();
  }
} else {
  console.log('Uso: npm run admin -- promover <email> | rebaixar <email> | senha-temporaria <email> | criar-escola "<nome>" "<regiao>" [gestorEmail] | erros [limite] | vapid');
  process.exit(comando ? 1 : 0);
}
