// Casca da SPA: roteador por History API, cabeçalho, abas, contador de avisos e service worker.
import { h, avatar, avisar } from './dom.js';
import { api, sessao, atualizarSessao, ErroApi } from './api.js';
import { telaMural } from './telas/mural.js';
import { telaAnuncio } from './telas/anuncio.js';
import { telaPublicar, telaEditar } from './telas/publicar.js';
import { telaMeus, telaGerir } from './telas/meus.js';
import { telaAvisos } from './telas/avisos.js';
import { telaConversas, telaConversa } from './telas/conversas.js';
import { telaMeuPerfil, telaPerfil, telaEditarPerfil } from './telas/perfil.js';
import { telaEntrar, telaCadastro, telaPerdiAcesso, telaNovaSenha, telaConta } from './telas/conta.js';
import { telaConvite } from './telas/convite.js';
import { telaAdmin } from './telas/admin.js';
import { telaInstalar } from './telas/instalar.js';

const LOGADO = true;
const rotas = [
  ['/', telaMural, false, 'mural'],
  ['/anuncio/:id', telaAnuncio, false, 'mural'],
  ['/anuncio/:id/editar', telaEditar, LOGADO, 'meus'],
  ['/publicar', telaPublicar, LOGADO, 'meus'],
  ['/meus-anuncios', telaMeus, LOGADO, 'meus'],
  ['/meus-anuncios/:id', telaGerir, LOGADO, 'meus'],
  ['/avisos', telaAvisos, LOGADO, 'avisos'],
  ['/conversas', telaConversas, LOGADO, 'conversas'],
  ['/conversa/:id', telaConversa, LOGADO, 'conversas'],
  ['/perfil', telaMeuPerfil, LOGADO, null],
  ['/perfil/editar', telaEditarPerfil, LOGADO, null],
  ['/perfil/:id', telaPerfil, LOGADO, null],
  ['/conta', telaConta, LOGADO, null],
  ['/entrar', telaEntrar, false, null],
  ['/cadastro', telaCadastro, false, null],
  ['/perdi-acesso', telaPerdiAcesso, false, null],
  ['/nova-senha', telaNovaSenha, false, null],
  ['/convite/:token', telaConvite, LOGADO, null],
  ['/instalar', telaInstalar, false, null],
  ['/admin', telaAdmin, LOGADO, null]
].map(([padrao, tela, exigeConta, aba]) => {
  const nomes = [];
  const re = new RegExp('^' + padrao.replace(/:(\w+)/g, (_, n) => { nomes.push(n); return '([^/]+)'; }) + '/?$');
  return { re, nomes, tela, exigeConta, aba };
});

const main = document.getElementById('conteudo');
let limpezas = [];
let geracao = 0;

export function ir(caminho, { substituir = false } = {}) {
  if (substituir) history.replaceState(null, '', caminho); else history.pushState(null, '', caminho);
  return desenhar();
}

// Telas registram aqui o que precisa parar ao sair (intervalos de atualização).
export function aoSair(fn) { limpezas.push(fn); }

async function desenhar() {
  limpezas.forEach(f => f()); limpezas = [];
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  const minha = ++geracao;
  const url = new URL(location.href);
  if (sessao.restrita && url.pathname !== '/nova-senha') return ir('/nova-senha', { substituir: true });
  let alvo = null, params = {};
  for (const r of rotas) {
    const m = r.re.exec(url.pathname);
    if (m) { alvo = r; r.nomes.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); }); break; }
  }
  marcarAba(alvo?.aba);
  if (!alvo) return mostrar([h('h1', { tabindex: -1, 'data-foco': '' }, 'Página não encontrada'), h('a', { href: '/', 'data-link': '' }, 'Voltar ao mural')]);
  if (alvo.exigeConta && !sessao.usuario) return ir('/entrar?volta=' + encodeURIComponent(url.pathname + url.search), { substituir: true });
  try {
    const conteudo = await alvo.tela({ params, query: url.searchParams, ir, aoSair });
    if (minha === geracao) mostrar(conteudo);
  } catch (e) {
    if (minha !== geracao) return;
    if (e instanceof ErroApi && e.status === 401) { await atualizarSessao(); atualizarAcesso(); return ir('/entrar?volta=' + encodeURIComponent(url.pathname), { substituir: true }); }
    if (e instanceof ErroApi && e.codigo === 'trocar-senha') { sessao.restrita = true; return ir('/nova-senha', { substituir: true }); }
    mostrar([h('div', { class: 'cabecalho' }, h('h1', { tabindex: -1, 'data-foco': '' }, e.status === 404 ? 'Não encontrado' : 'Algo deu errado')),
      h('p', { class: 'dica' }, e.message), h('a', { href: '/', 'data-link': '' }, 'Voltar ao mural')]);
  }
}

function mostrar(conteudo) {
  main.replaceChildren(...[conteudo].flat(Infinity).filter(Boolean));
  window.scrollTo(0, 0);
  (main.querySelector('[data-foco]') || main).focus({ preventScroll: true });
  const titulo = main.querySelector('h1')?.textContent;
  document.title = titulo && titulo !== 'Mural' ? `${titulo} · Garage Rock` : 'Garage Rock';
}

function marcarAba(aba) {
  for (const a of document.querySelectorAll('.abas a')) {
    if (a.dataset.aba === aba) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

export function atualizarAcesso() {
  const alvo = document.getElementById('acesso');
  const u = sessao.usuario;
  alvo.replaceChildren(u && !sessao.restrita
    ? h('a', { class: 'botao-topo', href: '/perfil', 'data-link': '', 'aria-label': `Meu perfil (${u.nome})` }, avatar(u), h('span', { 'aria-hidden': 'true' }, 'Meu perfil'))
    : h('a', { class: 'botao-topo sem-avatar', href: '/entrar', 'data-link': '' }, 'Entrar'));
  atualizarContador();
}

export async function atualizarContador() {
  const n = document.getElementById('contador-avisos');
  if (!sessao.usuario || sessao.restrita) { n.hidden = true; return; }
  try {
    const { naoLidos } = await api.get('/api/avisos/contagem');
    n.hidden = !naoLidos;
    n.replaceChildren(String(naoLidos), h('span', { class: 'sr' }, ' não lidos'));
  } catch { /* sem rede: mantém o último valor */ }
}

document.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/downloads/')) return;
  e.preventDefault();
  if (url.href !== location.href) ir(url.pathname + url.search);
});
window.addEventListener('popstate', desenhar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizarContador(); });
setInterval(() => { if (!document.hidden) atualizarContador(); }, 30_000);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.tipo === 'abrir' && typeof e.data.url === 'string' && e.data.url.startsWith('/')) ir(e.data.url);
  });
}

async function iniciar() {
  document.querySelector('.abas').hidden = false;
  try { await atualizarSessao(); } catch (e) { avisar(e.message, true); }
  atualizarAcesso();
  desenhar();
}
iniciar();
