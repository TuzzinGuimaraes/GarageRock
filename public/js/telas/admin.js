// Moderação (restrita no servidor): fila de denúncias e recuperação manual de acesso.
import { h, cabecalho, tempo, avisar, erroDe } from '../dom.js';
import { api, sessao } from '../api.js';

function registro(d) {
  const r = d.registro;
  if (d.alvoTipo === 'mensagem') return h('div', { class: 'pilha' },
    h('p', {}, h('strong', {}, `Mensagem de ${r.remetente.nome}`), ` · anúncio “${r.anuncio}”`),
    h('p', { class: 'cartao texto-livre' }, r.mensagem.texto),
    r.contexto.length ? [h('p', { class: 'rotulo' }, 'Contexto anexado por quem denunciou'),
      h('ul', { class: 'pilha' }, r.contexto.map(m => h('li', { class: 'texto-livre pequeno' }, `${m.remetente}: ${m.texto}`)))] : h('p', { class: 'dica' }, 'Sem contexto anexado.'));
  if (d.alvoTipo === 'anuncio') return h('div', { class: 'pilha' }, h('p', {}, h('strong', {}, r.titulo), ` · ${r.cidade} · por ${r.autor.nome}`),
    h('p', { class: 'texto-livre pequeno' }, r.descricao));
  return h('div', { class: 'pilha' }, h('p', {}, h('strong', {}, `Perfil: ${r.nome}`), ` · ${r.instrumentos.join(', ')}`),
    r.descricao ? h('p', { class: 'texto-livre pequeno' }, r.descricao) : null, r.experiencia ? h('p', { class: 'texto-livre pequeno' }, r.experiencia) : null);
}

export async function telaAdmin({ query, ir }) {
  if (sessao.usuario.papel !== 'admin') return [cabecalho('Moderação'), h('p', {}, 'Área restrita.')];
  const estado = query.get('estado') === 'resolvida' ? 'resolvida' : 'aberta';
  const fila = await api.get('/api/admin/denuncias?estado=' + estado);
  const executar = async (fn, msg) => { try { await fn(); avisar(msg); ir(location.pathname + location.search, { substituir: true }); } catch (e) { avisar(erroDe(e), true); } };

  const resultado = h('div', { 'aria-live': 'polite' });
  const recuperar = h('form', { class: 'pilha cartao', onsubmit: async e => {
    e.preventDefault();
    const d = new FormData(recuperar);
    try {
      const r = await api.post('/api/admin/recuperacao', { email: d.get('email'), codigo: d.get('codigo') });
      recuperar.reset();
      resultado.replaceChildren(h('div', { class: 'alerta pilha' }, h('p', {}, `Senha temporária para ${r.nome}, válida uma vez até ${new Date(r.expiraEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}:`),
        h('p', { class: 'codigo' }, r.senhaTemporaria), h('p', { class: 'dica' }, 'Envie só para a pessoa. As sessões dela foram encerradas e o código usado deixou de valer.')));
    } catch (ex) { resultado.replaceChildren(h('p', { class: 'erro-campo' }, erroDe(ex))); }
  } },
    h('p', { class: 'dica' }, 'Confira o e-mail da conta e o código de recuperação apresentados pela pessoa. Sem o código, não há redefinição.'),
    h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, 'E-mail da conta'), h('input', { type: 'email', name: 'email', required: true, autocomplete: 'off' })),
    h('label', { class: 'campo' }, h('span', { class: 'rotulo' }, 'Código de recuperação'), h('input', { type: 'text', name: 'codigo', required: true, autocomplete: 'off' })),
    h('button', { type: 'submit', class: 'primario' }, 'Gerar senha temporária'));

  return [
    cabecalho('Moderação'),
    h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Fila' },
      h('a', { href: '/admin', 'data-link': '', class: 'secundario', 'aria-current': estado === 'aberta' ? 'page' : null }, 'Abertas'),
      h('a', { href: '/admin?estado=resolvida', 'data-link': '', class: 'secundario', 'aria-current': estado === 'resolvida' ? 'page' : null }, 'Resolvidas')),
    h('h2', { class: 'secao' }, estado === 'aberta' ? `Denúncias abertas · ${fila.length}` : 'Denúncias resolvidas'),
    h('p', { class: 'dica' }, 'Análise manual: uma denúncia isolada não pune ninguém automaticamente.'),
    fila.length ? h('ul', { class: 'pilha' }, fila.map(d => h('li', { class: 'cartao pilha' },
      h('p', { class: 'tipo-aviso' }, `${d.alvoTipo} · ${d.motivo}`), h('p', { class: 'meta' }, `Por ${d.denunciante} · ${tempo(d.criadaEm)}`),
      d.detalhe ? h('p', { class: 'texto-livre' }, `“${d.detalhe}”`) : null,
      registro(d),
      d.alvoUsuario ? h('p', { class: 'meta' }, `Conta: ${d.alvoUsuario.nome}${d.alvoUsuario.suspenso ? ' (suspensa)' : ''} · outras denúncias: ${d.outrasDenuncias}`) : null,
      estado === 'aberta' ? h('div', { class: 'linha' },
        d.alvoTipo === 'anuncio' && !d.anuncioRemovido ? h('button', { type: 'button', class: 'perigo', onclick: () => confirm('Remover este anúncio do mural?') && executar(() => api.post(`/api/admin/anuncios/${d.alvoId}/remover`), 'Anúncio removido.') }, 'Remover anúncio') : null,
        d.alvoUsuario && !d.alvoUsuario.suspenso ? h('button', { type: 'button', class: 'perigo', onclick: () => confirm(`Suspender a conta de ${d.alvoUsuario.nome}?`) && executar(() => api.post(`/api/admin/usuarios/${d.alvoUsuario.id}/suspender`), 'Conta suspensa.') }, 'Suspender conta') : null,
        d.alvoUsuario?.suspenso ? h('button', { type: 'button', class: 'secundario', onclick: () => executar(() => api.post(`/api/admin/usuarios/${d.alvoUsuario.id}/reativar`), 'Conta reativada.') }, 'Reativar conta') : null,
        h('button', { type: 'button', class: 'secundario', onclick: () => {
          const texto = prompt('Resolução (o que foi decidido):', 'Analisada');
          if (texto) executar(() => api.post(`/api/admin/denuncias/${d.id}/resolver`, { resolucao: texto }), 'Denúncia resolvida.');
        } }, 'Resolver')) : h('p', { class: 'meta' }, `Resolução: ${d.resolucao}`)))) : h('p', { class: 'vazio' }, 'Nada na fila.'),
    h('h2', { class: 'secao' }, 'Recuperação manual de acesso'), recuperar, resultado
  ];
}
