// Web Push sincronizado com a sessão no servidor (/api/push/assinatura).
import { api } from './api.ts';
import { ehAppInstalado } from './formato.ts';

const ehIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const chavePerguntado = (usuarioId?: number) => `garage-rock.push.perguntado.${usuarioId || 'anon'}`;

export function suportePush(): { ok: true } | { ok: false; motivo: string } {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return {
      ok: false,
      motivo: ehIOS() && !ehAppInstalado()
        ? 'No iPhone, as notificações funcionam depois de instalar o app na tela de início (iOS 16.4 ou mais recente).'
        : 'Este navegador não oferece notificações push.'
    };
  }
  if (Notification.permission === 'denied') {
    return { ok: false, motivo: 'As notificações estão bloqueadas nas configurações do navegador ou do aparelho.' };
  }
  return { ok: true };
}

function chaveBinaria(base64: string): Uint8Array<ArrayBuffer> {
  const p = '='.repeat((4 - base64.length % 4) % 4);
  const bruto = atob((base64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  const buf = new ArrayBuffer(bruto.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bruto.length; i++) out[i] = bruto.charCodeAt(i);
  return out;
}

function mesmaChave(sub: PushSubscription, chaveBytes: Uint8Array): boolean {
  const atual = sub.options?.applicationServerKey;
  if (!atual) return true;
  const bytes = new Uint8Array(atual);
  return bytes.length === chaveBytes.length && bytes.every((b, i) => b === chaveBytes[i]);
}

export async function ativarPush(): Promise<void> {
  const s = suportePush();
  if (!s.ok) throw new Error(s.motivo);
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') throw new Error('Sem permissão, os avisos continuam aparecendo dentro do app.');
  const reg = await navigator.serviceWorker.ready;
  const { chave } = await api.get<{ chave: string }>('/api/push/chave');
  const chaveBytes = chaveBinaria(chave);
  let assinatura = await reg.pushManager.getSubscription();
  if (assinatura && !mesmaChave(assinatura, chaveBytes)) {
    await assinatura.unsubscribe().catch(() => {});
    assinatura = null;
  }
  assinatura ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes });
  await api.post('/api/push/assinatura', assinatura.toJSON());
}

export async function desativarPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const assinatura = await reg.pushManager?.getSubscription();
  if (assinatura) {
    await api.del('/api/push/assinatura', { endpoint: assinatura.endpoint });
    await assinatura.unsubscribe();
  }
}

export async function pushAtivoNesteAparelho(): Promise<boolean> {
  if (!suportePush().ok || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return false;
  try {
    const { ativa } = await api.get<{ ativa: boolean }>('/api/push/assinatura');
    return Boolean(ativa);
  } catch {
    return false;
  }
}
