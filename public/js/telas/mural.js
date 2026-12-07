// Mural público: filtros sempre visíveis, seções por tipo, mais recentes primeiro.
import { h, fita, local, tempo, erroDe } from '../dom.js';
import { api, obterCatalogo, sessao } from '../api.js';

const CHAVE = 'garage-rock.filtros';
const vazio = () => ({ cidade: '', instrumento: '', estilo: '', tipo: '' });
const lerFiltros = () => { try { return { ...vazio(), ...JSON.parse(localStorage.getItem(CHAVE)) }; } catch { return vazio(); } };

export async function telaMural() {
  const [catalogo, cidades] = await Promise.all([obterCatalogo(), api.get('/api/cidades')]);
  const filtros = lerFiltros();
  const lista = h('div', { 'aria-live': 'polite' });
  const contagem = h('p', { class: 'contagem' });

  const seletor = (nome, rotulo, opcoes, vazioTxt, cls = '') => {
    const s = h('select', { name: nome, onchange: () => { filtros[nome] = s.value; atualizar(); } },
      h('option', { value: '' }, vazioTxt), opcoes.map(o => h('option', { value: o }, o)));
    s.value = filtros[nome];
    return h('label', { class: 'campo ' + cls }, h('span', { class: 'rotulo' }, rotulo), s);
  };
  const listaCidades = [...new Set([...cidades, filtros.cidade].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const segmentos = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Tipo de anúncio' },
    [['', 'Todos'], ['musico', 'Procuro músico'], ['banda', 'Procuro banda']].map(([v, t]) =>
      h('button', { type: 'button', 'data-tipo': v, 'aria-pressed': String(filtros.tipo === v), onclick: () => { filtros.tipo = v; atualizar(); } }, t)));
  const limpar = h('button', { type: 'button', class: 'link', onclick: () => { Object.assign(filtros, vazio()); for (const s of form.querySelectorAll('select')) s.value = ''; atualizar(); } }, 'Limpar filtros');
  const form = h('form', { class: 'filtros', role: 'search', 'aria-label': 'Filtrar anúncios', onsubmit: e => e.preventDefault() },
    seletor('cidade', 'Cidade de referência', listaCidades, 'Todas as cidades', 'cidade'),
    h('div', { class: 'duas' },
      seletor('instrumento', 'Instrumento', catalogo.instrumentos, 'Qualquer'),
      seletor('estilo', 'Estilo', catalogo.estilos, 'Todos')),
    segmentos, limpar);

  async function atualizar() {
    localStorage.setItem(CHAVE, JSON.stringify(filtros));
    for (const b of segmentos.children) b.setAttribute('aria-pressed', String(b.dataset.tipo === filtros.tipo));
    limpar.hidden = !Object.values(filtros).some(Boolean);
    const q = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v));
    let anuncios;
    try { anuncios = await api.get('/api/anuncios?' + q); } catch (e) { lista.replaceChildren(h('p', { class: 'vazio' }, erroDe(e))); return; }
    contagem.textContent = `${anuncios.length} anúncio${anuncios.length === 1 ? '' : 's'}${filtros.cidade ? ' em ' + filtros.cidade : ''} · mais recentes primeiro`;
    const secoes = [['musico', 'Bandas procurando músico'], ['banda', 'Músicos procurando banda']]
      .map(([t, titulo]) => [titulo, anuncios.filter(a => a.tipo === t)]).filter(([, l]) => l.length);
    lista.replaceChildren(...(secoes.length
      ? secoes.map(([titulo, l]) => h('section', {}, h('h2', { class: 'secao' }, `${titulo} · ${l.length}`), h('ul', { class: 'pilha' }, l.map(a => h('li', {}, cartao(a))))))
      : [h('p', { class: 'vazio' }, 'Nenhum anúncio com esses filtros. Tente outra cidade ou limpe os filtros.')]));
  }
  await atualizar();

  return [
    h('h1', { class: 'sr', tabindex: -1, 'data-foco': '' }, 'Mural'),
    form, contagem, lista,
    h('p', { class: 'dica' }, sessao.usuario
      ? h('a', { href: '/publicar', 'data-link': '', class: 'secundario largo' }, '+ Publicar um anúncio')
      : ['Quer publicar ou demonstrar interesse? ', h('a', { href: '/cadastro', 'data-link': '' }, 'Crie sua conta'), '.']),
    h('p', { class: 'dica' }, h('a', { href: '/instalar', 'data-link': '' }, 'Instalar no celular'))
  ];
}

export function cartao(a) {
  const procura = a.formacaoAberta ? ['Qualquer instrumento'] : a.vagasAbertas.map(v => v.instrumento);
  return h('a', { class: 'anuncio-cartao', href: `/anuncio/${a.id}`, 'data-link': '' },
    h('span', { class: 'l1' }, fita(a.tipo), h('span', { class: 'meta pequeno' }, tempo(a.publicadoEm))),
    h('span', { class: 'titulo' }, a.titulo),
    h('span', { class: 'meta' }, `${a.estilos.join(', ')} · ${local(a)}`),
    a.tipo === 'banda'
      ? h('span', { class: 'linha-v' }, h('span', { class: 'rot' }, 'Oferece'), a.oferece.map(i => h('span', { class: 'chip-vaga' }, i)))
      : h('span', { class: 'linha-v' }, h('span', { class: 'rot' }, 'Procura'), procura.map(i => h('span', { class: 'chip-vaga' }, '+ ' + i))),
    a.jaTem.length ? h('span', { class: 'linha-v ja' }, h('span', { class: 'rot' }, 'Já tem'), h('span', {}, a.jaTem.join(' · '))) : null,
    sessao.usuario?.id === a.autor.id ? h('span', { class: 'marca' }, 'Seu anúncio') : null);
}
