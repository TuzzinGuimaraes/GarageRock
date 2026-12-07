// Configuração lida do ambiente. Valores padrão servem para desenvolvimento local.
import path from 'node:path';

const raiz = path.resolve(import.meta.dirname, '..');

export function lerConfig(env = process.env) {
  const dados = path.resolve(raiz, env.DATA_DIR || 'dados');
  return {
    raiz,
    producao: env.NODE_ENV === 'production',
    // Neon: DATABASE_URL (usuário da aplicação, pooler). Migrações usam DATABASE_OWNER_URL (dono, conexão direta).
    bancoUrl: env.DATABASE_URL || '',
    bancoDonoUrl: env.DATABASE_OWNER_URL || env.DATABASE_URL || '',
    porta: Number(env.PORT || 3000),
    host: env.HOST || '127.0.0.1',
    dados,
    // Sem DATABASE_URL, o desenvolvimento usa PGlite (Postgres embutido) nesta pasta.
    pastaPglite: path.join(dados, 'pglite'),
    // Atrás de um proxy HTTPS, X-Forwarded-Proto só é confiável quando explicitamente habilitado.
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
      // Uma ou mais impressões SHA-256 do certificado de assinatura, separadas por vírgula.
      impressoes: (env.ANDROID_CERT_SHA256 || '').split(',').map(s => s.trim()).filter(Boolean)
    },
    appRoleBanco: env.APP_DB_ROLE || ''
  };
}
