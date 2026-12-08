// Denúncias e moderação manual. O admin vê só o registro anexado à denúncia,
// nunca a conversa inteira.
import { recusar, proibido, naoEncontrado, conflito, exigir } from '../erros.js';
import { MOTIVOS_DENUNCIA } from './catalogo.js';
import * as v from './validar.js';

export function criarDenuncias({ db, agora, anuncios, contatos, perfis, contas }) {
  const usuario = id => db.um('SELECT id, nome, instrumentos, descricao, experiencia, referencias, suspenso_em FROM usuarios WHERE id = ?', id);

  function exigirAdmin(ctx) {
    if (ctx?.usuario?.papel !== 'admin') throw proibido('Área restrita à moderação.');
  }

  async function registroDe(ctx, tipo, alvoId, contextoIds) {
    if (tipo === 'perfil') {
      if (alvoId === ctx.usuario.id || !await perfis.podeVer(ctx, alvoId)) throw naoEncontrado('Perfil indisponível.');
      const u = await usuario(alvoId);
      return { alvoUsuarioId: u.id, registro: { nome: u.nome, instrumentos: JSON.parse(u.instrumentos),
        descricao: u.descricao, experiencia: u.experiencia, referencias: JSON.parse(u.referencias) } };
    }
    if (tipo === 'anuncio') {
      const d = await anuncios.detalhe(ctx, alvoId, { temContato: await contatos.temContatoCom(ctx, alvoId) });
      exigir(!d.souAutor, 'Você não pode denunciar o próprio anúncio.');
      return { alvoUsuarioId: d.autor.id, registro: { titulo: d.titulo, descricao: d.descricao,
        objetivo: d.objetivo, referencias: d.referencias, autor: { id: d.autor.id, nome: d.autor.nome } } };
    }
    const m = await db.um('SELECT * FROM mensagens WHERE id = ?', alvoId);
    if (!m) throw naoEncontrado('Mensagem não encontrada.');
    const conversa = await contatos.conversa(ctx, m.contato_id); // garante que quem denuncia participa da conversa
    exigir(m.autor_id !== ctx.usuario.id, 'Você não pode denunciar a própria mensagem.');
    if (contextoIds != null && !Array.isArray(contextoIds)) throw recusar('Contexto inválido.');
    const ids = [...new Set((contextoIds || []).map(x => v.id(x, 'Mensagem')))].filter(id => id !== m.id);
    exigir(ids.length <= 10, 'Anexe no máximo 10 mensagens de contexto.');
    const contexto = [];
    for (const id of ids) {
      const x = await db.um('SELECT * FROM mensagens WHERE id = ? AND contato_id = ?', id, m.contato_id);
      if (!x) throw recusar('Só é possível anexar mensagens desta conversa.');
      contexto.push({ remetente: (await usuario(x.autor_id)).nome, texto: x.texto, em: x.criada_em });
    }
    contexto.sort((a, b) => a.em - b.em);
    return { alvoUsuarioId: m.autor_id, registro: {
      mensagem: { texto: m.texto, em: m.criada_em }, remetente: { id: m.autor_id, nome: (await usuario(m.autor_id)).nome },
      anuncio: conversa.anuncio.titulo, contexto } };
  }

  return {
    exigirAdmin,

    async denunciar(ctx, d) {
      const tipo = d?.alvoTipo;
      exigir(['perfil', 'anuncio', 'mensagem'].includes(tipo), 'Escolha o que está denunciando.');
      const alvoId = v.id(d.alvoId);
      exigir(Object.hasOwn(MOTIVOS_DENUNCIA, d.motivo), 'Escolha um motivo.');
      const detalhe = v.texto(d.detalhe, 'Detalhes', { max: 1000 });
      const { alvoUsuarioId, registro } = await registroDe(ctx, tipo, alvoId, d.contexto);
      const repetida = await db.um(`SELECT 1 FROM denuncias WHERE denunciante_id = ? AND alvo_tipo = ? AND alvo_id = ? AND estado = 'aberta'`, ctx.usuario.id, tipo, alvoId);
      if (repetida) throw conflito('Você já denunciou isso. A moderação vai analisar.');
      await db.executar(`INSERT INTO denuncias (denunciante_id, alvo_tipo, alvo_id, alvo_usuario_id, motivo, detalhe, registro, criada_em)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, ctx.usuario.id, tipo, alvoId, alvoUsuarioId, d.motivo, detalhe, JSON.stringify(registro), agora());
    },

    // Sem N+1: carrega usuários, anúncios e contagens em lote.
    async fila(ctx, estado = 'aberta') {
      exigirAdmin(ctx);
      exigir(estado === 'aberta' || estado === 'resolvida', 'Estado inválido.');
      const linhas = await db.todos('SELECT * FROM denuncias WHERE estado = ? ORDER BY id DESC LIMIT 200', estado);
      if (!linhas.length) return [];
      const userIds = [...new Set(linhas.flatMap(x => [x.denunciante_id, x.alvo_usuario_id].filter(Boolean)))];
      const anuncioIds = [...new Set(linhas.filter(x => x.alvo_tipo === 'anuncio').map(x => x.alvo_id))];
      const alvoIds = [...new Set(linhas.map(x => x.alvo_usuario_id).filter(Boolean))];
      const [usuarios, anunciosLista, contagens] = await Promise.all([
        db.todos('SELECT id, nome, suspenso_em FROM usuarios WHERE id = ANY(?::bigint[])', userIds),
        anuncioIds.length ? db.todos('SELECT id, removido_em FROM anuncios WHERE id = ANY(?::bigint[])', anuncioIds) : [],
        alvoIds.length ? db.todos('SELECT alvo_usuario_id, COUNT(*) AS n FROM denuncias WHERE alvo_usuario_id = ANY(?::bigint[]) GROUP BY alvo_usuario_id', alvoIds) : []
      ]);
      const userPor = new Map(usuarios.map(u => [u.id, u]));
      const anuncioPor = new Map(anunciosLista.map(a => [a.id, a]));
      const totalPor = new Map(contagens.map(c => [c.alvo_usuario_id, c.n]));
      return linhas.map(x => {
        const alvo = x.alvo_usuario_id ? userPor.get(x.alvo_usuario_id) : null;
        const anuncio = x.alvo_tipo === 'anuncio' ? anuncioPor.get(x.alvo_id) : null;
        const total = x.alvo_usuario_id ? (totalPor.get(x.alvo_usuario_id) || 0) : 0;
        return {
          id: x.id, alvoTipo: x.alvo_tipo, alvoId: x.alvo_id, motivo: MOTIVOS_DENUNCIA[x.motivo], detalhe: x.detalhe,
          registro: JSON.parse(x.registro), criadaEm: x.criada_em, estado: x.estado, resolucao: x.resolucao,
          denunciante: userPor.get(x.denunciante_id)?.nome || 'Conta',
          alvoUsuario: alvo ? { id: alvo.id, nome: alvo.nome, suspenso: Boolean(alvo.suspenso_em) } : null,
          anuncioRemovido: anuncio ? Boolean(anuncio.removido_em) : undefined,
          outrasDenuncias: Math.max(0, total - 1)
        };
      });
    },

    async resolver(ctx, id, resolucao) {
      exigirAdmin(ctx);
      const texto = v.texto(resolucao, 'Resolução', { min: 2, max: 300 });
      const r = await db.executar(`UPDATE denuncias SET estado = 'resolvida', resolucao = ?, resolvida_por = ?, resolvida_em = ? WHERE id = ? AND estado = 'aberta'`,
        texto, ctx.usuario.id, agora(), v.id(id));
      if (!r.alteradas) throw naoEncontrado('Denúncia não encontrada ou já resolvida.');
    },

    async removerAnuncio(ctx, anuncioId) {
      exigirAdmin(ctx);
      const r = await db.executar('UPDATE anuncios SET removido_em = ? WHERE id = ? AND removido_em IS NULL', agora(), v.id(anuncioId));
      if (!r.alteradas) throw naoEncontrado('Anúncio não encontrado ou já removido.');
    },

    async suspender(ctx, usuarioId) {
      exigirAdmin(ctx);
      const id = v.id(usuarioId);
      exigir(id !== ctx.usuario.id, 'Você não pode suspender a própria conta.');
      await db.transacao(async () => {
        const r = await db.executar('UPDATE usuarios SET suspenso_em = ? WHERE id = ? AND suspenso_em IS NULL', agora(), id);
        if (!r.alteradas) throw naoEncontrado('Conta não encontrada ou já suspensa.');
        await contas.revogarSessoes(id);
      });
    },

    async reativar(ctx, usuarioId) {
      exigirAdmin(ctx);
      const r = await db.executar('UPDATE usuarios SET suspenso_em = NULL WHERE id = ? AND suspenso_em IS NOT NULL', v.id(usuarioId));
      if (!r.alteradas) throw naoEncontrado('Conta não encontrada ou não suspensa.');
    }
  };
}
