// Conversas: uma por anúncio e par de pessoas. Qualquer lado pode escrever primeiro.
import { h, cabecalho, voltar, avatar, tempo, juntar, avisar, erroDe } from '../dom.js';
import { api, sessao } from '../api.js';
import { atualizarContador } from '../app.js';
import { denunciar } from '../denuncia.js';

export async function telaConversas() {
  const conversas = await api.get('/api/conversas');
  return [
    cabecalho('Conversas'),
    h('p', { class: 'dica' }, 'Uma conversa por anúncio com cada pessoa.'),
    conversas.length ? h('ul', { class: 'pilha' }, conversas.map(c => h('li', {}, h('a', { class: 'conversa-item' + (c.naoLidos ? ' novo' : ''), href: `/conversa/${c.id}`, 'data-link': '' },
      avatar(c.outro),
      h('span', { class: 'txt' }, h('strong', {}, c.outro.nome), h('span', { class: 'meta' }, c.anuncio.titulo + (c.souAutor ? ' · seu anúncio' : '')),
        h('span', { class: 'previa' }, c.ultima ? `${c.ultima.de === sessao.usuario.id ? 'Você' : c.outro.nome}: ${c.ultima.texto}`
          : c.encerrado ? 'Contato encerrado' : c.ativos.length ? 'Interesse sem mensagem · ninguém escreveu ainda' : 'Nenhuma mensagem')),
      c.naoLidos ? h('span', { class: 'contador' }, String(c.naoLidos), h('span', { class: 'sr' }, ' não lidos')) : null))))
      : h('p', { class: 'vazio' }, 'Nenhuma conversa. Ela aparece quando alguém demonstra interesse.')
  ];
}

function textoInteresse(conv) {
  const quem = conv.souAutor ? `Interesse de ${conv.outro.nome}` : 'Seu interesse';
  if (conv.ativos.length) return `${quem}: ${conv.porVaga ? juntar(conv.ativos) : 'no anúncio'}`;
  const ultimo = conv.eventos.filter(e => e.tipo !== 'mensagem').at(-1);
  return ultimo?.tipo === 'retirada' ? `${quem} foi retirado. A conversa continua.` : 'Sem interesse ativo (vaga fechada ou preenchida). A conversa continua.';
}

export async function telaConversa({ params, ir, aoSair }) {
  const id = Number(params.id);
  let conv = await api.get('/api/conversas/' + id);
  const eu = sessao.usuario.id;
  const lista = h('ol', { class: 'mensagens', 'aria-label': 'Mensagens', 'aria-live': 'polite' });
  const faixa = h('p', { class: 'faixa' });
  const estado = h('div', { class: 'pilha' });

  const recarregar = () => ir(location.pathname, { substituir: true });
  async function marcarLido() { await api.post('/api/avisos/lidos', { contatoId: id }).catch(() => {}); atualizarContador(); }

  function desenharEventos() {
    faixa.replaceChildren(h('span', { 'aria-hidden': 'true' }, '★ '), textoInteresse(conv));
    const msgs = conv.eventos.filter(e => e.tipo === 'mensagem');
    lista.replaceChildren(...conv.eventos.map(e => {
      if (e.tipo === 'interesse') {
        const quem = e.de === eu ? 'Você demonstrou' : `${conv.outro.nome} demonstrou`;
        return h('li', { class: 'evento' }, `★ ${quem} interesse ${e.instrumentos.length ? 'em ' + juntar(e.instrumentos) : 'no anúncio'}, sem mensagem · ${tempo(e.em)}`);
      }
      if (e.tipo === 'retirada') return h('li', { class: 'evento' }, `↩ ${e.de === eu ? 'Você retirou' : conv.outro.nome + ' retirou'} o interesse · ${tempo(e.em)}`);
      const minha = e.de === eu;
      return h('li', { class: minha ? 'minha' : '' }, h('span', { class: 'sr' }, minha ? 'Você: ' : `${conv.outro.nome}: `), h('span', { class: 'texto-livre' }, e.texto),
        h('span', { class: 'quando' }, tempo(e.em),
          minha ? null : [' · ', h('button', { type: 'button', class: 'denunciar', onclick: () => denunciar({ alvoTipo: 'mensagem', alvoId: e.id,
            rotulo: `Mensagem de ${conv.outro.nome}: “${e.texto.slice(0, 120)}”`,
            mensagensDeContexto: msgs.filter(m => m.id !== e.id).slice(-10).map(m => ({ id: m.id, texto: m.texto, autor: m.de === eu ? 'Você' : conv.outro.nome })) }) }, 'Denunciar')]));
    }));
    if (!msgs.length) lista.append(h('li', { class: 'evento' }, `Nenhuma mensagem ainda. Você pode escrever primeiro ou esperar ${conv.outro.nome}.`));
  }

  const texto = h('textarea', { name: 'texto', maxlength: 2000, rows: 1, placeholder: 'Escreva uma mensagem', 'aria-label': `Mensagem para ${conv.outro.nome}`, enterkeyhint: 'send' });
  const enviar = h('button', { type: 'submit', class: 'primario' }, 'Enviar');
  const compositor = h('form', { class: 'compositor', onsubmit: async e => {
    e.preventDefault();
    if (!texto.value.trim()) return;
    enviar.disabled = true;
    try {
      await api.post(`/api/conversas/${id}/mensagens`, { texto: texto.value });
      texto.value = '';
      conv = await api.get('/api/conversas/' + id);
      desenharEventos();
      texto.focus();
    } catch (ex) { avisar(erroDe(ex), true); }
    enviar.disabled = false;
  } }, texto, enviar);

  if (conv.encerrado) estado.append(h('p', { class: 'alerta' }, conv.encerrado === 'eu' ? 'Você encerrou este contato com “Não tenho interesse”. Só você pode reabrir.' : `${conv.outro.nome} encerrou este contato. Não é possível enviar mensagens.`));
  if (conv.bloqueio) estado.append(h('p', { class: 'alerta' }, conv.bloqueio === 'eu' ? `Você bloqueou ${conv.outro.nome}.` : 'Não é possível enviar mensagens para esta conta.'));
  compositor.hidden = Boolean(conv.encerrado || conv.bloqueio);

  const acoes = h('div', { class: 'linha' },
    conv.encerrado === 'eu' ? h('button', { type: 'button', class: 'secundario', onclick: async () => { await executar(() => api.post(`/api/conversas/${id}/reabrir`), 'Contato reaberto.'); } }, 'Reabrir contato')
      : !conv.encerrado ? h('button', { type: 'button', class: 'secundario', onclick: async () => {
          if (confirm(`Encerrar o contato com ${conv.outro.nome} sobre este anúncio? Só você poderá reabrir.`)) await executar(() => api.post(`/api/conversas/${id}/encerrar`), 'Contato encerrado.');
        } }, 'Não tenho interesse') : null,
    conv.bloqueio === 'eu' ? h('button', { type: 'button', class: 'secundario', onclick: () => executar(() => api.del('/api/bloqueios/' + conv.outro.id), 'Desbloqueado.') }, 'Desbloquear')
      : h('button', { type: 'button', class: 'perigo', onclick: async () => {
          if (confirm(`Bloquear ${conv.outro.nome}? A conta não poderá mais entrar em contato com você em nenhum anúncio.`)) await executar(() => api.post('/api/bloqueios', { usuarioId: conv.outro.id }), 'Conta bloqueada.');
        } }, 'Bloquear'),
    h('button', { type: 'button', class: 'link', onclick: () => denunciar({ alvoTipo: 'perfil', alvoId: conv.outro.id, rotulo: `Perfil de ${conv.outro.nome}` }) }, 'Denunciar perfil'));

  async function executar(fn, msg) { try { await fn(); avisar(msg); await recarregar(); } catch (e) { avisar(erroDe(e), true); } }

  desenharEventos();
  marcarLido();
  // Atualização periódica enquanto a conversa está aberta.
  const intervalo = setInterval(async () => {
    if (document.hidden) return;
    try {
      const novo = await api.get('/api/conversas/' + id);
      if (novo.eventos.length !== conv.eventos.length || novo.ativos.join() !== conv.ativos.join()) { conv = novo; desenharEventos(); marcarLido(); }
    } catch { /* tenta de novo no próximo ciclo */ }
  }, 5000);
  aoSair(() => clearInterval(intervalo));

  return [
    voltar('/conversas', 'Conversas'),
    h('div', { class: 'cab-conversa' }, avatar(conv.outro),
      h('div', { class: 'txt' }, h('h1', { tabindex: -1, 'data-foco': '' }, conv.outro.nome),
        h('p', { class: 'meta' }, 'Sobre: ', h('a', { href: `/anuncio/${conv.anuncio.id}`, 'data-link': '' }, conv.anuncio.titulo))),
      h('a', { class: 'secundario', href: `/perfil/${conv.outro.id}`, 'data-link': '' }, 'Ver perfil')),
    faixa,
    !conv.souAutor && conv.ativos.length && !conv.encerrado ? h('button', { type: 'button', class: 'link', onclick: () => {
      if (confirm('Retirar seu interesse? Ninguém será avisado e a conversa continua.')) executar(() => api.del(`/api/anuncios/${conv.anuncio.id}/interesse`), 'Interesse retirado, sem novo aviso.');
    } }, 'Retirar meu interesse') : null,
    estado,
    h('details', { class: 'mais' }, h('summary', {}, '⋯ Mais ações'), acoes),
    lista,
    compositor
  ];
}
