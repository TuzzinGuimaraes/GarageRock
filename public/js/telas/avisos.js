// Avisos: apenas eventos reais (candidaturas, decisões da banda e convites de formação), sem mensagens de chat.
import { h, cabecalho, avatar, tempo, avisar, erroDe } from '../dom.js';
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
      return h('li', { class: 'aviso interesse' + (n.lido ? '' : ' novo') },
        h('p', { class: 'tipo-aviso' }, '★ Nova candidatura', novo),
        h('div', { class: 'mini' }, avatar(n.de), h('span', { class: 'txt' },
          h('strong', {}, n.de.nome),
          h('span', {}, n.de.instrumentos.join(', ')),
          h('span', { class: 'meta' }, `Candidatura ${n.resumo} · ${n.titulo} · ${tempo(n.em)}`))),
        h('div', { class: 'duas-acoes' },
          h('a', { class: 'secundario', href: `/perfil/${n.de.id}`, 'data-link': '', onclick: () => marcar(n) }, 'Ver perfil'),
          h('a', { class: 'primario', href: `/conversa/${n.contatoId}`, 'data-link': '' }, 'Conversar')));
    }
    if (n.tipo === 'decisao') {
      const rotulo = n.resumo === 'aprovado' ? '✓ Candidatura aprovada'
        : n.resumo === 'recusado' ? 'Atualização da candidatura'
        : 'Candidatura reaberta';
      const texto = n.resumo === 'aprovado' ? `${n.titulo} aprovou você para avançar.`
        : n.resumo === 'recusado' ? `${n.titulo} seguiu com outro perfil desta vez.`
        : `${n.titulo} colocou sua candidatura de volta em análise.`;
      return h('li', {}, h('a', {
        class: `aviso decisao ${n.resumo}${n.lido ? '' : ' novo'}`,
        href: `/conversa/${n.contatoId}`, 'data-link': ''
      },
        h('span', { class: 'tipo-aviso' }, rotulo, novo),
        h('span', { class: 'mini' }, avatar(n.de), h('span', { class: 'txt' },
          h('strong', {}, n.titulo),
          h('span', {}, texto),
          h('span', { class: 'meta' }, tempo(n.em))))));
    }
    return h('li', {}, h('a', {
      class: 'aviso convite' + (n.lido ? '' : ' novo'),
      href: `/meus-anuncios/${n.anuncioId}`, 'data-link': '', onclick: () => marcar(n)
    },
      h('span', { class: 'tipo-aviso' }, '♪ Convite de formação', novo),
      h('span', { class: 'mini' }, avatar(n.de), h('span', { class: 'txt' },
        h('strong', {}, n.titulo),
        h('span', {}, `${n.de.nome} ${n.resumo}. Confirme o vínculo em Meu anúncio.`),
        h('span', { class: 'meta' }, tempo(n.em))))));
  });
  return [
    cabecalho('Avisos'),
    h('p', { class: 'nota pequeno' }, push ? 'Notificações ativas neste aparelho. ' : 'Candidaturas, aprovações e convites aparecem aqui. ',
      h('a', { href: '/conta', 'data-link': '' }, 'Configurar')),
    avisos.length ? h('ul', { class: 'pilha' }, itens) : h('p', { class: 'vazio' }, 'Nenhum aviso ainda. Novas candidaturas, aprovações e convites aparecem aqui.'),
    avisos.some(n => !n.lido) ? h('button', { type: 'button', class: 'link', onclick: async e => {
      try {
        await api.post('/api/avisos/lidos', {});
        e.target.remove();
        atualizarContador();
        for (const el of document.querySelectorAll('.aviso.novo')) el.classList.remove('novo');
        for (const el of document.querySelectorAll('.selo-novo')) el.remove();
      } catch (ex) { avisar(erroDe(ex), true); }
    } }, 'Marcar todos como lidos') : null
  ];
}

function marcar(n) {
  api.post('/api/avisos/lidos', { avisoId: n.id }).then(atualizarContador).catch(() => {});
}
