// Meus anúncios e gestão: vagas, pausa, confirmação dos 30 dias, formação/convites e triagem de candidatos.
import { h, cabecalho, voltar, avatar, juntar, data, folha, confirmarFolha, seloCandidatura, avisar, erroDe } from '../dom.js';
import { api, obterCatalogo } from '../api.js';
import { atualizarContador } from '../app.js';

const SITUACAO = {
  'no-mural': ['●', 'No mural', () => 'visível para quem busca no mural'],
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
      h('span', { class: 'titulo' }, a.titulo), h('span', { class: 'meta' }, a.estilos.join(', ')), linhaSituacao(a),
      a.confirmar && !a.removido ? h('span', { class: 'marca' }, a.estado === 'expirado' ? 'Reative para voltar ao mural' : `Confirme até ${data(a.confirmarAte)} que ainda procura`) : null,
      h('span', { class: 'ver' }, 'Gerenciar ›')))))
      : h('p', { class: 'vazio' }, 'Você ainda não publicou. Publique um anúncio para montar ou completar sua banda.'),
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
      if (!await confirmarFolha({ titulo: 'Retirar vínculo?', mensagem: `Seu perfil deixará de aparecer na formação de ${v.titulo}.`, textoConfirmar: 'Retirar vínculo', perigo: true })) return;
      try { await api.del('/api/vinculos/' + v.id); li.remove(); avisar('Vínculo retirado.'); } catch (ex) { avisar(erroDe(ex), true); }
    } }, 'Retirar meu vínculo'));
  return li;
}

export async function telaGerir({ params, ir }) {
  const idEnc = encodeURIComponent(params.id);
  const [meus, det, interessados, catalogo] = await Promise.all([
    api.get('/api/meus-anuncios'), api.get('/api/anuncios/' + idEnc), api.get(`/api/anuncios/${idEnc}/interessados`), obterCatalogo()]);
  const id = det.id;
  const a = meus.find(x => x.id === id);
  if (!a) throw new Error('Anúncio não encontrado entre os seus.');
  // Marca avisos de convite deste anúncio como lidos.
  api.post('/api/avisos/lidos', { anuncioId: id }).then(atualizarContador).catch(() => {});

  const porVaga = !a.formacaoAberta;
  const candidatosNa = vagaId => interessados.filter(i => i.decisao !== 'recusado' && i.ativos.some(x => x.vagaId === vagaId));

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
        const cands = candidatosNa(v.id);
        return h('li', { class: 'casa ' + (v.aberta ? 'vaga' : 'fechada') }, h('span', { class: 'inst' }, v.instrumento),
          h('span', { class: 'sub' }, v.aberta ? 'Aberta' : 'Preenchida'),
          v.aberta ? h('span', { class: 'interessados-casa' }, cands.map(i => avatar(i.usuario, 'mini')), cands.length ? ` ${cands.length} candidato${cands.length > 1 ? 's' : ''}` : 'Nenhum candidato') : null,
          a.removido ? null : h('button', { type: 'button', 'aria-label': `${v.aberta ? 'Fechar' : 'Reabrir'} vaga de ${v.instrumento}`, onclick: () => acao(
            () => api.patch(`/api/anuncios/${id}/vagas/${v.id}`, { aberta: !v.aberta }),
            v.aberta ? `${v.instrumento} fechada. ${a.vagas.filter(x => x.aberta).length === 1 ? 'Era a última vaga: o anúncio saiu do mural.' : 'O anúncio continua no mural.'} Conversas preservadas.`
              : `${v.instrumento} reaberta, sem republicar. Candidaturas antigas nessa vaga não voltam e ninguém é avisado.`, ir) }, v.aberta ? 'Fechar vaga' : 'Reabrir'));
      })),
    h('p', { class: 'dica' }, 'Feche só a vaga preenchida. Sem vagas abertas o anúncio sai do mural; reabrir devolve sem republicar.'),
    a.removido ? null : adicionarVaga(id, catalogo, ir)
  ] : [h('h2', { class: 'secao' }, 'Formação'),
    h('ul', { class: 'formacao' }, det.integrantes.map(i => h('li', { class: 'casa cheia' }, h('span', { class: 'inst' }, i.instrumento), h('span', { class: 'sub' }, '✓ ' + i.nome))),
      h('li', { class: 'casa vaga' }, h('span', { class: 'inst' }, 'Qualquer instrumento'), h('span', { class: 'sub' }, '+ formação em aberto'))),
    h('p', { class: 'dica' }, 'Formação em aberto não tem vagas para fechar. Pause quando não quiser mais candidaturas.')];

  return [
    voltar('/meus-anuncios', 'Meus anúncios'),
    cabecalho('Meu anúncio'),
    h('div', { class: 'resumo-anuncio' }, h('p', { class: 'titulo' }, a.titulo), h('p', { class: 'meta' }, a.estilos.join(', ')), linhaSituacao(a)),
    avisoPrazo,
    vagas,
    a.removido ? null : h('div', { class: 'pilha espaco' },
      h('button', { type: 'button', class: 'secundario', onclick: () => acao(() => api.post(`/api/anuncios/${id}/pausa`, { pausado: !a.pausado }),
        a.pausado ? 'Anúncio retomado. As vagas continuam como estavam.' : 'Anúncio pausado. Vagas e conversas mantidas.', ir) }, a.pausado ? 'Retomar anúncio' : 'Pausar anúncio inteiro'),
      h('div', { class: 'duas' },
        h('a', { href: `/anuncio/${id}/editar`, 'data-link': '', class: 'secundario' }, 'Editar textos'),
        h('a', { href: `/anuncio/${id}`, 'data-link': '', class: 'secundario' }, 'Ver como aparece'))),
    !a.removido ? formacaoEConvites(id, det.integrantes, catalogo, ir) : null,
    h('h2', { class: 'secao' }, 'Candidatos'),
    h('p', { class: 'dica' }, 'Só você vê. Aprovar marca o candidato para avançar sem fechar a vaga — dá para aprovar mais de um.'),
    interessados.length ? h('ul', { class: 'pilha' }, interessados.map(i => cartaoCandidato(i, porVaga, ir)))
      : h('p', { class: 'vazio' }, 'Ninguém se candidatou ainda.')
  ];
}

function cartaoCandidato(i, porVaga, ir) {
  const insts = porVaga ? i.ativos.map(x => x.instrumento).filter(Boolean) : (i.instrumentosOferecidos || []);
  const sobre = insts.length ? `Instrumento${insts.length > 1 ? 's' : ''}: ${juntar(insts)}` : (porVaga ? 'Sem vaga ativa' : 'Formação em aberto');
  const decidir = async (decisao, msg, confirmar) => {
    if (confirmar && !await confirmarFolha(confirmar)) return;
    await acao(() => api.post(`/api/conversas/${i.contatoId}/decisao`, { decisao }), msg, ir);
  };
  return h('li', { class: 'interessado' },
    h('a', { class: 'autor', href: `/perfil/${i.usuario.id}`, 'data-link': '' }, avatar(i.usuario),
      h('span', { class: 'txt' },
        h('strong', {}, i.usuario.nome),
        h('span', { class: 'meta' }, sobre),
        seloCandidatura(i.estadoCandidatura)),
      h('span', { class: 'ver' }, 'Perfil ›')),
    h('div', { class: 'duas-acoes' },
      i.decisao === 'aprovado'
        ? h('button', { type: 'button', class: 'secundario', onclick: () => decidir('pendente', `${i.usuario.nome} voltou para em análise.`) }, 'Voltar p/ análise')
        : h('button', { type: 'button', class: 'aprovar', onclick: () => decidir('aprovado', `${i.usuario.nome} aprovado! O candidato recebeu um aviso.`) }, 'Aprovar'),
      i.decisao === 'recusado'
        ? h('button', { type: 'button', class: 'secundario', onclick: () => decidir('pendente', `Candidatura de ${i.usuario.nome} reaberta.`) }, 'Reconsiderar')
        : h('button', { type: 'button', class: 'perigo', onclick: () => decidir('recusado', `${i.usuario.nome} foi avisado que a banda seguiu com outro perfil.`, {
            titulo: `Não selecionar ${i.usuario.nome}?`,
            mensagem: 'A pessoa recebe um aviso claro e novas mensagens nesta conversa ficam bloqueadas. Você pode reconsiderar depois.',
            textoConfirmar: 'Não selecionar',
            perigo: true
          }) }, 'Não selecionar')),
    h('a', { class: 'secundario', href: `/conversa/${i.contatoId}`, 'data-link': '' }, 'Abrir conversa'));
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
      if (!instrumento.value || !nome.value.trim()) return avisar('Informe o instrumento e o nome do integrante.', true);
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
      ], { compacta: true, aoFechar: () => ir(location.pathname, { substituir: true }) });
    } catch (e) { avisar(erroDe(e), true); }
  }
}
