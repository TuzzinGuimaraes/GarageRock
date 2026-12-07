// Meus anúncios e gestão: vagas, pausa, confirmação dos 30 dias, formação/convites e interessados.
import { h, fita, local, cabecalho, voltar, avatar, juntar, data, folha, avisar, erroDe } from '../dom.js';
import { api, obterCatalogo } from '../api.js';

const SITUACAO = {
  'no-mural': ['●', 'No mural', a => `aparece para quem busca em ${a.cidade}`],
  'pausado': ['‖', 'Pausado', () => 'ninguém vê no mural; vagas e conversas mantidas'],
  'sem-vagas': ['○', 'Fora do mural', () => 'sem vagas abertas; reabra uma para voltar'],
  'expirado': ['○', 'Fora do mural', () => 'faltou confirmar que ainda procura'],
  'removido': ['✕', 'Removido', () => 'retirado pela moderação'],
  'suspenso': ['✕', 'Fora do mural', () => 'conta suspensa']
};

function linhaSituacao(a) {
  const [simbolo, rotulo, explica] = SITUACAO[a.estado];
  return h('p', { class: 'situacao ' + a.estado }, h('span', { 'aria-hidden': 'true' }, simbolo + ' '), rotulo, h('span', { class: 'expl' }, ' · ' + explica(a)));
}

async function acao(fn, mensagem, ir) {
  try { await fn(); avisar(mensagem); await ir(location.pathname, { substituir: true }); } catch (e) { avisar(erroDe(e), true); }
}

export async function telaMeus() {
  const [meus, vinculos] = await Promise.all([api.get('/api/meus-anuncios'), api.get('/api/vinculos')]);
  return [
    cabecalho('Meus anúncios'),
    h('a', { href: '/publicar', 'data-link': '', class: 'primario largo' }, '+ Novo anúncio'),
    meus.length ? h('ul', { class: 'pilha' }, meus.map(a => h('li', {}, h('a', { href: `/meus-anuncios/${a.id}`, 'data-link': '', class: 'resumo-anuncio sem-sublinhado' },
      fita(a.tipo), h('span', { class: 'titulo' }, a.titulo), h('span', { class: 'meta' }, `${a.estilos.join(', ')} · ${local(a)}`), linhaSituacao(a),
      a.confirmar && !a.removido ? h('span', { class: 'marca' }, a.estado === 'expirado' ? 'Reative para voltar ao mural' : `Confirme até ${data(a.confirmarAte)} que ainda procura`) : null,
      h('span', { class: 'ver' }, 'Gerenciar ›')))))
      : h('p', { class: 'vazio' }, 'Você ainda não publicou. Publique um Procuro músico ou Procuro banda.'),
    vinculos.length ? [h('h2', { class: 'secao' }, 'Formações em que você aparece'), h('ul', { class: 'pilha' }, vinculos.map(vinculo))] : null
  ];
}

function vinculo(v) {
  const estado = { aceito: 'Aguardando confirmação de quem publicou', vinculado: 'Vínculo confirmado' }[v.estado] || v.estado;
  const li = h('li', { class: 'cartao pilha' },
    h('p', {}, h('strong', {}, v.titulo), ` · ${v.instrumento}`), h('p', { class: 'meta' }, estado),
    h('label', { class: 'opcao' }, h('input', { type: 'checkbox', checked: v.aparecer, onchange: async e => {
      try { await api.patch('/api/vinculos/' + v.id, { aparecer: e.target.checked }); avisar(e.target.checked ? 'Seu perfil aparece no anúncio.' : 'Seu perfil não aparece mais no anúncio.'); }
      catch (ex) { avisar(erroDe(ex), true); e.target.checked = !e.target.checked; }
    } }), h('span', {}, 'Mostrar meu perfil neste anúncio')),
    h('button', { type: 'button', class: 'perigo', onclick: async () => {
      try { await api.del('/api/vinculos/' + v.id); li.remove(); avisar('Vínculo retirado.'); } catch (ex) { avisar(erroDe(ex), true); }
    } }, 'Retirar meu vínculo'));
  return li;
}

export async function telaGerir({ params, ir }) {
  const id = Number(params.id);
  const [meus, det, interessados, catalogo] = await Promise.all([
    api.get('/api/meus-anuncios'), api.get('/api/anuncios/' + id), api.get(`/api/anuncios/${id}/interessados`), obterCatalogo()]);
  const a = meus.find(x => x.id === id);
  if (!a) throw new Error('Anúncio não encontrado entre os seus.');
  const porVaga = a.tipo === 'musico' && !a.formacaoAberta;
  const interessadosNa = vagaId => interessados.filter(i => i.ativos.some(x => x.vagaId === vagaId));

  const avisoPrazo = a.removido ? h('p', { class: 'alerta' }, 'Este anúncio foi removido pela moderação e não pode voltar ao mural.')
    : a.estado === 'expirado' ? h('div', { class: 'alerta pilha' }, h('p', {}, 'Saiu do mural porque passou o prazo para confirmar que você ainda procura. As conversas continuam.'),
        h('button', { type: 'button', class: 'primario', onclick: () => acao(() => api.post(`/api/anuncios/${id}/confirmar`), 'Anúncio reativado.', ir) }, 'Reativar anúncio'))
    : a.confirmar ? h('div', { class: 'alerta pilha' }, h('p', {}, `Faz 30 dias desde a última atualização. Ainda procura? Confirme até ${data(a.confirmarAte)} para continuar no mural.`),
        h('button', { type: 'button', class: 'primario', onclick: () => acao(() => api.post(`/api/anuncios/${id}/confirmar`), 'Obrigado! O anúncio continua no mural.', ir) }, 'Ainda procuro'))
    : null;

  const vagas = porVaga ? [
    h('h2', { class: 'secao' }, 'Vagas'),
    h('ul', { class: 'formacao', 'aria-label': 'Formação e vagas' },
      det.integrantes.map(i => h('li', { class: 'casa cheia' }, h('span', { class: 'inst' }, i.instrumento), h('span', { class: 'sub' }, '✓ ' + i.nome))),
      a.vagas.map(v => {
        const ints = interessadosNa(v.id);
        return h('li', { class: 'casa ' + (v.aberta ? 'vaga' : 'fechada') }, h('span', { class: 'inst' }, v.instrumento),
          h('span', { class: 'sub' }, v.aberta ? 'Aberta' : 'Preenchida'),
          v.aberta ? h('span', { class: 'interessados-casa' }, ints.map(i => avatar(i.usuario, 'mini')), ints.length ? ` ${ints.length} interessado${ints.length > 1 ? 's' : ''}` : 'Nenhum interessado') : null,
          a.removido ? null : h('button', { type: 'button', 'aria-label': `${v.aberta ? 'Fechar' : 'Reabrir'} vaga de ${v.instrumento}`, onclick: () => acao(
            () => api.patch(`/api/anuncios/${id}/vagas/${v.id}`, { aberta: !v.aberta }),
            v.aberta ? `${v.instrumento} fechada. ${a.vagas.filter(x => x.aberta).length === 1 ? 'Era a última vaga: o anúncio saiu do mural.' : 'O anúncio continua no mural.'} Conversas preservadas.`
              : `${v.instrumento} reaberta, sem republicar. Interesses antigos nessa vaga não voltam e ninguém é avisado.`, ir) }, v.aberta ? 'Fechar vaga' : 'Reabrir'));
      })),
    h('p', { class: 'dica' }, 'Feche só a vaga preenchida. Sem vagas abertas o anúncio sai do mural; reabrir devolve sem republicar.'),
    a.removido ? null : adicionarVaga(id, catalogo, ir)
  ] : [h('h2', { class: 'secao' }, a.tipo === 'banda' ? 'O que você oferece' : 'Formação'),
    h('ul', { class: 'formacao' }, det.integrantes.map(i => h('li', { class: 'casa cheia' }, h('span', { class: 'inst' }, i.instrumento), h('span', { class: 'sub' }, '✓ ' + i.nome))),
      a.tipo === 'banda' ? a.oferece.map(i => h('li', { class: 'casa vaga' }, h('span', { class: 'inst' }, i), h('span', { class: 'sub' }, 'você oferece'))) : null,
      a.formacaoAberta ? h('li', { class: 'casa vaga' }, h('span', { class: 'inst' }, 'Qualquer instrumento'), h('span', { class: 'sub' }, '+ formação em aberto')) : null),
    a.formacaoAberta ? h('p', { class: 'dica' }, 'Formação em aberto não tem vagas para fechar. Pause quando não quiser mais contatos.') : null];

  return [
    voltar('/meus-anuncios', 'Meus anúncios'),
    cabecalho('Meu anúncio'),
    h('div', { class: 'resumo-anuncio' }, fita(a.tipo), h('p', { class: 'titulo' }, a.titulo), h('p', { class: 'meta' }, `${a.estilos.join(', ')} · ${local(a)}`), linhaSituacao(a)),
    avisoPrazo,
    vagas,
    a.removido ? null : h('div', { class: 'pilha espaco' },
      h('button', { type: 'button', class: 'secundario', onclick: () => acao(() => api.post(`/api/anuncios/${id}/pausa`, { pausado: !a.pausado }),
        a.pausado ? 'Anúncio retomado. As vagas continuam como estavam.' : 'Anúncio pausado. Vagas e conversas mantidas.', ir) }, a.pausado ? 'Retomar anúncio' : 'Pausar anúncio inteiro'),
      h('div', { class: 'duas' },
        h('a', { href: `/anuncio/${id}/editar`, 'data-link': '', class: 'secundario' }, 'Editar textos'),
        h('a', { href: `/anuncio/${id}`, 'data-link': '', class: 'secundario' }, 'Ver como aparece'))),
    a.tipo === 'musico' && !a.removido ? formacaoEConvites(id, det.integrantes, catalogo, ir) : null,
    h('h2', { class: 'secao' }, 'Interessados'),
    h('p', { class: 'dica' }, 'Só você vê. Abra o perfil antes de conversar, se quiser.'),
    interessados.length ? h('ul', { class: 'pilha' }, interessados.map(i => h('li', { class: 'interessado' },
      h('a', { class: 'autor', href: `/perfil/${i.usuario.id}`, 'data-link': '' }, avatar(i.usuario),
        h('span', { class: 'txt' }, h('strong', {}, i.usuario.nome), h('span', {}, i.usuario.instrumentos.join(', ')),
          h('span', { class: 'meta' }, i.encerrado ? 'Contato encerrado' : i.ativos.length ? `Interesse: ${porVaga ? juntar(i.ativos.map(x => x.instrumento)) : 'no anúncio'}` : 'Sem interesse ativo')),
        h('span', { class: 'ver' }, 'Perfil ›')),
      h('a', { class: 'primario', href: `/conversa/${i.contatoId}`, 'data-link': '' }, 'Conversar'))))
      : h('p', { class: 'vazio' }, 'Ninguém ainda.')
  ];
}

function adicionarVaga(id, catalogo, ir) {
  const s = h('select', { 'aria-label': 'Instrumento da nova vaga' }, h('option', { value: '' }, 'Nova vaga…'), catalogo.instrumentos.map(i => h('option', { value: i }, i)));
  return h('form', { class: 'linha', onsubmit: e => {
    e.preventDefault();
    if (!s.value) return avisar('Escolha o instrumento da vaga.', true);
    acao(() => api.post(`/api/anuncios/${id}/vagas`, { instrumento: s.value }), `Vaga de ${s.value} adicionada.`, ir);
  } }, h('div', { class: 'cresce' }, s), h('button', { type: 'submit', class: 'secundario' }, 'Adicionar'));
}

function formacaoEConvites(id, integrantes, catalogo, ir) {
  const ESTADO = { 'sem-conta': 'Sem conta vinculada', convidado: 'Convite enviado', aceito: 'Aceitou o convite: confirme o vínculo', vinculado: 'Vínculo confirmado' };
  const instrumento = h('select', { 'aria-label': 'Instrumento' }, h('option', { value: '' }, 'Instrumento'), catalogo.instrumentos.map(i => h('option', { value: i }, i)));
  const nome = h('input', { type: 'text', placeholder: 'Nome', maxlength: 40, 'aria-label': 'Nome do integrante' });
  return [
    h('h2', { class: 'secao' }, 'Formação e convites'),
    h('p', { class: 'dica' }, 'Integrantes não precisam de conta. Com um convite por link, a pessoa aceita na conta dela e você confirma; ela pode retirar o vínculo quando quiser.'),
    h('ul', { class: 'pilha' }, integrantes.map(i => h('li', { class: 'cartao pilha' },
      h('p', {}, h('strong', {}, i.nome), ` · ${i.instrumento}`), h('p', { class: 'meta' }, ESTADO[i.estado]),
      h('div', { class: 'linha' },
        i.estado === 'sem-conta' || i.estado === 'convidado' ? h('button', { type: 'button', class: 'secundario', onclick: () => convidar(id, i) }, i.estado === 'convidado' ? 'Gerar novo link' : 'Convidar por link') : null,
        i.estado === 'aceito' ? h('button', { type: 'button', class: 'primario', onclick: () => acao(() => api.post(`/api/anuncios/${id}/integrantes/${i.id}/confirmar`), 'Vínculo confirmado.', ir) }, 'Confirmar vínculo') : null,
        i.estado === 'aceito' || i.estado === 'vinculado' ? h('button', { type: 'button', class: 'link', onclick: () => acao(() => api.del('/api/vinculos/' + i.id), 'Vínculo desfeito.', ir) }, i.estado === 'aceito' ? 'Recusar' : 'Desfazer vínculo') : null,
        h('button', { type: 'button', class: 'link', onclick: () => acao(() => api.del(`/api/anuncios/${id}/integrantes/${i.id}`), 'Integrante removido da formação.', ir) }, 'Remover'))))),
    h('form', { class: 'pilha cartao', onsubmit: e => {
      e.preventDefault();
      acao(() => api.post(`/api/anuncios/${id}/integrantes`, { instrumento: instrumento.value, nome: nome.value }), 'Integrante adicionado.', ir);
    } }, h('p', { class: 'rotulo' }, 'Adicionar integrante'), h('div', { class: 'duas' }, instrumento, nome), h('button', { type: 'submit', class: 'secundario' }, 'Adicionar')),
  ];

  async function convidar(anuncioId, i) {
    try {
      const { token } = await api.post(`/api/anuncios/${anuncioId}/integrantes/${i.id}/convite`);
      const link = `${location.origin}/convite/${token}`;
      const campo = h('input', { type: 'text', value: link, readOnly: true, 'aria-label': 'Link do convite', onfocus: e => e.target.select() });
      let fechar;
      fechar = folha(`Convite para ${i.nome}`, [
        h('p', {}, 'Envie este link só para essa pessoa. Ele vale uma vez; gerar outro invalida este.'), campo,
        navigator.share ? h('button', { type: 'button', class: 'primario', onclick: () => navigator.share({ title: 'Convite', url: link }).catch(() => {}) }, 'Compartilhar') : null,
        h('button', { type: 'button', class: navigator.share ? 'secundario' : 'primario', onclick: async () => {
          try { await navigator.clipboard.writeText(link); avisar('Link copiado.'); } catch { campo.select(); avisar('Selecione e copie o link.'); }
        } }, 'Copiar link'),
        h('button', { type: 'button', class: 'secundario', onclick: () => fechar() }, 'Fechar')
      ], { aoFechar: () => ir(location.pathname, { substituir: true }) });
    } catch (e) { avisar(erroDe(e), true); }
  }
}
