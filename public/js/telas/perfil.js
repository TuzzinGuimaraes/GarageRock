// Perfil do músico: o que quem anuncia vê de você, e o perfil dos outros quando a regra permite.
import { h, cabecalho, voltar, avatar, avisar, erroDe } from '../dom.js';
import { api, sessao, obterCatalogo, atualizarSessao } from '../api.js';
import { atualizarAcesso } from '../app.js';
import { referencias } from './anuncio.js';
import { denunciar } from '../denuncia.js';

function corpoPerfil(p) {
  return [
    h('div', { class: 'perfil-topo' }, avatar(p, 'grande'), h('h1', { tabindex: -1, 'data-foco': '' }, p.nome),
      p.cidade ? h('p', { class: 'meta' }, p.cidade) : null,
      h('div', { class: 'linha-v' }, p.instrumentos.map(i => h('span', { class: 'chip-inst' }, i)))),
    h('h2', { class: 'secao' }, 'Experiência'), h('p', { class: 'texto-livre' }, p.experiencia || 'Não informada.'),
    h('h2', { class: 'secao' }, 'Sobre'), h('p', { class: 'texto-livre' }, p.descricao || 'Não informado.'),
    p.referencias.length ? [h('h2', { class: 'secao' }, 'Referências e gravações'), referencias(p.referencias)] : null
  ];
}

export async function telaMeuPerfil() {
  const p = await api.get('/api/perfil');
  return [
    ...corpoPerfil(p),
    h('p', { class: 'nota' }, 'É assim que quem anuncia vê você quando você demonstra interesse. Quem tem conta também vê seu perfil a partir dos seus anúncios. Não existe lista pública de pessoas.'),
    h('div', { class: 'pilha espaco' },
      h('a', { href: '/perfil/editar', 'data-link': '', class: 'primario' }, 'Editar perfil'),
      h('a', { href: '/conta', 'data-link': '', class: 'secundario' }, 'Conta, notificações e segurança'),
      sessao.usuario.papel === 'admin' ? h('a', { href: '/admin', 'data-link': '', class: 'secundario' }, 'Moderação') : null)
  ];
}

export async function telaPerfil({ params, ir }) {
  if (Number(params.id) === sessao.usuario.id) return ir('/perfil', { substituir: true });
  const p = await api.get('/api/perfis/' + encodeURIComponent(params.id));
  const conversas = await api.get('/api/conversas');
  const comEla = conversas.filter(c => c.outro.id === p.id);
  return [
    h('a', { class: 'voltar', href: '#', onclick: e => { e.preventDefault(); history.length > 1 ? history.back() : ir('/'); } }, '‹ Voltar'),
    ...corpoPerfil(p),
    comEla.map(c => h('div', { class: 'cartao destaque pilha espaco' },
      h('p', {}, c.souAutor ? (c.ativos.length ? `Interesse em ${c.ativos.filter(Boolean).join(', ') || 'seu anúncio'} no anúncio “${c.anuncio.titulo}”.` : `Contato sobre “${c.anuncio.titulo}”.`)
        : `Conversa sobre “${c.anuncio.titulo}”.`),
      h('a', { class: 'primario', href: `/conversa/${c.id}`, 'data-link': '' }, 'Conversar'))),
    h('p', { class: 'dica' }, 'Os perfis não ficam num diretório público.'),
    h('button', { type: 'button', class: 'link', onclick: () => denunciar({ alvoTipo: 'perfil', alvoId: p.id, rotulo: `Perfil de ${p.nome}` }) }, 'Denunciar perfil')
  ];
}

// Reduz a foto no aparelho antes de enviar (até 512 px, JPEG).
async function prepararFoto(arquivo) {
  const bitmap = await createImageBitmap(arquivo);
  const escala = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const q of [0.85, 0.7, 0.55]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.length * 0.75 < 290 * 1024) return url;
  }
  throw new Error('Não foi possível reduzir a foto. Tente outra imagem.');
}

export async function telaEditarPerfil({ ir }) {
  const [p, catalogo] = await Promise.all([api.get('/api/perfil'), obterCatalogo()]);
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  const marcadores = h('div', { class: 'marcadores' }, catalogo.instrumentos.map(i => h('label', { class: 'marcador' },
    h('input', { type: 'checkbox', name: 'instrumentos', value: i, checked: p.instrumentos.includes(i) }), h('span', {}, i))));
  const refs = h('ul', { class: 'pilha lista-editavel' });
  const novaRef = (r = {}) => {
    const tipo = h('select', { 'aria-label': 'Tipo do link' }, h('option', { value: 'referencia' }, 'Referência musical'), h('option', { value: 'gravacao' }, 'Gravação própria'));
    tipo.value = r.tipo || 'gravacao';
    const li = h('li', {}, h('div', { class: 'pilha' }, tipo, h('input', { type: 'url', value: r.url || '', placeholder: 'https://…', 'aria-label': 'Link' }),
      h('input', { type: 'text', value: r.titulo || '', placeholder: 'Descrição (opcional)', maxlength: 80, 'aria-label': 'Descrição do link' })),
      h('button', { type: 'button', class: 'link', onclick: () => li.remove() }, 'Remover'));
    refs.append(li);
  };
  p.referencias.forEach(novaRef);

  const previa = h('div', { class: 'linha' }, avatar({ ...p, temFoto: p.temFoto }, 'grande'));
  const arquivo = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': 'Escolher foto', onchange: async () => {
    const f = arquivo.files[0];
    if (!f) return;
    try {
      const foto = await prepararFoto(f);
      await api.put('/api/perfil/foto', { foto });
      previa.replaceChildren(h('span', { class: 'avatar grande', 'aria-hidden': 'true' }, h('img', { src: foto, alt: '' })));
      await atualizarSessao(); atualizarAcesso();
      avisar('Foto atualizada.');
    } catch (e) { avisar(erroDe(e), true); }
  } });

  const form = h('form', { class: 'formulario', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(form);
    const referenciasLidas = [...refs.children].map(li => {
      const [tipo, url, titulo] = li.querySelectorAll('select, input');
      return { tipo: tipo.value, url: url.value.trim(), titulo: titulo.value.trim() };
    }).filter(r => r.url);
    try {
      await api.put('/api/perfil', { nome: d.get('nome'), instrumentos: d.getAll('instrumentos'), cidade: d.get('cidade'),
        descricao: d.get('descricao'), experiencia: d.get('experiencia'), referencias: referenciasLidas });
      await atualizarSessao(); atualizarAcesso();
      avisar('Perfil salvo.');
      ir('/perfil', { substituir: true });
    } catch (ex) { erro.textContent = erroDe(ex); }
  } },
    h('fieldset', { class: 'pilha' }, h('legend', {}, 'Foto (opcional)'), previa, arquivo,
      p.temFoto ? h('button', { type: 'button', class: 'link', onclick: async () => {
        await api.del('/api/perfil/foto'); await atualizarSessao(); atualizarAcesso(); avisar('Foto removida.'); ir('/perfil/editar', { substituir: true });
      } }, 'Remover foto') : null),
    h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, 'Nome de exibição'), h('input', { type: 'text', name: 'nome', value: p.nome, maxlength: 40, required: true })),
    h('fieldset', {}, h('legend', {}, 'Instrumentos (inclusive voz)'), marcadores),
    h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, 'Cidade (opcional)'), h('input', { type: 'text', name: 'cidade', value: p.cidade, maxlength: 60 })),
    h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, 'Experiência (opcional)'), h('textarea', { name: 'experiencia', maxlength: 600, rows: 3 }, p.experiencia)),
    h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, 'Sobre você (opcional)'), h('textarea', { name: 'descricao', maxlength: 600, rows: 3 }, p.descricao)),
    h('fieldset', { class: 'pilha' }, h('legend', {}, 'Links (opcional)'), h('p', { class: 'dica' }, 'Não precisa ter gravações nem banda.'), refs,
      h('button', { type: 'button', class: 'secundario', onclick: () => { if (refs.children.length < 5) novaRef(); else avisar('Até 5 links.'); } }, '+ Adicionar link')),
    erro,
    h('button', { type: 'submit', class: 'primario' }, 'Salvar perfil'),
    h('a', { href: '/perfil', 'data-link': '', class: 'secundario' }, 'Cancelar'));
  return [voltar('/perfil', 'Meu perfil'), cabecalho('Editar perfil'), form];
}
