// Web Push (VAPID) com Drizzle ORM.
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import { and, eq } from 'drizzle-orm';
import { pushAssinaturas } from './db/schema.ts';
import type { Banco } from './db/index.ts';
import type { Config } from './config.ts';
import type { ContextoSessao } from './dominio/contas.ts';
import { validar } from './erros.ts';
import { pushAssinaturaSchema } from '../shared/schemas.ts';

export interface ChavesVapid {
  publicKey: string;
  privateKey: string;
}

export interface CargaPush {
  titulo: string;
  corpo: string;
  url: string;
}

export function chavesVapid(config: Config): ChavesVapid {
  if (config.vapid.publica && config.vapid.privada) {
    return { publicKey: config.vapid.publica, privateKey: config.vapid.privada };
  }
  if (config.producao) throw new Error('Defina VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY (gere com: npm run admin -- vapid).');
  const arquivo = path.join(config.dados, 'vapid.json');
  if (fs.existsSync(arquivo)) return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  const chaves = webpush.generateVAPIDKeys();
  fs.mkdirSync(config.dados, { recursive: true });
  fs.writeFileSync(arquivo, JSON.stringify(chaves), { mode: 0o600 });
  return chaves;
}

export interface ServicoPush {
  chavePublica: string;
  assinar(ctx: ContextoSessao, sub: unknown): Promise<void>;
  cancelar(ctx: ContextoSessao, endpoint: unknown): Promise<void>;
  temAssinatura(ctx: ContextoSessao): Promise<boolean>;
  notificar(usuarioId: number, carga: CargaPush): Promise<void>;
}

export function criarPush({
  db,
  agora,
  chaves,
  assunto,
  enviar,
  registrar = console.error
}: {
  db: Banco;
  agora: () => number;
  chaves: ChavesVapid;
  assunto: string;
  enviar?: (sub: webpush.PushSubscription, corpo: string) => Promise<unknown>;
  registrar?: (...args: unknown[]) => void;
}): ServicoPush {
  const opcoes: webpush.RequestOptions = {
    vapidDetails: { subject: assunto, publicKey: chaves.publicKey, privateKey: chaves.privateKey },
    TTL: 24 * 3600,
    timeout: 8000
  };
  const mandar = enviar ?? ((sub, corpo) => webpush.sendNotification(sub, corpo, opcoes));

  return {
    chavePublica: chaves.publicKey,

    async assinar(ctx, sub) {
      const d = validar(pushAssinaturaSchema, sub);
      await db.orm.insert(pushAssinaturas).values({
        usuarioId: ctx.usuario.id,
        sessaoId: ctx.sessao.id,
        endpoint: d.endpoint,
        p256dh: d.keys.p256dh,
        auth: d.keys.auth,
        criadaEm: agora()
      }).onConflictDoUpdate({
        target: pushAssinaturas.endpoint,
        set: {
          usuarioId: ctx.usuario.id,
          sessaoId: ctx.sessao.id,
          p256dh: d.keys.p256dh,
          auth: d.keys.auth
        }
      });
    },

    async cancelar(ctx, endpoint) {
      await db.orm.delete(pushAssinaturas).where(
        and(eq(pushAssinaturas.usuarioId, ctx.usuario.id), eq(pushAssinaturas.endpoint, String(endpoint ?? '')))
      );
    },

    async temAssinatura(ctx) {
      const [row] = await db.orm.select({ id: pushAssinaturas.id })
        .from(pushAssinaturas)
        .where(eq(pushAssinaturas.sessaoId, ctx.sessao.id))
        .limit(1);
      return Boolean(row);
    },

    async notificar(usuarioId, carga) {
      const subs = await db.orm.select().from(pushAssinaturas).where(eq(pushAssinaturas.usuarioId, usuarioId));
      const corpo = JSON.stringify(carga);
      await Promise.all(subs.map(async s => {
        try {
          await mandar({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, corpo);
        } catch (e: unknown) {
          const err = e as { statusCode?: number; message?: string };
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await db.orm.delete(pushAssinaturas).where(eq(pushAssinaturas.id, s.id));
          } else {
            registrar('push falhou', err?.statusCode ?? err?.message);
          }
        }
      }));
    }
  };
}
