// Detalhe do anúncio: quem publicou, formação, som, combinados e interesse sem mensagem.
import { h, fita, local, tempo, juntar, avatar, folha, avisar, erroDe } from '../dom.js';
import { api, sessao } from '../api.js';
import { perguntarEmContexto } from '../notificacoes.js';
import { denunciar } from '../denuncia.js';
import { atualizarContador } from '../app.js';

const TIPO_REF = { referencia: 'Referência', gravacao: 'Gravação própria' };

export function formacao(a, { gestao = false } = {}) {
  const casa = (inst, sub, cls, extra) => h('li', { class: 'casa ' + cls }, h('span', { class: 'inst' }, inst), h('span', { class: 'sub' }, sub), extra);
  return h('ul', { class: 'formacao', 'aria-label': 'Formação' },
    a.integrantes.map(i => casa(i.instrumento, '✓ ' + i.nome, 'cheia',
      i.perfilId ? h('a', { href: `/perfil/${i.perfilId}`, 'data-link': '', class: 'pequeno' }, 'Ver perfil') : null)),
    gestao ? null : a.vagasAbertas.map(v => casa(v.instrumento, '+ vaga aberta', 'vaga')),
    a.tipo === 'banda' ? a.oferece.map(i => casa(i, `${a.autor.nome} oferece`, 'vaga')) : null,
    a.formacaoAberta ? casa('Qualquer instrumento', '+ formação em aberto', 'vaga') : null);
}

export function referencias(lista) {
  if (!lista?.length) return null;
  return h('ul', { class: 'refs' }, lista.map(r => h('li', {},
    h('span', { class: 'tipo-ref' }, TIPO_REF[r.tipo] + ': '),
    h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, r.titulo || new URL(r.url).hostname))));
}

export async function telaAnuncio({ params, ir }) {
  const a = await api.get('/api/anuncios/' + encodeURIComponent(params.id));
  const eu = sessao.usuario;
  const contato = a.meuContato;
  const ativos = contato?.ativos || [];
  const porVaga = a.tipo === 'musico' && !a.formacaoAberta;
  const cta = h('div', { class: 'cta' });

  if (a.souAutor) {
    cta.append(h('a', { class: 'primario', href: `/meus-anuncios/${a.id}`, 'data-link': '' }, 'Gerenciar meu anúncio'));
  } else if (a.situacao !== 'no-mural') {
    cta.append(h('p', {}, 'Este anúncio não está no mural agora.'),
      contato ? h('a', { class: 'secundario', href: `/conversa/${contato.id}`, 'data-link': '' }, 'Abrir conversa') : null);
  } else if (contato?.encerrado) {
    cta.append(h('p', {}, 'Este contato foi encerrado com “Não tenho interesse”.'),
      h('a', { class: 'secundario', href: `/conversa/${contato.id}`, 'data-link': '' }, 'Abrir conversa'));
  } else {
    const faltam = porVaga ? a.vagasAbertas.filter(v => !ativos.includes(v.id)) : ativos.length ? [] : [null];
    if (ativos.length) {
      const nomes = porVaga ? a.vagasAbertas.filter(v => ativos.includes(v.id)).map(v => v.instrumento) : [];
      cta.append(h('p', { class: 'ok' }, `✓ Interesse enviado${nomes.length ? ': ' + juntar(nomes) : ''}. ${a.autor.nome} já pode ver seu perfil.`));
    }
    if (faltam.length) {
      cta.append(h('button', { type: 'button', class: 'primario', onclick: () => {
        if (!eu) return ir('/entrar?volta=' + encodeURIComponent(location.pathname));
        abrirInteresse(a, faltam, ativos, ir);
      } }, ativos.length ? 'Adicionar outra vaga' : 'Tenho interesse', h('small', {}, 'sem precisar escrever')));
    }
    if (contato) cta.append(h('a', { class: 'secundario', href: `/conversa/${contato.id}`, 'data-link': '' }, ativos.length ? 'Escrever (opcional)' : 'Abrir conversa'));
  }

  const autor = eu
    ? h('a', { class: 'autor', href: `/perfil/${a.autor.id}`, 'data-link': '' }, avatar(a.autor),
        h('span', { class: 'txt' }, h('strong', {}, `Publicado por ${a.autor.nome}`), h('span', { class: 'meta' }, (a.autor.instrumentos || []).join(', '))),
        h('span', { class: 'ver' }, 'Ver perfil ›'))
    : h('div', { class: 'autor' }, avatar(a.autor), h('span', { class: 'txt' }, h('strong', {}, `Publicado por ${a.autor.nome}`),
        h('span', { class: 'meta' }, h('a', { href: '/entrar?volta=' + encodeURIComponent(location.pathname), 'data-link': '' }, 'Entre'), ' para ver o perfil')));

  return [
    h('a', { class: 'voltar', href: '/', 'data-link': '' }, '‹ Mural'),
    h('article', {},
      h('div', { class: 'cabecalho' }, fita(a.tipo), h('h1', { tabindex: -1, 'data-foco': '' }, a.titulo),
        h('p', { class: 'meta' }, `${a.estilos.join(', ')} · ${local(a)} · ${tempo(a.publicadoEm)}`)),
      autor,
      h('h2', { class: 'secao' }, a.tipo === 'banda' ? 'O que oferece' : 'Formação'), formacao(a),
      h('h2', { class: 'secao' }, a.tipo === 'banda' ? 'O que quero tocar' : 'O que queremos tocar'),
      h('p', { class: 'texto-livre' }, a.descricao), referencias(a.referencias),
      h('h2', { class: 'secao' }, 'Combinados'),
      h('dl', { class: 'combinados cartao' },
        h('dt', {}, 'Objetivo'), h('dd', {}, a.objetivo), h('dt', {}, 'Frequência'), h('dd', {}, a.frequencia),
        h('dt', {}, 'Horários'), h('dd', {}, a.horarios)),
      h('p', { class: 'dica' }, 'A cidade é só a referência: local e data dos ensaios vocês combinam na conversa.'),
      eu && !a.souAutor ? h('button', { type: 'button', class: 'link', onclick: () => denunciar({ alvoTipo: 'anuncio', alvoId: a.id, rotulo: `Anúncio: ${a.titulo}` }) }, 'Denunciar anúncio') : null),
    cta
  ];
}

function abrirInteresse(a, faltam, ativos, ir) {
  const porVaga = a.tipo === 'musico' && !a.formacaoAberta;
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  const enviar = h('button', { type: 'submit', class: 'primario' }, `Avisar ${a.autor.nome}`);
  const atualizar = () => { enviar.disabled = porVaga && !form.querySelector('input[name=vaga]:checked'); };
  let fechar;
  const form = h('form', { class: 'pilha', onsubmit: async e => {
    e.preventDefault();
    enviar.disabled = true;
    const vagas = porVaga ? [...form.querySelectorAll('input[name=vaga]:checked')].map(i => Number(i.value)) : [];
    try {
      const r = await api.post(`/api/anuncios/${a.id}/interesse`, { vagas });
      fechar();
      avisar(`Interesse enviado sem mensagem. ${a.autor.nome} recebeu um aviso.`);
      atualizarContador();
      await ir(location.pathname, { substituir: true });
      perguntarEmContexto(`Quando ${a.autor.nome} responder, o celular avisa você.`);
      return r;
    } catch (ex) { erro.textContent = erroDe(ex); enviar.disabled = false; }
  } },
    porVaga
      ? h('fieldset', {}, h('legend', {}, 'Quais vagas te interessam?'), h('div', { class: 'pilha' },
          a.vagasAbertas.map(v => {
            const ja = ativos.includes(v.id);
            return h('label', { class: 'opcao vaga' }, h('input', { type: 'checkbox', name: 'vaga', value: String(v.id), checked: ja || (faltam.length === 1 && faltam[0].id === v.id),
              disabled: ja, onchange: atualizar }), h('span', {}, v.instrumento + (ja ? ' · interesse já enviado' : '')));
          })))
      : h('p', {}, a.tipo === 'banda' ? `${a.autor.nome} oferece ${juntar(a.oferece)}. Não é preciso escolher vaga.` : 'Formação em aberto: não é preciso escolher vaga.'),
    h('div', { class: 'cartao pilha' }, h('p', { class: 'rotulo' }, `${a.autor.nome} vai ver seu perfil:`), miniPerfilProprio()),
    h('p', { class: 'dica' }, `Não precisa escrever nada agora. ${a.autor.nome} recebe um aviso e qualquer um de vocês pode começar a conversa.`),
    erro, enviar,
    h('button', { type: 'button', class: 'secundario', onclick: () => fechar() }, 'Cancelar'));
  fechar = folha('Demonstrar interesse', form);
  atualizar();
}

function miniPerfilProprio() {
  const u = sessao.usuario;
  return h('div', { class: 'mini' }, avatar(u), h('span', { class: 'txt' }, h('strong', {}, u.nome), h('span', {}, u.instrumentos.join(', ')),
    h('a', { href: '/perfil', 'data-link': '', class: 'pequeno' }, 'Ver ou completar meu perfil')));
}
