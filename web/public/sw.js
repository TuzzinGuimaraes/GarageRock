// Service worker v3 (Vite React PWA): cache leve da casca + notificações push com renotify e badge monocromático.
// A API nunca é servida do cache: o cache reativo vive no TanStack Query.
const VERSAO = 'garage-rock-v3';
const CASCA = ['/', '/manifest.webmanifest', '/icones/icone.svg', '/icones/icone-192.png', '/icones/badge-96.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/downloads/')) return;
  const navegacao = e.request.mode === 'navigate';
  // Assets com hash do Vite (/assets/*): cache-first (instantâneo). Navegação/casca: network-first.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
      if (r.ok) {
        const copia = r.clone();
        e.waitUntil(caches.open(VERSAO).then(c => c.put(e.request, copia)));
      }
      return r;
    })));
    return;
  }
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && (navegacao || CASCA.includes(url.pathname))) {
      const copia = r.clone();
      e.waitUntil(caches.open(VERSAO).then(c => c.put(navegacao ? '/' : e.request, copia)));
    }
    return r;
  }).catch(async () => (await caches.match(navegacao ? '/' : e.request)) || Response.error()));
});

self.addEventListener('push', e => {
  let dados = {};
  try { dados = e.data?.json() ?? {}; } catch { dados = { titulo: 'Garage Rock', corpo: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(dados.titulo || 'Garage Rock', {
    body: dados.corpo || '',
    icon: '/icones/icone-192.png',
    badge: '/icones/badge-96.png',
    renotify: true,
    data: { url: typeof dados.url === 'string' && dados.url.startsWith('/') ? dados.url : '/avisos' },
    tag: dados.url || 'garage-rock'
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/avisos';
  e.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const aberta = janelas.find(j => new URL(j.url).origin === location.origin);
    if (aberta) { await aberta.focus(); aberta.postMessage({ tipo: 'abrir', url }); return; }
    await self.clients.openWindow(url);
  })());
});
