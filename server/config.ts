// Configuração lida do ambiente. Valores padrão servem para desenvolvimento local.
import path from 'node:path';

const raiz = path.resolve(import.meta.dirname, '..');

export interface Config {
  raiz: string;
  producao: boolean;
  bancoUrl: string;
  bancoDonoUrl: string;
  porta: number;
  host: string;
  dados: string;
  pastaPglite: string;
  confiarProxy: boolean;
  cookieSeguro: boolean;
  emailSuporte: string;
  vapid: { publica: string; privada: string; assunto: string };
  android: { pacote: string; impressoes: string[] };
  appRoleBanco: string;
  /** Segredo da rotina de hora em hora (`POST /api/rotina`). Vazio, a rota fica desligada (503). */
  rotinaSegredo: string;
  /** Webhook opcional (Discord, ntfy.sh ou genérico) para alertas de erro em produção (ADR 0010). */
  alertaWebhookUrl: string;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dados = path.resolve(raiz, env.DATA_DIR || 'dados');
  return {
    raiz,
    producao: env.NODE_ENV === 'production',
    bancoUrl: env.DATABASE_URL || '',
    bancoDonoUrl: env.DATABASE_OWNER_URL || env.DATABASE_URL || '',
    porta: Number(env.PORT || 3000),
    host: env.HOST || '127.0.0.1',
    dados,
    pastaPglite: path.join(dados, 'pglite'),
    confiarProxy: env.TRUST_PROXY === '1' || Boolean(env.VERCEL),
    cookieSeguro: env.COOKIE_SECURE ? env.COOKIE_SECURE === '1' : env.NODE_ENV === 'production',
    emailSuporte: env.SUPPORT_EMAIL || '',
    vapid: {
      publica: env.VAPID_PUBLIC_KEY || '',
      privada: env.VAPID_PRIVATE_KEY || '',
      assunto: env.VAPID_SUBJECT || (env.SUPPORT_EMAIL ? `mailto:${env.SUPPORT_EMAIL}` : 'mailto:suporte@example.com')
    },
    android: {
      pacote: env.ANDROID_PACKAGE || '',
      impressoes: (env.ANDROID_CERT_SHA256 || '').split(',').map(s => s.trim()).filter(Boolean)
    },
    appRoleBanco: env.APP_DB_ROLE || '',
    rotinaSegredo: env.ROTINA_SEGREDO || '',
    alertaWebhookUrl: env.ALERTA_WEBHOOK_URL || ''
  };
}
