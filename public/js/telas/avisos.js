// Avisos: interesse sem mensagem (com mini-perfil) e mensagens, em tipos distintos.
import { h, cabecalho, avatar, tempo } from '../dom.js';
import { api } from '../api.js';
import { atualizarContador } from '../app.js';
import { suporte, ativoNesteAparelho } from '../notificacoes.js';

export async function telaAvisos() {
  const avisos = await api.get('/api/avisos');
  const s = suporte();
  const push = s.ok && await ativoNesteAparelho().catch(() => false);
  const itens = avisos.map(n => {
    const novo = n.lido ? null : h('span', { class: 'selo-novo' }, 'novo');
    if (n.tipo === 'interesse') {
      const sobre = n.resumo.replace(`${n.de.nome} demonstrou interesse `, 'Interesse ');
      return h('li', { class: 'aviso interesse' + (n.lido ? '' : ' novo') },
        h('p', { class: 'tipo-aviso' }, '★ Interesse sem mensagem', novo),
        h('div', { class: 'mini' }, avatar(n.de), h('span', { class: 'txt' }, h('strong', {}, n.de.nome), h('span', {}, n.de.instrumentos.join(', ')),
          h('span', { class: 'meta' }, `${sobre} · ${n.titulo} · ${tempo(n.em)}`))),
        h('div', { class: 'duas-acoes' },
          h('a', { class: 'secundario', href: `/perfil/${n.de.id}`, 'data-link': '', onclick: () => marcar(n) }, 'Ver perfil'),
          h('a', { class: 'primario', href: `/conversa/${n.contatoId}`, 'data-link': '' }, 'Conversar')));
    }
    return h('li', {}, h('a', { class: 'aviso mensagem' + (n.lido ? '' : ' novo'), href: `/conversa/${n.contatoId}`, 'data-link': '' },
      h('span', { class: 'tipo-aviso' }, '✉ Mensagem', novo),
      h('span', { class: 'mini' }, avatar(n.de), h('span', { class: 'txt' }, h('strong', {}, n.de.nome), h('span', { class: 'texto-livre' }, n.resumo),
        h('span', { class: 'meta' }, `${n.titulo} · ${tempo(n.em)}`)))));
  });
  return [
    cabecalho('Avisos'),
    h('p', { class: 'nota pequeno' }, push ? 'Notificações ativas neste aparelho. ' : 'Os avisos aparecem aqui mesmo sem notificações no celular. ',
      h('a', { href: '/conta', 'data-link': '' }, 'Configurar')),
    avisos.length ? h('ul', { class: 'pilha' }, itens) : h('p', { class: 'vazio' }, 'Nenhum aviso ainda. Quando alguém se interessar ou escrever, aparece aqui.'),
    avisos.some(n => !n.lido) ? h('button', { type: 'button', class: 'link', onclick: async e => {
      await api.post('/api/avisos/lidos', {}); e.target.remove(); atualizarContador();
      for (const n of document.querySelectorAll('.aviso.novo')) n.classList.remove('novo');
      for (const n of document.querySelectorAll('.selo-novo')) n.remove();
    } }, 'Marcar todos como lidos') : null
  ];
}

function marcar(n) {
  api.post('/api/avisos/lidos', { avisoId: n.id }).then(atualizarContador).catch(() => {});
}
