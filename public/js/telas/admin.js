// Moderação (restrita no servidor): fila de denúncias com diálogos acessíveis.
import { h, cabecalho, tempo, confirmarFolha, pedirTextoFolha, avisar, erroDe } from '../dom.js';
import { api, sessao } from '../api.js';

function registro(d) {
  const r = d.registro;
  if (d.alvoTipo === 'mensagem') return h('div', { class: 'pilha' },
    h('p', {}, h('strong', {}, `Mensagem de ${r.remetente.nome}`), ` · anúncio “${r.anuncio}”`),
    h('p', { class: 'cartao texto-livre' }, r.mensagem.texto),
    r.contexto.length ? [h('p', { class: 'rotulo' }, 'Contexto anexado por quem denunciou'),
      h('ul', { class: 'pilha' }, r.contexto.map(m => h('li', { class: 'texto-livre pequeno' }, `${m.remetente}: ${m.texto}`)))] : h('p', { class: 'dica' }, 'Sem contexto anexado.'));
  if (d.alvoTipo === 'anuncio') return h('div', { class: 'pilha' }, h('p', {}, h('strong', {}, r.titulo), ` · por ${r.autor.nome}`),
    h('p', { class: 'texto-livre pequeno' }, r.descricao));
  return h('div', { class: 'pilha' }, h('p', {}, h('strong', {}, `Perfil: ${r.nome}`), ` · ${r.instrumentos.join(', ')}`),
    r.descricao ? h('p', { class: 'texto-livre pequeno' }, r.descricao) : null, r.experiencia ? h('p', { class: 'texto-livre pequeno' }, r.experiencia) : null);
}

export async function telaAdmin({ query, ir }) {
  if (sessao.usuario.papel !== 'admin') return [cabecalho('Moderação'), h('p', {}, 'Área restrita.')];
  const estado = query.get('estado') === 'resolvida' ? 'resolvida' : 'aberta';
  const fila = await api.get('/api/admin/denuncias?estado=' + estado);
  const executar = async (fn, msg) => { try { await fn(); avisar(msg); ir(location.pathname + location.search, { substituir: true }); } catch (e) { avisar(erroDe(e), true); } };

  return [
    cabecalho('Moderação'),
    h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Fila' },
      h('a', { href: '/admin', 'data-link': '', 'aria-current': estado === 'aberta' ? 'page' : null }, 'Abertas'),
      h('a', { href: '/admin?estado=resolvida', 'data-link': '', 'aria-current': estado === 'resolvida' ? 'page' : null }, 'Resolvidas')),
    h('h2', { class: 'secao' }, estado === 'aberta' ? `Denúncias abertas · ${fila.length}` : 'Denúncias resolvidas'),
    h('p', { class: 'dica' }, 'Análise manual: uma denúncia isolada não pune ninguém automaticamente.'),
    fila.length ? h('ul', { class: 'pilha' }, fila.map(d => h('li', { class: 'cartao pilha' },
      h('p', { class: 'tipo-aviso' }, `${d.alvoTipo} · ${d.motivo}`), h('p', { class: 'meta' }, `Por ${d.denunciante} · ${tempo(d.criadaEm)}`),
      d.detalhe ? h('p', { class: 'texto-livre' }, `“${d.detalhe}”`) : null,
      registro(d),
      d.alvoUsuario ? h('p', { class: 'meta' }, `Conta: ${d.alvoUsuario.nome}${d.alvoUsuario.suspenso ? ' (suspensa)' : ''} · outras denúncias: ${d.outrasDenuncias}`) : null,
      estado === 'aberta' ? h('div', { class: 'linha' },
        d.alvoTipo === 'anuncio' && !d.anuncioRemovido ? h('button', { type: 'button', class: 'perigo', onclick: async () => {
          if (await confirmarFolha({ titulo: 'Remover anúncio?', mensagem: 'O anúncio sai do mural definitivamente.', textoConfirmar: 'Remover anúncio', perigo: true })) {
            await executar(() => api.post(`/api/admin/anuncios/${d.alvoId}/remover`), 'Anúncio removido.');
          }
        } }, 'Remover anúncio') : null,
        d.alvoUsuario && !d.alvoUsuario.suspenso ? h('button', { type: 'button', class: 'perigo', onclick: async () => {
          if (await confirmarFolha({ titulo: `Suspender ${d.alvoUsuario.nome}?`, mensagem: 'As sessões serão encerradas e os anúncios saem do mural.', textoConfirmar: 'Suspender conta', perigo: true })) {
            await executar(() => api.post(`/api/admin/usuarios/${d.alvoUsuario.id}/suspender`), 'Conta suspensa.');
          }
        } }, 'Suspender conta') : null,
        d.alvoUsuario?.suspenso ? h('button', { type: 'button', class: 'secundario', onclick: () => executar(() => api.post(`/api/admin/usuarios/${d.alvoUsuario.id}/reativar`), 'Conta reativada.') }, 'Reativar conta') : null,
        h('button', { type: 'button', class: 'secundario', onclick: async () => {
          const texto = await pedirTextoFolha({ titulo: 'Resolver denúncia', rotulo: 'Resolução (o que foi decidido)', inicial: 'Analisada', textoConfirmar: 'Marcar como resolvida' });
          if (texto) await executar(() => api.post(`/api/admin/denuncias/${d.id}/resolver`, { resolucao: texto }), 'Denúncia resolvida.');
        } }, 'Resolver')) : h('p', { class: 'meta' }, `Resolução: ${d.resolucao}`)))) : h('p', { class: 'vazio' }, 'Nada na fila.')
  ];
}
