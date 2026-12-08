// Mural público: bandas/projetos buscando integrantes, filtros leves em folha inferior.
import { h, tempo, folha, erroDe, ehAppInstalado } from '../dom.js';
import { api, obterCatalogo, sessao } from '../api.js';

export async function telaMural() {
  const catalogo = await obterCatalogo();
  // Filtros não ficam salvos em localStorage: atualizar a página redefine tudo.
  const filtros = { instrumento: '', estilo: '' };
  const lista = h('div', { 'aria-live': 'polite' });
  const contagem = h('p', { class: 'contagem' });
  let geracao = 0;

  function botaoFiltro(chave, rotulo, opcoes, vazioTxt) {
    const valorSpan = h('span', {}, vazioTxt);
    const btn = h('button', {
      type: 'button', class: 'filtro-btn',
      'aria-label': `${rotulo}: ${vazioTxt}`,
      onclick: () => abrirPicker(chave, rotulo, opcoes, vazioTxt)
    },
      h('span', { class: 'rotulo' }, rotulo),
      h('span', { class: 'valor' }, valorSpan, h('span', { 'aria-hidden': 'true' }, '▾')));
    return {
      btn,
      sincronizar() {
        const v = filtros[chave];
        valorSpan.textContent = v || vazioTxt;
        btn.classList.toggle('ativo', Boolean(v));
        btn.setAttribute('aria-label', `${rotulo}: ${v || vazioTxt}`);
      }
    };
  }

  function abrirPicker(chave, rotulo, opcoes, vazioTxt) {
    let fechar;
    const itens = [['', vazioTxt], ...opcoes.map(o => [o, o])];
    const listaOpcoes = h('div', { class: 'opcoes-filtro' }, itens.map(([val, texto]) => {
      const ativo = filtros[chave] === val;
      return h('button', {
        type: 'button', 'aria-pressed': String(ativo),
        onclick: () => {
          filtros[chave] = val;
          fechar();
          atualizar();
        }
      }, h('span', {}, texto), ativo ? h('span', { 'aria-hidden': 'true' }, '✓') : null);
    }));
    fechar = folha(`Filtrar por ${rotulo.toLowerCase()}`, listaOpcoes, { compacta: true });
  }

  const fInst = botaoFiltro('instrumento', 'Instrumento', catalogo.instrumentos, 'Qualquer');
  const fEst = botaoFiltro('estilo', 'Estilo', catalogo.estilos, 'Todos');
  const limpar = h('button', {
    type: 'button', class: 'link',
    onclick: () => { filtros.instrumento = ''; filtros.estilo = ''; atualizar(); }
  }, 'Limpar filtros');

  const form = h('div', { class: 'filtros', role: 'search', 'aria-label': 'Filtrar anúncios' },
    h('div', { class: 'duas' }, fInst.btn, fEst.btn),
    limpar);

  async function atualizar() {
    fInst.sincronizar();
    fEst.sincronizar();
    limpar.hidden = !filtros.instrumento && !filtros.estilo;
    const minha = ++geracao;
    const q = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v));
    let anuncios;
    try {
      anuncios = await api.get('/api/anuncios' + (q.size ? '?' + q : ''));
    } catch (e) {
      if (minha === geracao) lista.replaceChildren(h('p', { class: 'vazio' }, erroDe(e)));
      return;
    }
    if (minha !== geracao) return;
    contagem.textContent = `${anuncios.length} anúncio${anuncios.length === 1 ? '' : 's'} · mais recentes primeiro`;
    lista.replaceChildren(anuncios.length
      ? h('ul', { class: 'pilha' }, anuncios.map(a => h('li', {}, cartao(a))))
      : h('p', { class: 'vazio' }, filtros.instrumento || filtros.estilo
          ? 'Nenhum anúncio com esses filtros. Tente limpar os filtros.'
          : 'Nenhum anúncio publicado ainda. Seja o primeiro a começar uma banda!'));
  }
  await atualizar();

  return [
    h('h1', { class: 'sr', tabindex: -1, 'data-foco': '' }, 'Mural'),
    form,
    sessao.usuario
      ? h('a', { href: '/publicar', 'data-link': '', class: 'secundario largo' }, '+ Publicar anúncio')
      : h('p', { class: 'dica' }, 'Quer publicar ou se candidatar? ', h('a', { href: '/cadastro', 'data-link': '' }, 'Crie sua conta'), '.'),
    contagem,
    lista,
    ehAppInstalado() ? null : h('p', { class: 'dica' }, h('a', { href: '/instalar', 'data-link': '' }, 'Instalar no celular'))
  ];
}

export function cartao(a) {
  const procura = a.formacaoAberta ? ['Qualquer instrumento'] : a.vagasAbertas.map(v => v.instrumento);
  return h('a', { class: 'anuncio-cartao', href: `/anuncio/${a.id}`, 'data-link': '' },
    h('span', { class: 'l1' }, h('span', { class: 'titulo' }, a.titulo), h('span', { class: 'meta pequeno' }, tempo(a.publicadoEm))),
    h('span', { class: 'meta' }, a.estilos.join(', ')),
    h('span', { class: 'linha-v' }, h('span', { class: 'rot' }, 'Procura'), procura.map(i => h('span', { class: 'chip-vaga' }, '+ ' + i))),
    a.jaTem.length ? h('span', { class: 'linha-v ja' }, h('span', { class: 'rot' }, 'Já tem'), h('span', {}, a.jaTem.join(' · '))) : null,
    sessao.usuario?.id === a.autor.id ? h('span', { class: 'marca' }, 'Seu anúncio') : null);
}
