// Notificações push: sincronizadas com a sessão no servidor e pedidas em contexto.
import { h, folha, avisar, ehAppInstalado } from './dom.js';
import { api, sessao } from './api.js';

const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const chavePerguntado = () => `garage-rock.push.perguntado.${sessao.usuario?.id || 'anon'}`;

export function suporte() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { ok: false, motivo: ehIOS() && !ehAppInstalado()
      ? 'No iPhone, as notificações funcionam depois de instalar o app na tela de início (iOS 16.4 ou mais recente).'
      : 'Este navegador não oferece notificações push.' };
  }
  if (Notification.permission === 'denied') return { ok: false, motivo: 'As notificações estão bloqueadas nas configurações do navegador ou do aparelho.' };
  return { ok: true };
}

function chaveBinaria(base64) {
  const p = '='.repeat((4 - base64.length % 4) % 4);
  const bruto = atob((base64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bruto, c => c.charCodeAt(0));
}

function mesmaChave(sub, chaveBytes) {
  const atual = sub?.options?.applicationServerKey;
  if (!atual) return true;
  const bytes = new Uint8Array(atual);
  return bytes.length === chaveBytes.length && bytes.every((b, i) => b === chaveBytes[i]);
}

export async function ativar() {
  const s = suporte();
  if (!s.ok) throw new Error(s.motivo);
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') throw new Error('Sem permissão, os avisos continuam aparecendo dentro do app.');
  const reg = await navigator.serviceWorker.ready;
  const { chave } = await api.get('/api/push/chave');
  const chaveBytes = chaveBinaria(chave);
  let assinatura = await reg.pushManager.getSubscription();
  if (assinatura && !mesmaChave(assinatura, chaveBytes)) {
    await assinatura.unsubscribe().catch(() => {});
    assinatura = null;
  }
  assinatura ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes });
  await api.post('/api/push/assinatura', assinatura.toJSON());
}

export async function desativar() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const assinatura = await reg.pushManager?.getSubscription();
  if (assinatura) {
    await api.del('/api/push/assinatura', { endpoint: assinatura.endpoint });
    await assinatura.unsubscribe();
  }
}

// Confere tanto a assinatura local quanto se esta sessão está registrada no servidor.
export async function ativoNesteAparelho() {
  if (!suporte().ok || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return false;
  try {
    const { ativa } = await api.get('/api/push/assinatura');
    return Boolean(ativa);
  } catch {
    return false;
  }
}

// Pergunta uma única vez por conta neste aparelho; se já tiver permissão concedida, só sincroniza com o servidor.
export async function perguntarEmContexto(motivo) {
  if (!suporte().ok) return;
  if (Notification.permission === 'granted') {
    const ativo = await ativoNesteAparelho().catch(() => true);
    if (!ativo) ativar().catch(() => {});
    return;
  }
  if (localStorage.getItem(chavePerguntado()) || Notification.permission !== 'default') return;
  localStorage.setItem(chavePerguntado(), '1');
  let fechar;
  const permitir = h('button', { type: 'button', class: 'primario', onclick: async () => {
    permitir.disabled = true;
    try { await ativar(); avisar('Notificações ativadas neste aparelho.'); } catch (e) { avisar(e.message); }
    fechar();
  } }, 'Permitir notificações');
  fechar = folha('Quer ser avisado no celular?', [
    h('p', {}, motivo),
    h('p', { class: 'dica' }, 'Se preferir não, os avisos continuam aparecendo dentro do app. Dá para mudar depois em Conta.'),
    h('div', { class: 'pilha' }, permitir, h('button', { type: 'button', class: 'secundario', onclick: () => fechar() }, 'Agora não'))
  ], { compacta: true });
}
