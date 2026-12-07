// Notificações push: pedidas em contexto (após a primeira publicação ou o primeiro interesse).
// A caixa de avisos dentro do app funciona com ou sem esta permissão.
import { h, folha, avisar } from './dom.js';
import { api } from './api.js';

const CHAVE_PERGUNTADO = 'garage-rock.push.perguntado';
const ehIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function suporte() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { ok: false, motivo: ehIOS() && !instalado()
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

export async function ativar() {
  const s = suporte();
  if (!s.ok) throw new Error(s.motivo);
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') throw new Error('Sem permissão, os avisos continuam aparecendo dentro do app.');
  const reg = await navigator.serviceWorker.ready;
  const { chave } = await api.get('/api/push/chave');
  const assinatura = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBinaria(chave) });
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

export async function ativoNesteAparelho() {
  if (!suporte().ok || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.ready;
  return Boolean(await reg.pushManager.getSubscription());
}

// Pergunta uma única vez por aparelho, no momento em que o aviso passa a fazer sentido.
export function perguntarEmContexto(motivo) {
  if (localStorage.getItem(CHAVE_PERGUNTADO) || !suporte().ok || Notification.permission !== 'default') return;
  localStorage.setItem(CHAVE_PERGUNTADO, '1');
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
  ]);
}
