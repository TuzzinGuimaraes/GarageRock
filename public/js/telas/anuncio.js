// Detalhe do anúncio: quem publicou, formação, som, combinados e candidatura.
import { h, tempo, juntar, avatar, folha, confirmarFolha, seloCandidatura, avisar, erroDe } from '../dom.js';
import { api, sessao, obterCatalogo } from '../api.js';
import { perguntarEmContexto } from '../notificacoes.js';
import { denunciar } from '../denuncia.js';
import { atualizarContador } from '../app.js';

const TIPO_REF = { referencia: 'Referência', gravacao: 'Gravação própria' };

export function formacao(a, { gestao = false } = {}) {
  const casa = (inst, sub, cls, extra) => h('li', { class: 'casa ' + cls }, h('span', { class: 'inst' }, inst), h('span', { class: 'sub' }, sub), extra);
  const itens = [
    ...a.integrantes.map(i => casa(i.instrumento, '✓ ' + i.nome, 'cheia',
      i.perfilId ? h('a', { href: `/perfil/${i.perfilId}`, 'data-link': '', class: 'pequeno' }, 'Ver perfil') : null)),
    ...(gestao ? [] : a.vagasAbertas.map(v => casa(v.instrumento, '+ vaga aberta', 'vaga'))),
    ...(a.formacaoAberta ? [casa('Qualquer instrumento', '+ formação em aberto', 'vaga')] : [])
  ];
  if (!itens.length) return h('p', { class: 'dica' }, 'Todas as vagas estão fechadas no momento.');
  return h('ul', { class: 'formacao', 'aria-label': 'Formação' }, itens);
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
  const porVaga = !a.formacaoAberta;
  const cta = h('div', { class: 'cta' });

  if (a.souAutor) {
    cta.append(h('a', { class: 'primario', href: `/meus-anuncios/${a.id}`, 'data-link': '' }, 'Gerenciar meu anúncio'));
  } else if (a.situacao !== 'no-mural') {
    cta.append(
      h('p', {}, 'Este anúncio não está no mural agora.'),
      contato ? seloCandidatura(contato.estadoCandidatura) : null,
      contato ? h('a', { class: 'secundario', href: `/conversa/${contato.id}`, 'data-link': '' }, 'Abrir conversa') : null);
  } else if (contato?.decisao === 'recusado') {
    cta.append(
      seloCandidatura('recusado'),
      h('p', { class: 'pequeno suave' }, 'A banda seguiu com outro perfil desta vez.'),
      h('a', { class: 'secundario', href: `/conversa/${contato.id}`, 'data-link': '' }, 'Ver conversa'));
  } else if (contato?.encerrado) {
    cta.append(
      seloCandidatura('encerrado'),
      h('p', { class: 'pequeno suave' }, 'Este contato foi encerrado.'),
      h('a', { class: 'secundario', href: `/conversa/${contato.id}`, 'data-link': '' }, 'Abrir conversa'));
  } else {
    const faltam = porVaga ? a.vagasAbertas.filter(v => !ativos.includes(v.id)) : ativos.length ? [] : [null];
    if (contato) {
      const nomes = porVaga
        ? a.vagasAbertas.filter(v => ativos.includes(v.id)).map(v => v.instrumento)
        : (contato.instrumentosOferecidos || []);
      const detalheTxt = ativos.length
        ? (nomes.length ? `Candidatura enviada: ${juntar(nomes)}.` : 'Candidatura enviada.')
        : contato.estadoCandidatura === 'vaga-fechada' ? 'A vaga escolhida foi preenchida.' : 'Candidatura retirada.';
      cta.append(h('div', { class: 'ok' },
        h('div', { class: 'linha' }, seloCandidatura(contato.estadoCandidatura), h('span', {}, detalheTxt)),
        contato.decisao === 'aprovado' ? h('span', { class: 'pequeno suave' }, 'A banda aprovou você para avançar. Combine os próximos passos na conversa.') : null));
    }
    if (faltam.length) {
      cta.append(h('button', { type: 'button', class: 'primario', onclick: () => {
        if (!eu) return ir('/entrar?volta=' + encodeURIComponent(location.pathname));
        abrirCandidatura(a, faltam, ativos, ir);
      } }, ativos.length ? 'Adicionar outra vaga' : 'Candidatar-se', h('small', {}, 'sem precisar escrever')));
    }
    if (contato) {
      cta.append(h('a', { class: 'secundario', href: `/conversa/${contato.id}`, 'data-link': '' }, ativos.length ? 'Abrir conversa' : 'Ver conversa'));
    }
    if (ativos.length) {
      cta.append(h('button', { type: 'button', class: 'link', onclick: async () => {
        if (!await confirmarFolha({ titulo: 'Retirar candidatura?', mensagem: 'Você sai da lista de candidatos ativos, mas o histórico da conversa continua disponível.', textoConfirmar: 'Retirar candidatura', perigo: true })) return;
        try {
          await api.del(`/api/anuncios/${a.id}/interesse`);
          avisar('Candidatura retirada.');
          ir(location.pathname, { substituir: true });
        } catch (ex) { avisar(erroDe(ex), true); }
      } }, 'Retirar candidatura'));
    }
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
      h('div', { class: 'cabecalho' },
        h('h1', { tabindex: -1, 'data-foco': '' }, a.titulo),
        h('p', { class: 'meta' }, `${a.estilos.join(', ')} · ${tempo(a.publicadoEm)}`)),
      autor,
      h('h2', { class: 'secao' }, 'Formação'), formacao(a),
      h('h2', { class: 'secao' }, 'O que querem tocar'),
      h('p', { class: 'texto-livre' }, a.descricao), referencias(a.referencias),
      h('h2', { class: 'secao' }, 'Combinados'),
      h('dl', { class: 'combinados cartao' },
        h('dt', {}, 'Objetivo'), h('dd', {}, a.objetivo), h('dt', {}, 'Frequência'), h('dd', {}, a.frequencia),
        h('dt', {}, 'Horários'), h('dd', {}, a.horarios)),
      eu && !a.souAutor ? h('button', { type: 'button', class: 'link', onclick: () => denunciar({ alvoTipo: 'anuncio', alvoId: a.id, rotulo: `Anúncio: ${a.titulo}` }) }, 'Denunciar anúncio') : null),
    cta
  ];
}

async function abrirCandidatura(a, faltam, ativos, ir) {
  const porVaga = !a.formacaoAberta;
  const catalogo = porVaga ? null : await obterCatalogo();
  const erro = h('p', { class: 'erro-campo', role: 'alert' });
  const enviar = h('button', { type: 'submit', class: 'primario' }, `Enviar candidatura para ${a.titulo}`);
  const atualizar = () => {
    if (porVaga) {
      enviar.disabled = !form.querySelector('input[name=vaga]:checked:not(:disabled)');
    } else {
      enviar.disabled = !form.querySelector('input[name=instrumento]:checked');
    }
  };
  let fechar;
  const form = h('form', { class: 'pilha', onsubmit: async e => {
    e.preventDefault();
    enviar.disabled = true;
    const corpo = porVaga
      ? { vagas: [...form.querySelectorAll('input[name=vaga]:checked:not(:disabled)')].map(i => Number(i.value)) }
      : { instrumentos: [...form.querySelectorAll('input[name=instrumento]:checked')].map(i => i.value) };
    try {
      const r = await api.post(`/api/anuncios/${a.id}/interesse`, corpo);
      fechar();
      avisar(`Candidatura enviada. ${a.autor.nome} recebeu um aviso.`);
      atualizarContador();
      await ir(location.pathname, { substituir: true });
      perguntarEmContexto(`Quando ${a.titulo} responder ou avaliar sua candidatura, o celular avisa você.`);
      return r;
    } catch (ex) { erro.textContent = erroDe(ex); enviar.disabled = false; }
  } },
    porVaga
      ? h('fieldset', {}, h('legend', {}, 'Quais vagas te interessam?'), h('div', { class: 'pilha' },
          a.vagasAbertas.map(v => {
            const ja = ativos.includes(v.id);
            return h('label', { class: 'opcao vaga' }, h('input', { type: 'checkbox', name: 'vaga', value: String(v.id), checked: ja || (faltam.length === 1 && faltam[0].id === v.id),
              disabled: ja, onchange: atualizar }), h('span', {}, v.instrumento + (ja ? ' · candidatura já enviada' : '')));
          })))
      : h('fieldset', {},
          h('legend', {}, 'Com quais instrumentos quer participar? (até 5)'),
          h('p', { class: 'dica' }, 'Formação em aberto: escolha o que você quer tocar neste projeto.'),
          h('div', { class: 'marcadores' }, catalogo.instrumentos.map(inst => h('label', { class: 'marcador' },
            h('input', { type: 'checkbox', name: 'instrumento', value: inst, checked: sessao.usuario.instrumentos.slice(0, 5).includes(inst), onchange: e => {
              if (form.querySelectorAll('input[name=instrumento]:checked').length > 5) { e.target.checked = false; avisar('Escolha no máximo 5 instrumentos.'); }
              atualizar();
            } }), h('span', {}, inst))))),
    h('div', { class: 'cartao pilha' }, h('p', { class: 'rotulo' }, `${a.autor.nome} vai ver seu perfil:`), miniPerfilProprio()),
    h('p', { class: 'dica' }, 'Não precisa escrever nada agora. A banda analisa seu perfil e vocês já podem conversar se quiserem.'),
    erro, enviar,
    h('button', { type: 'button', class: 'secundario', onclick: () => fechar() }, 'Cancelar'));
  fechar = folha('Candidatar-se', form);
  atualizar();
}

function miniPerfilProprio() {
  const u = sessao.usuario;
  return h('div', { class: 'mini' }, avatar(u), h('span', { class: 'txt' }, h('strong', {}, u.nome), h('span', {}, u.instrumentos.join(', ')),
    h('a', { href: '/perfil', 'data-link': '', class: 'pequeno' }, 'Ver ou completar meu perfil')));
}
