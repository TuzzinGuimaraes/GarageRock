// Interesse sem mensagem, conversa única por anúncio e par, avisos, encerramento e bloqueio.
import { recusar, proibido, naoEncontrado, conflito, exigir } from '../erros.js';
import * as v from './validar.js';

const juntar = xs => xs.length < 2 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' e ' + xs.at(-1);

export function criarContatos({ db, agora, anuncios, notificar = async () => {} }) {
  const contatoPorPar = (anuncioId, interessadoId) => db.um('SELECT * FROM contatos WHERE anuncio_id = ? AND interessado_id = ?', anuncioId, interessadoId);
  const contatoPorId = id => db.um('SELECT * FROM contatos WHERE id = ?', id);
  const usuario = id => db.um('SELECT id, nome, instrumentos, suspenso_em, foto IS NOT NULL AS tem_foto FROM usuarios WHERE id = ?', id);
  const ativosDe = id => db.todos(`SELECT i.*, g.instrumento FROM interesses i LEFT JOIN vagas g ON g.id = i.vaga_id
    WHERE i.contato_id = ? AND i.ativo = 1 ORDER BY g.ordem, i.id`, id);

  const bloqueio = (a, b) => db.um('SELECT bloqueador_id FROM bloqueios WHERE (bloqueador_id = ? AND bloqueado_id = ?) OR (bloqueador_id = ? AND bloqueado_id = ?)', a, b, b, a);

  async function participante(ctx, contatoId) {
    const c = await contatoPorId(v.id(contatoId, 'Conversa'));
    if (!c) throw naoEncontrado('Conversa não encontrada.');
    const a = await anuncios.carregar(c.anuncio_id);
    const eu = ctx.usuario.id;
    if (eu !== c.interessado_id && eu !== a.autor_id) throw naoEncontrado('Conversa não encontrada.');
    return { c, a, outroId: eu === a.autor_id ? c.interessado_id : a.autor_id };
  }

  async function avisar(paraId, tipo, contato, deId, resumo, push) {
    await db.executar('INSERT INTO avisos (usuario_id, tipo, contato_id, de_id, resumo, criado_em) VALUES (?, ?, ?, ?, ?, ?)',
      paraId, tipo, contato.id, deId, resumo, agora());
    // Push só depois do COMMIT e sem segurar a resposta: a caixa interna já registrou o aviso.
    db.depois(() => notificar(paraId, push));
  }

  const perfilCurto = async id => { const u = await usuario(id); return { id: u.id, nome: u.nome, instrumentos: JSON.parse(u.instrumentos), temFoto: Boolean(u.tem_foto) }; };

  return {
    bloqueio,

    async demonstrarInteresse(ctx, anuncioId, vagaIds) {
      const a = await anuncios.carregar(anuncioId);
      const eu = ctx.usuario.id;
      exigir(a.autor_id !== eu, 'Você não pode demonstrar interesse no próprio anúncio.');
      const vagas = await anuncios.vagasDe(a.id);
      exigir((await anuncios.situacao(a, vagas)).visivel, 'Este anúncio não está disponível para interesse.');
      if (await bloqueio(eu, a.autor_id)) throw proibido('Não é possível entrar em contato com esta conta.');
      if (vagaIds != null && !Array.isArray(vagaIds)) throw recusar('Vagas: valor inválido.');
      const porVaga = a.tipo === 'musico' && !a.formacao_aberta;
      let alvos;
      if (porVaga) {
        const ids = [...new Set((vagaIds || []).map(x => v.id(x, 'Vaga')))];
        exigir(ids.length, 'Escolha ao menos uma vaga aberta.');
        alvos = ids.map(id => vagas.find(x => x.id === id && x.aberta) ?? (() => { throw recusar('Escolha só vagas abertas deste anúncio.'); })());
      } else {
        exigir(!vagaIds?.length, 'Este anúncio não tem vagas para escolher.');
        alvos = [null];
      }
      const t = agora();
      return db.transacao(async () => {
        await db.executar('INSERT INTO contatos (anuncio_id, interessado_id, criado_em) VALUES (?, ?, ?) ON CONFLICT (anuncio_id, interessado_id) DO NOTHING', a.id, eu, t);
        // Trava a linha do contato: dois gestos simultâneos não duplicam interesse nem aviso.
        const c = await db.um('SELECT * FROM contatos WHERE anuncio_id = ? AND interessado_id = ? FOR UPDATE', a.id, eu);
        if (c.encerrado_por) throw conflito('Este contato foi encerrado com “Não tenho interesse”.', 'encerrado');
        const ativos = await ativosDe(c.id);
        const novos = alvos.filter(g => !ativos.some(x => (x.vaga_id ?? null) === (g?.id ?? null)));
        if (!novos.length) throw conflito('Seu interesse já está registrado.', 'repetido');
        for (const g of novos) await db.executar('INSERT INTO interesses (contato_id, vaga_id, criado_em) VALUES (?, ?, ?)', c.id, g?.id ?? null, t);
        const sobre = porVaga ? `em ${juntar(novos.map(g => g.instrumento))}` : 'no seu anúncio';
        const nome = ctx.usuario.nome;
        await avisar(a.autor_id, 'interesse', c, eu, `${nome} demonstrou interesse ${sobre}`,
          { titulo: 'Novo interesse', corpo: `${nome} demonstrou interesse ${sobre} · ${a.titulo}`, url: `/conversa/${c.id}` });
        return { contatoId: c.id };
      });
    },

    // Retirar não gera aviso; um push já entregue não é desfeito.
    async retirarInteresse(ctx, anuncioId) {
      const a = await anuncios.carregar(anuncioId);
      const c = await contatoPorPar(a.id, ctx.usuario.id);
      const r = c ? await db.executar(`UPDATE interesses SET ativo = 0, encerrado_em = ?, motivo_fim = 'retirado' WHERE contato_id = ? AND ativo = 1`, agora(), c.id) : { alteradas: 0 };
      if (!r.alteradas) throw recusar('Não há interesse ativo para retirar.');
    },

    async enviarMensagem(ctx, contatoId, texto) {
      const { c, a, outroId } = await participante(ctx, contatoId);
      const corpo = v.texto(texto, 'Mensagem', { min: 1, max: 2000 });
      if (c.encerrado_por) throw conflito('Este contato foi encerrado com “Não tenho interesse”.', 'encerrado');
      if (await bloqueio(ctx.usuario.id, outroId)) throw proibido('Não é possível enviar mensagens para esta conta.');
      if ((await usuario(outroId)).suspenso_em) throw recusar('Esta conta não está disponível.');
      return db.transacao(async () => {
        const { linhas: [{ id }] } = await db.executar('INSERT INTO mensagens (contato_id, autor_id, texto, criada_em) VALUES (?, ?, ?, ?) RETURNING id', c.id, ctx.usuario.id, corpo, agora());
        const curto = corpo.length > 80 ? corpo.slice(0, 80) + '…' : corpo;
        await avisar(outroId, 'mensagem', c, ctx.usuario.id, curto,
          { titulo: `Nova mensagem de ${ctx.usuario.nome}`, corpo: `${curto} · ${a.titulo}`, url: `/conversa/${c.id}` });
        return { id };
      });
    },

    async encerrar(ctx, contatoId) {
      const { c } = await participante(ctx, contatoId);
      const r = await db.executar('UPDATE contatos SET encerrado_por = ?, encerrado_em = ? WHERE id = ? AND encerrado_por IS NULL', ctx.usuario.id, agora(), c.id);
      if (!r.alteradas) throw conflito('Este contato já está encerrado.');
    },

    // Só quem encerrou reabre; reativar o anúncio não desfaz a recusa.
    async reabrir(ctx, contatoId) {
      const { c } = await participante(ctx, contatoId);
      if (c.encerrado_por !== ctx.usuario.id) throw proibido('Só quem encerrou o contato pode reabri-lo.');
      await db.executar('UPDATE contatos SET encerrado_por = NULL, encerrado_em = NULL WHERE id = ?', c.id);
    },

    async conversa(ctx, contatoId) {
      const { c, a, outroId } = await participante(ctx, contatoId);
      const eu = ctx.usuario.id;
      const interesses = await db.todos(`SELECT i.*, g.instrumento FROM interesses i LEFT JOIN vagas g ON g.id = i.vaga_id WHERE i.contato_id = ? ORDER BY i.id`, c.id);
      const eventos = [];
      const agrupar = (lista, chave, tipo) => {
        const grupos = new Map();
        for (const i of lista) { const k = i[chave]; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(i); }
        for (const [em, is] of grupos) eventos.push({ tipo, em, de: c.interessado_id, instrumentos: is.map(i => i.instrumento).filter(Boolean) });
      };
      agrupar(interesses, 'criado_em', 'interesse');
      agrupar(interesses.filter(i => i.motivo_fim === 'retirado'), 'encerrado_em', 'retirada');
      for (const m of await db.todos('SELECT * FROM mensagens WHERE contato_id = ? ORDER BY id', c.id)) {
        eventos.push({ tipo: 'mensagem', id: m.id, de: m.autor_id, texto: m.texto, em: m.criada_em });
      }
      eventos.sort((x, y) => x.em - y.em || (x.tipo === 'mensagem') - (y.tipo === 'mensagem') || (x.id ?? 0) - (y.id ?? 0));
      const b = await bloqueio(eu, outroId);
      return {
        id: c.id,
        anuncio: { id: a.id, titulo: a.titulo, tipo: a.tipo, situacao: (await anuncios.situacao(a)).estado },
        souAutor: eu === a.autor_id,
        outro: await perfilCurto(outroId),
        ativos: (await ativosDe(c.id)).map(i => i.instrumento ?? null),
        porVaga: a.tipo === 'musico' && !a.formacao_aberta,
        eventos,
        encerrado: c.encerrado_por ? (c.encerrado_por === eu ? 'eu' : 'outro') : null,
        bloqueio: b ? (b.bloqueador_id === eu ? 'eu' : 'outro') : null
      };
    },

    async conversas(ctx) {
      const eu = ctx.usuario.id;
      const linhas = await db.todos(`SELECT c.*, a.autor_id, a.titulo,
          (SELECT COUNT(*) FROM avisos v WHERE v.usuario_id = ? AND v.contato_id = c.id AND v.lido = 0) AS nao_lidos,
          (SELECT MAX(criado_em) FROM interesses i WHERE i.contato_id = c.id) AS ultimo_interesse
        FROM contatos c JOIN anuncios a ON a.id = c.anuncio_id WHERE c.interessado_id = ? OR a.autor_id = ?`, eu, eu, eu);
      const r = [];
      for (const c of linhas) {
        const outroId = c.autor_id === eu ? c.interessado_id : c.autor_id;
        const ultima = await db.um('SELECT * FROM mensagens WHERE contato_id = ? ORDER BY id DESC LIMIT 1', c.id);
        r.push({
          id: c.id, anuncio: { id: c.anuncio_id, titulo: c.titulo }, souAutor: c.autor_id === eu, outro: await perfilCurto(outroId),
          ativos: (await ativosDe(c.id)).map(i => i.instrumento ?? null),
          ultima: ultima ? { de: ultima.autor_id, texto: ultima.texto, em: ultima.criada_em } : null,
          naoLidos: c.nao_lidos, encerrado: Boolean(c.encerrado_por), em: Math.max(ultima?.criada_em ?? 0, c.ultimo_interesse ?? c.criado_em)
        });
      }
      return r.sort((x, y) => y.em - x.em);
    },

    // Só quem publicou vê quem demonstrou interesse.
    async interessados(ctx, anuncioId) {
      const a = await anuncios.carregar(anuncioId);
      if (a.autor_id !== ctx.usuario.id) throw proibido('Só quem publicou vê quem demonstrou interesse.');
      const r = [];
      for (const c of await db.todos('SELECT * FROM contatos WHERE anuncio_id = ? ORDER BY id DESC', a.id)) {
        r.push({ contatoId: c.id, usuario: await perfilCurto(c.interessado_id),
          ativos: (await ativosDe(c.id)).map(i => ({ vagaId: i.vaga_id, instrumento: i.instrumento ?? null })), encerrado: Boolean(c.encerrado_por) });
      }
      return r;
    },

    async meuContato(ctx, anuncioId) {
      if (!ctx?.usuario) return null;
      const c = await contatoPorPar(anuncioId, ctx.usuario.id);
      if (!c) return null;
      return { id: c.id, ativos: (await ativosDe(c.id)).map(i => i.vaga_id ?? null), encerrado: Boolean(c.encerrado_por) };
    },

    temContatoCom: async (ctx, anuncioId) => Boolean(ctx?.usuario && Number.isSafeInteger(anuncioId) && await contatoPorPar(anuncioId, ctx.usuario.id)),

    // Há relação de interesse entre as duas contas (em qualquer sentido)?
    relacionados: async (a, b) => Boolean(await db.um(`SELECT 1 FROM contatos c JOIN anuncios x ON x.id = c.anuncio_id
        WHERE (c.interessado_id = ? AND x.autor_id = ?) OR (c.interessado_id = ? AND x.autor_id = ?) LIMIT 1`, a, b, b, a)),

    async avisos(ctx) {
      const r = [];
      for (const n of await db.todos(`SELECT av.*, a.titulo FROM avisos av JOIN contatos c ON c.id = av.contato_id JOIN anuncios a ON a.id = c.anuncio_id
        WHERE av.usuario_id = ? ORDER BY av.id DESC LIMIT 100`, ctx.usuario.id)) {
        r.push({ id: n.id, tipo: n.tipo, contatoId: n.contato_id, de: await perfilCurto(n.de_id), resumo: n.resumo, titulo: n.titulo, lido: Boolean(n.lido), em: n.criado_em });
      }
      return r;
    },

    naoLidos: async ctx => (await db.um('SELECT COUNT(*) AS n FROM avisos WHERE usuario_id = ? AND lido = 0', ctx.usuario.id)).n,

    async marcarLidos(ctx, { contatoId, avisoId } = {}) {
      if (contatoId != null) await db.executar('UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND contato_id = ?', ctx.usuario.id, v.id(contatoId));
      else if (avisoId != null) await db.executar('UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND id = ?', ctx.usuario.id, v.id(avisoId));
      else await db.executar('UPDATE avisos SET lido = 1 WHERE usuario_id = ?', ctx.usuario.id);
    },

    async bloquear(ctx, alvoId) {
      const id = v.id(alvoId, 'Conta');
      exigir(id !== ctx.usuario.id, 'Você não pode bloquear a própria conta.');
      if (!await usuario(id)) throw naoEncontrado('Conta não encontrada.');
      await db.executar('INSERT INTO bloqueios (bloqueador_id, bloqueado_id, criado_em) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', ctx.usuario.id, id, agora());
    },

    desbloquear: (ctx, alvoId) => db.executar('DELETE FROM bloqueios WHERE bloqueador_id = ? AND bloqueado_id = ?', ctx.usuario.id, v.id(alvoId, 'Conta')),

    bloqueados: ctx => db.todos('SELECT u.id, u.nome FROM bloqueios b JOIN usuarios u ON u.id = b.bloqueado_id WHERE b.bloqueador_id = ? ORDER BY u.nome', ctx.usuario.id)
  };
}
