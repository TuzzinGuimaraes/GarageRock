// Construção de DOM sem innerHTML: todo texto entra como nó de texto.
const ATRIBUTOS = /^(aria-|download$|data-|role$|tabindex$|href$|for$|type$|name$|autocomplete$|inputmode$|enterkeyhint$|accept$|src$|alt$|rel$|target$|form$|method$|min$|max$|maxlength$|minlength$|rows$|list$|novalidate$|capture$)/;

export function h(tag, props, ...filhos) {
  const n = document.createElement(tag);
  for (const f of filhos.flat(Infinity)) if (f != null && f !== false && f !== '') n.append(f instanceof Node ? f : String(f));
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false && !k.startsWith('aria-')) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'checked' || k === 'disabled' || k === 'required' || k === 'selected' || k === 'open' || k === 'hidden' || k === 'multiple') n[k] = Boolean(v);
    else if (ATRIBUTOS.test(k)) n.setAttribute(k, v === true ? '' : String(v));
    else n[k] = v;
  }
  return n;
}

export const juntar = xs => xs.length < 2 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' e ' + xs.at(-1);

export function tempo(ms) {
  const d = (Date.now() - ms) / 60_000;
  if (d < 1) return 'agora';
  if (d < 60) return `há ${Math.floor(d)} min`;
  if (d < 1440) return `há ${Math.floor(d / 60)} h`;
  if (d < 2880) return 'ontem';
  if (d < 43_200) return `há ${Math.floor(d / 1440)} dias`;
  return new Date(ms).toLocaleDateString('pt-BR');
}

export const data = ms => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

export const tipoTexto = t => t === 'musico' ? 'Procuro músico' : 'Procuro banda';
export const fita = tipo => h('span', { class: 'fita ' + tipo }, tipoTexto(tipo));
export const local = a => a.bairro ? `${a.cidade} (${a.bairro})` : a.cidade;

export function avatar(pessoa, tamanho = '') {
  const inicial = (pessoa?.nome || '?').trim()[0]?.toUpperCase() || '?';
  return h('span', { class: 'avatar ' + tamanho, 'aria-hidden': 'true' },
    pessoa?.temFoto ? h('img', { src: `/api/perfis/${pessoa.id}/foto`, alt: '' }) : inicial);
}

export function cabecalho(titulo, ...extras) {
  return h('div', { class: 'cabecalho' }, extras, h('h1', { tabindex: -1, 'data-foco': '' }, titulo));
}

export function voltar(href, texto) {
  return h('a', { class: 'voltar', href, 'data-link': '' }, '‹ ' + texto);
}

let temporizador;
export function avisar(texto, erro = false) {
  const n = document.getElementById('aviso-app');
  n.textContent = texto;
  n.className = erro ? 'erro' : '';
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { n.textContent = ''; }, 6000);
}

// Folha inferior acessível baseada em <dialog>. Devolve uma função para fechar.
export function folha(titulo, conteudo, { aoFechar } = {}) {
  const id = 'folha-' + Math.random().toString(36).slice(2);
  const d = h('dialog', { 'aria-labelledby': id },
    h('div', { class: 'folha' }, h('h2', { id, class: 'condensada' }, titulo), conteudo));
  const fechar = () => { d.close(); };
  d.addEventListener('close', () => { d.remove(); aoFechar?.(); });
  d.addEventListener('click', e => { if (e.target === d) fechar(); });
  document.body.append(d);
  d.showModal();
  return fechar;
}

export function erroDe(e) {
  return e?.message || 'Não foi possível concluir. Tente de novo.';
}
