// Conversas: uma por anúncio e candidato. Nome da banda em destaque; triagem e status sincronizados.
import { h, cabecalho, voltar, avatar, tempo, juntar, confirmarFolha, seloCandidatura, avisar, erroDe } from '../dom.js';
import { api, sessao } from '../api.js';
import { atualizarContador } from '../app.js';
import { denunciar } from '../denuncia.js';

export async function telaConversas() {
  const conversas = await api.get('/api/conversas');
  return [
    cabecalho('Conversas'),
    h('p', { class: 'dica' }, 'Uma conversa por anúncio com cada candidato.'),
    conversas.length ? h('ul', { class: 'pilha' }, conversas.map(c => h('li', {}, h('a', { class: 'conversa-item' + (c.naoLidos ? ' novo' : ''), href: `/conversa/${c.id}`, 'data-link': '' },
      avatar(c.outro),
      h('span', { class: 'txt' },
        h('strong', { class: 'banda condensada' }, c.anuncio.titulo),
        h('span', { class: 'pessoa' }, (c.souAutor ? 'Candidato: ' : 'Com ') + c.outro.nome + (c.souAutor ? ' · seu anúncio' : '')),
        seloCandidatura(c.estadoCandidatura),
        h('span', { class: 'previa' }, c.ultima ? `${c.ultima.de === sessao.usuario.id ? 'Você' : c.outro.nome}: ${c.ultima.texto}`
          : c.decisao === 'recusado' ? 'Candidatura encerrada pela banda'
          : c.encerrado ? 'Contato encerrado'
          : c.ativos.length ? 'Candidatura enviada · ninguém escreveu ainda' : 'Nenhuma mensagem')),
      c.naoLidos ? h('span', { class: 'contador' }, String(c.naoLidos), h('span', { class: 'sr' }, ' não lidas')) : null))))
      : h('p', { class: 'vazio' }, 'Nenhuma conversa ainda. Ela aparece quando alguém se candidata.')
  ];
}

function textoCandidatura(conv) {
  const quem = conv.souAutor ? `Candidatura de ${conv.outro.nome}` : 'Sua candidatura';
  const insts = conv.porVaga ? conv.ativos.filter(Boolean) : (conv.instrumentosOferecidos || []);
  if (conv.ativos.length) return `${quem}: ${insts.length ? juntar(insts) : 'formação em aberto'}`;
  const ultimo = conv.eventos.filter(e => e.tipo !== 'mensagem').at(-1);
  return ultimo?.tipo === 'retirada' ? `${quem} foi retirada. A conversa continua.` : 'Vaga preenchida ou fechada. A conversa continua.';
}

export async function telaConversa({ params, ir, aoSair }) {
  const id = Number(params.id);
  let conv = await api.get('/api/conversas/' + encodeURIComponent(params.id));
  const eu = sessao.usuario.id;
  const lista = h('ol', { class: 'mensagens', 'aria-label': 'Mensagens', 'aria-live': 'polite' });
  const faixa = h('div', { class: 'faixa' });
  const blocoDecisao = h('div', { class: 'pilha' });
  const estado = h('div', { class: 'pilha' });

  const recarregar = () => ir(location.pathname, { substituir: true });
  async function marcarLido() { await api.post(`/api/conversas/${id}/lida`, {}).catch(() => {}); atualizarContador(); }
  const rolarParaFim = () => requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));

  function desenharEstado() {
    estado.replaceChildren();
    if (conv.decisao === 'recusado') {
      estado.append(h('p', { class: 'alerta' }, conv.souAutor
        ? `Você marcou ${conv.outro.nome} como não selecionado. Novas mensagens ficam bloqueadas até reconsiderar.`
        : 'A banda seguiu com outro perfil desta vez. Novas mensagens nesta conversa foram encerradas.'));
    }
    if (conv.encerrado) {
      estado.append(h('p', { class: 'alerta' }, conv.encerrado === 'eu'
        ? 'Você encerrou este contato. Só você pode reabrir.'
        : `${conv.outro.nome} encerrou este contato. Não é possível enviar mensagens.`));
    }
    if (conv.bloqueio) {
      estado.append(h('p', { class: 'alerta' }, conv.bloqueio === 'eu'
        ? `Você bloqueou ${conv.outro.nome}.`
        : 'Não é possível enviar mensagens para esta conta.'));
    }
    compositor.hidden = Boolean(conv.decisao === 'recusado' || conv.encerrado || conv.bloqueio);

    blocoDecisao.replaceChildren();
    if (conv.souAutor && !conv.bloqueio) {
      const decidir = async (decisao, msg, conf) => {
        if (conf && !await confirmarFolha(conf)) return;
        await executar(() => api.post(`/api/conversas/${id}/decisao`, { decisao }), msg);
      };
      blocoDecisao.append(h('div', { class: 'duas-acoes' },
        conv.decisao === 'aprovado'
          ? h('button', { type: 'button', class: 'secundario', onclick: () => decidir('pendente', 'Candidato voltou para em análise.') }, 'Voltar p/ análise')
          : h('button', { type: 'button', class: 'aprovar', onclick: () => decidir('aprovado', `${conv.outro.nome} aprovado! O candidato recebeu um aviso.`) }, 'Aprovar candidato'),
        conv.decisao === 'recusado'
          ? h('button', { type: 'button', class: 'secundario', onclick: () => decidir('pendente', 'Candidatura reaberta.') }, 'Reconsiderar')
          : h('button', { type: 'button', class: 'perigo', onclick: () => decidir('recusado', `${conv.outro.nome} foi avisado que a banda seguiu com outro perfil.`, {
              titulo: `Não selecionar ${conv.outro.nome}?`,
              mensagem: 'A pessoa recebe um aviso claro e novas mensagens ficam bloqueadas. Você pode reconsiderar depois.',
              textoConfirmar: 'Não selecionar',
              perigo: true
            }) }, 'Não selecionar')));
    }
  }

  function desenharEventos() {
    faixa.replaceChildren(
      h('div', { class: 'linha' }, seloCandidatura(conv.estadoCandidatura)),
      h('p', {}, textoCandidatura(conv)));
    const msgs = conv.eventos.filter(e => e.tipo === 'mensagem');
    lista.replaceChildren(...conv.eventos.map(e => {
      if (e.tipo === 'interesse') {
        const quem = e.de === eu ? 'Você se candidatou' : `${conv.outro.nome} se candidatou`;
        return h('li', { class: 'evento' }, `★ ${quem} ${e.instrumentos.length ? 'para ' + juntar(e.instrumentos) : 'na formação em aberto'}, sem mensagem · ${tempo(e.em)}`);
      }
      if (e.tipo === 'retirada') return h('li', { class: 'evento' }, `↩ ${e.de === eu ? 'Você retirou' : conv.outro.nome + ' retirou'} a candidatura · ${tempo(e.em)}`);
      const minha = e.de === eu;
      return h('li', { class: minha ? 'minha' : '' }, h('span', { class: 'sr' }, minha ? 'Você: ' : `${conv.outro.nome}: `), h('span', { class: 'texto-livre' }, e.texto),
        h('span', { class: 'quando' }, tempo(e.em),
          minha ? null : [' · ', h('button', { type: 'button', class: 'denunciar', onclick: () => {
            const idx = msgs.findIndex(m => m.id === e.id);
            const inicio = Math.max(0, idx - 5);
            const aoRedor = msgs.slice(inicio, inicio + 11).filter(m => m.id !== e.id).slice(0, 10);
            denunciar({
              alvoTipo: 'mensagem', alvoId: e.id,
              rotulo: `Mensagem de ${conv.outro.nome}: “${e.texto.slice(0, 120)}”`,
              mensagensDeContexto: aoRedor.map(m => ({ id: m.id, texto: m.texto, autor: m.de === eu ? 'Você' : conv.outro.nome }))
            });
          } }, 'Denunciar')]));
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
      desenharEstado();
      rolarParaFim();
      texto.focus();
    } catch (ex) { avisar(erroDe(ex), true); }
    enviar.disabled = false;
  } }, texto, enviar);

  const acoes = h('div', { class: 'linha' },
    conv.encerrado === 'eu' ? h('button', { type: 'button', class: 'secundario', onclick: () => executar(() => api.post(`/api/conversas/${id}/reabrir`), 'Contato reaberto.') }, 'Reabrir contato')
      : !conv.encerrado && conv.decisao !== 'recusado' ? h('button', { type: 'button', class: 'secundario', onclick: async () => {
          if (await confirmarFolha({ titulo: 'Encerrar contato?', mensagem: `Encerrar a conversa com ${conv.outro.nome} sobre ${conv.anuncio.titulo}? Só você poderá reabrir.`, textoConfirmar: 'Encerrar contato', perigo: true })) {
            await executar(() => api.post(`/api/conversas/${id}/encerrar`), 'Contato encerrado.');
          }
        } }, 'Encerrar contato') : null,
    conv.bloqueio === 'eu' ? h('button', { type: 'button', class: 'secundario', onclick: () => executar(() => api.del('/api/bloqueios/' + conv.outro.id), 'Desbloqueado.') }, 'Desbloquear')
      : h('button', { type: 'button', class: 'perigo', onclick: async () => {
          if (await confirmarFolha({ titulo: `Bloquear ${conv.outro.nome}?`, mensagem: 'Esta conta não poderá mais entrar em contato com você em nenhum anúncio.', textoConfirmar: 'Bloquear conta', perigo: true })) {
            await executar(() => api.post('/api/bloqueios', { usuarioId: conv.outro.id }), 'Conta bloqueada.');
          }
        } }, 'Bloquear'),
    h('button', { type: 'button', class: 'link', onclick: () => denunciar({ alvoTipo: 'perfil', alvoId: conv.outro.id, rotulo: `Perfil de ${conv.outro.nome}` }) }, 'Denunciar perfil'));

  async function executar(fn, msg) { try { await fn(); avisar(msg); await recarregar(); } catch (e) { avisar(erroDe(e), true); } }

  desenharEventos();
  desenharEstado();
  marcarLido();
  if (conv.eventos.some(e => e.tipo === 'mensagem')) rolarParaFim();

  // Atualização periódica sem sobrepor requisições, sincronizando mensagens e estados.
  let emAndamento = false;
  const intervalo = setInterval(async () => {
    if (document.hidden || emAndamento) return;
    emAndamento = true;
    try {
      const novo = await api.get('/api/conversas/' + id);
      const mudouEventos = novo.eventos.length !== conv.eventos.length || novo.ativos.join() !== conv.ativos.join();
      const mudouEstado = novo.decisao !== conv.decisao || novo.estadoCandidatura !== conv.estadoCandidatura || novo.encerrado !== conv.encerrado || novo.bloqueio !== conv.bloqueio;
      if (mudouEventos || mudouEstado) {
        conv = novo;
        desenharEventos();
        desenharEstado();
        if (mudouEventos) { marcarLido(); rolarParaFim(); }
      }
    } catch { /* tenta de novo no próximo ciclo */ }
    emAndamento = false;
  }, 5000);
  aoSair(() => clearInterval(intervalo));

  return [
    voltar('/conversas', 'Conversas'),
    h('div', { class: 'cab-conversa' }, avatar(conv.outro),
      h('div', { class: 'txt' },
        h('h1', { tabindex: -1, 'data-foco': '' }, h('a', { href: `/anuncio/${conv.anuncio.id}`, 'data-link': '', class: 'sem-sublinhado' }, conv.anuncio.titulo)),
        h('p', { class: 'meta' }, (conv.souAutor ? 'Candidato: ' : 'Com ') + conv.outro.nome)),
      h('a', { class: 'secundario', href: `/perfil/${conv.outro.id}`, 'data-link': '' }, 'Ver perfil')),
    faixa,
    blocoDecisao,
    !conv.souAutor && conv.ativos.length && !conv.encerrado && conv.decisao !== 'recusado' ? h('button', { type: 'button', class: 'link', onclick: async () => {
      if (await confirmarFolha({ titulo: 'Retirar candidatura?', mensagem: 'Você sai da lista de candidatos ativos, mas o histórico da conversa continua.', textoConfirmar: 'Retirar candidatura', perigo: true })) {
        await executar(() => api.del(`/api/anuncios/${conv.anuncio.id}/interesse`), 'Candidatura retirada.');
      }
    } }, 'Retirar minha candidatura') : null,
    estado,
    h('details', { class: 'mais' }, h('summary', {}, '⋯ Mais ações'), acoes),
    lista,
    compositor
  ];
}
