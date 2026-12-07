// Web Push (VAPID). Funciona no Chrome/Android (inclusive no APK TWA) e na PWA instalada no iPhone (iOS 16.4+).
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import { recusar } from './erros.js';

export function chavesVapid(config) {
  if (config.vapid.publica && config.vapid.privada) return { publicKey: config.vapid.publica, privateKey: config.vapid.privada };
  // Em produção (sem disco persistente) as chaves precisam vir do ambiente.
  if (config.producao) throw new Error('Defina VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY (gere com: npm run admin -- vapid).');
  // Em desenvolvimento, gera uma vez e guarda junto dos dados locais (fora do Git).
  const arquivo = path.join(config.dados, 'vapid.json');
  if (fs.existsSync(arquivo)) return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const chaves = webpush.generateVAPIDKeys();
  fs.mkdirSync(config.dados, { recursive: true });
  fs.writeFileSync(arquivo, JSON.stringify(chaves), { mode: 0o600 });
  return chaves;
}

export function criarPush({ db, agora, chaves, assunto, enviar, registrar = console.error }) {
  const opcoes = { vapidDetails: { subject: assunto, publicKey: chaves.publicKey, privateKey: chaves.privateKey }, TTL: 24 * 3600, timeout: 8000 };
  const mandar = enviar ?? ((sub, corpo) => webpush.sendNotification(sub, corpo, opcoes));

  return {
    chavePublica: chaves.publicKey,

    async assinar(ctx, sub) {
      const endpoint = sub?.endpoint, p256dh = sub?.keys?.p256dh, auth = sub?.keys?.auth;
      if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000) throw recusar('Assinatura de notificação inválida.');
      if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) throw recusar('Assinatura de notificação inválida.');
      await db.executar(`INSERT INTO push_assinaturas (usuario_id, sessao_id, endpoint, p256dh, auth, criada_em) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (endpoint) DO UPDATE SET usuario_id = excluded.usuario_id, sessao_id = excluded.sessao_id, p256dh = excluded.p256dh, auth = excluded.auth`,
        ctx.usuario.id, ctx.sessao.id, endpoint, p256dh, auth, agora());
    },

    cancelar: (ctx, endpoint) => db.executar('DELETE FROM push_assinaturas WHERE usuario_id = ? AND endpoint = ?', ctx.usuario.id, String(endpoint ?? '')),

    temAssinatura: async ctx => Boolean(await db.um('SELECT 1 FROM push_assinaturas WHERE sessao_id = ? LIMIT 1', ctx.sessao.id)),

    // Tolerante a falhas: assinatura expirada (404/410) é descartada; outros erros só são registrados.
    async notificar(usuarioId, carga) {
      const subs = await db.todos('SELECT * FROM push_assinaturas WHERE usuario_id = ?', usuarioId);
      const corpo = JSON.stringify(carga);
      await Promise.all(subs.map(async s => {
        try {
          await mandar({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, corpo);
        } catch (e) {
          if (e?.statusCode === 404 || e?.statusCode === 410) await db.executar('DELETE FROM push_assinaturas WHERE id = ?', s.id);
          else registrar('push falhou', e?.statusCode ?? e?.message);
        }
      }));
    }
  };
}
