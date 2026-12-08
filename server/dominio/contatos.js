// Candidaturas, triagem (em análise / aprovado / não selecionado), conversas, avisos e bloqueios.
import { recusar, proibido, naoEncontrado, conflito, exigir } from '../erros.js';
import * as v from './validar.js';

const juntar = xs => xs.length < 2 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' e ' + xs.at(-1);
const json = (s, padrao = []) => { try { return JSON.parse(s); } catch { return padrao; } };

function agruparPor(linhas, chave) {
  const mapa = new Map();
  for (const x of linhas) {
    let lista = mapa.get(x[chave]);
    if (!lista) { lista = []; mapa.set(x[chave], lista); }
    lista.push(x);
  }
  return mapa;
}

function perfilDe(u) {
  return {
    id: u.id, nome: u.nome, instrumentos: json(u.instrumentos),
    temFoto: Boolean(u.tem_foto), fotoVersao: u.foto_atualizada_em || 0
  };
}

function estadoCandidatura(c, ativos, ultimoFim) {
  if (c.decisao === 'aprovado') return 'aprovado';
  if (c.decisao === 'recusado') return 'recusado';
  if (c.encerrado_por) return 'encerrado';
  if (ativos.length) return 'pendente';
  return ultimoFim === 'retirado' ? 'retirado' : 'vaga-fechada';
}

export function criarContatos({ db, agora, anuncios, notificar = async () => {} }) {
  const contatoPorPar = (anuncioId, interessadoId) => db.um('SELECT * FROM contatos WHERE anuncio_id = ? AND interessado_id = ?', anuncioId, interessadoId);
  const contatoPorId = id => db.um('SELECT * FROM contatos WHERE id = ?', id);
  const usuario = id => db.um('SELECT id, nome, instrumentos, suspenso_em, foto IS NOT NULL AS tem_foto, foto_atualizada_em FROM usuarios WHERE id = ?', id);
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

  async function avisar(paraId, tipo, { contatoId = null, anuncioId = null }, deId, resumo, push) {
    await db.executar('INSERT INTO avisos (usuario_id, tipo, contato_id, anuncio_id, de_id, resumo, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
      paraId, tipo, contatoId, anuncioId, deId, resumo, agora());
    if (push) db.depois(() => notificar(paraId, push));
  }

  async function marcarConversaLida(ctx, contatoId) {
    const { c, a } = await participante(ctx, contatoId);
    const max = (await db.um('SELECT COALESCE(MAX(id), 0) AS m FROM mensagens WHERE contato_id = ?', c.id)).m;
    const coluna = a.autor_id === ctx.usuario.id ? 'lido_autor_msg_id' : 'lido_interessado_msg_id';
    await db.executar(`UPDATE contatos SET ${coluna} = GREATEST(${coluna}, ?) WHERE id = ?`, max, c.id);
    await db.executar('UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND contato_id = ?', ctx.usuario.id, c.id);
  }

  return {
    bloqueio,
    marcarConversaLida,

    async demonstrarInteresse(ctx, anuncioId, entrada) {
      const a = await anuncios.carregar(anuncioId);
      const eu = ctx.usuario.id;
      exigir(a.autor_id !== eu, 'Você não pode se candidatar ao próprio anúncio.');
      const vagas = await anuncios.vagasDe(a.id);
      exigir((await anuncios.situacao(a, vagas)).visivel, 'Este anúncio não está disponível para candidaturas.');
      if (await bloqueio(eu, a.autor_id)) throw proibido('Não é possível entrar em contato com esta conta.');
      const vagaIds = Array.isArray(entrada) ? entrada : entrada?.vagas;
      const instsEntrada = Array.isArray(entrada) ? undefined : entrada?.instrumentos;
      if (vagaIds != null && !Array.isArray(vagaIds)) throw recusar('Vagas: valor inválido.');
      const porVaga = !a.formacao_aberta;
      let alvos, oferecidos = [];
      if (porVaga) {
        const ids = [...new Set((vagaIds || []).map(x => v.id(x, 'Vaga')))];
        exigir(ids.length, 'Escolha ao menos uma vaga aberta.');
        alvos = ids.map(id => vagas.find(x => x.id === id && x.aberta) ?? (() => { throw recusar('Escolha só vagas abertas deste anúncio.'); })());
      } else {
        exigir(!vagaIds?.length, 'Este anúncio usa formação em aberto e não tem vagas específicas.');
        alvos = [null];
        oferecidos = instsEntrada?.length ? v.instrumentos(instsEntrada, { min: 1, max: 5 }) : json(ctx.usuario.instrumentos).slice(0, 5);
      }
      const t = agora();
      return db.transacao(async () => {
        await db.executar('INSERT INTO contatos (anuncio_id, interessado_id, criado_em) VALUES (?, ?, ?) ON CONFLICT (anuncio_id, interessado_id) DO NOTHING', a.id, eu, t);
        const c = await db.um('SELECT * FROM contatos WHERE anuncio_id = ? AND interessado_id = ? FOR UPDATE', a.id, eu);
        if (c.decisao === 'recusado') throw conflito('A banda encerrou esta candidatura.', 'recusado');
        if (c.encerrado_por) throw conflito('Este contato foi encerrado.', 'encerrado');
        const ativos = await ativosDe(c.id);
        const novos = alvos.filter(g => !ativos.some(x => (x.vaga_id ?? null) === (g?.id ?? null)));
        if (!novos.length) throw conflito('Sua candidatura já está registrada.', 'repetido');
        for (const g of novos) await db.executar('INSERT INTO interesses (contato_id, vaga_id, criado_em) VALUES (?, ?, ?)', c.id, g?.id ?? null, t);
        if (!porVaga) await db.executar('UPDATE contatos SET instrumentos_oferecidos = ? WHERE id = ?', JSON.stringify(oferecidos), c.id);
        const sobre = porVaga ? `em ${juntar(novos.map(g => g.instrumento))}` : (oferecidos.length ? `oferecendo ${juntar(oferecidos)}` : 'na formação em aberto');
        await avisar(a.autor_id, 'interesse', { contatoId: c.id, anuncioId: a.id }, eu, sobre,
          { titulo: `Nova candidatura · ${a.titulo}`, corpo: `${ctx.usuario.nome} se candidatou ${sobre}`, url: `/conversa/${c.id}` });
        return { contatoId: c.id };
      });
    },

    // Retirar candidatura: atualiza o estado para ambos os lados, sem apagar mensagens.
    async retirarInteresse(ctx, anuncioId) {
      const a = await anuncios.carregar(anuncioId);
      const c = await contatoPorPar(a.id, ctx.usuario.id);
      if (!c) throw recusar('Não há candidatura ativa para retirar.');
      const t = agora();
      await db.transacao(async () => {
        const r = await db.executar(`UPDATE interesses SET ativo = 0, encerrado_em = ?, motivo_fim = 'retirado' WHERE contato_id = ? AND ativo = 1`, t, c.id);
        if (!r.alteradas) throw recusar('Não há candidatura ativa para retirar.');
        if (c.decisao === 'aprovado') {
          await db.executar(`UPDATE contatos SET decisao = 'pendente', decidido_em = NULL WHERE id = ?`, c.id);
        }
      });
    },

    // Triagem do anunciante: 'pendente' (em análise), 'aprovado' (pronto para tryout) ou 'recusado' (não selecionado).
    async decidir(ctx, contatoId, decisao) {
      const { c, a, outroId } = await participante(ctx, contatoId);
      if (a.autor_id !== ctx.usuario.id) throw proibido('Só quem publicou o anúncio pode avaliar candidaturas.');
      exigir(['pendente', 'aprovado', 'recusado'].includes(decisao), 'Decisão inválida.');
      if (decisao === 'aprovado') {
        if (await bloqueio(ctx.usuario.id, outroId)) throw proibido('Não é possível aprovar esta conta.');
        if ((await usuario(outroId)).suspenso_em) throw recusar('Esta conta não está disponível.');
      }
      if (c.decisao === decisao) return { decisao };
      const t = agora();
      const anterior = c.decisao;
      await db.transacao(async () => {
        await db.executar('UPDATE contatos SET decisao = ?, decidido_em = ? WHERE id = ?', decisao, decisao === 'pendente' ? null : t, c.id);
        if (decisao === 'aprovado') {
          await avisar(c.interessado_id, 'decisao', { contatoId: c.id, anuncioId: a.id }, ctx.usuario.id, 'aprovado',
            { titulo: `Candidatura aprovada · ${a.titulo}`, corpo: 'A banda aprovou sua candidatura para avançar.', url: `/conversa/${c.id}` });
        } else if (decisao === 'recusado') {
          await avisar(c.interessado_id, 'decisao', { contatoId: c.id, anuncioId: a.id }, ctx.usuario.id, 'recusado',
            { titulo: `Atualização · ${a.titulo}`, corpo: 'A banda seguiu com outro perfil desta vez.', url: `/conversa/${c.id}` });
        } else if (anterior === 'recusado') {
          await avisar(c.interessado_id, 'decisao', { contatoId: c.id, anuncioId: a.id }, ctx.usuario.id, 'reaberto',
            { titulo: `Candidatura reaberta · ${a.titulo}`, corpo: 'A banda colocou sua candidatura de volta em análise.', url: `/conversa/${c.id}` });
        }
      });
      return { decisao };
    },

    // Mensagens não poluem a aba Avisos: atualizam contador próprio de Conversas e disparam push.
    async enviarMensagem(ctx, contatoId, texto) {
      const { c, a, outroId } = await participante(ctx, contatoId);
      const corpo = v.texto(texto, 'Mensagem', { min: 1, max: 2000 });
      if (c.decisao === 'recusado') throw conflito('Esta candidatura foi encerrada pela banda.', 'recusado');
      if (c.encerrado_por) throw conflito('Este contato foi encerrado.', 'encerrado');
      if (await bloqueio(ctx.usuario.id, outroId)) throw proibido('Não é possível enviar mensagens para esta conta.');
      if ((await usuario(outroId)).suspenso_em) throw recusar('Esta conta não está disponível.');
      return db.transacao(async () => {
        const { linhas: [{ id }] } = await db.executar('INSERT INTO mensagens (contato_id, autor_id, texto, criada_em) VALUES (?, ?, ?, ?) RETURNING id', c.id, ctx.usuario.id, corpo, agora());
        const coluna = a.autor_id === ctx.usuario.id ? 'lido_autor_msg_id' : 'lido_interessado_msg_id';
        await db.executar(`UPDATE contatos SET ${coluna} = GREATEST(${coluna}, ?) WHERE id = ?`, id, c.id);
        const curto = corpo.length > 80 ? corpo.slice(0, 80) + '…' : corpo;
        db.depois(() => notificar(outroId, { titulo: `${a.titulo} · ${ctx.usuario.nome}`, corpo: curto, url: `/conversa/${c.id}` }));
        return { id };
      });
    },

    async encerrar(ctx, contatoId) {
      const { c } = await participante(ctx, contatoId);
      const r = await db.executar('UPDATE contatos SET encerrado_por = ?, encerrado_em = ? WHERE id = ? AND encerrado_por IS NULL', ctx.usuario.id, agora(), c.id);
      if (!r.alteradas) throw conflito('Este contato já está encerrado.');
    },

    // Só quem encerrou reabre; reativar o anúncio não desfaz o encerramento.
    async reabrir(ctx, contatoId) {
      const { c } = await participante(ctx, contatoId);
      if (c.encerrado_por !== ctx.usuario.id) throw proibido('Só quem encerrou o contato pode reabri-lo.');
      await db.executar('UPDATE contatos SET encerrado_por = NULL, encerrado_em = NULL WHERE id = ?', c.id);
    },

    async conversa(ctx, contatoId) {
      const { c, a, outroId } = await participante(ctx, contatoId);
      const eu = ctx.usuario.id;
      const [interesses, mensagens, outro, sit, b] = await Promise.all([
        db.todos(`SELECT i.*, g.instrumento FROM interesses i LEFT JOIN vagas g ON g.id = i.vaga_id WHERE i.contato_id = ? ORDER BY i.id`, c.id),
        db.todos('SELECT * FROM mensagens WHERE contato_id = ? ORDER BY id', c.id),
        usuario(outroId),
        anuncios.situacao(a),
        bloqueio(eu, outroId)
      ]);
      const eventos = [];
      const oferecidos = json(c.instrumentos_oferecidos);
      const agrupar = (lista, chave, tipo) => {
        const grupos = new Map();
        for (const i of lista) { const k = i[chave]; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(i); }
        for (const [em, is] of grupos) {
          const insts = is.map(i => i.instrumento).filter(Boolean);
          eventos.push({ tipo, em, de: c.interessado_id, instrumentos: insts.length ? insts : (tipo === 'interesse' ? oferecidos : []) });
        }
      };
      agrupar(interesses, 'criado_em', 'interesse');
      agrupar(interesses.filter(i => i.motivo_fim === 'retirado'), 'encerrado_em', 'retirada');
      for (const m of mensagens) {
        eventos.push({ tipo: 'mensagem', id: m.id, de: m.autor_id, texto: m.texto, em: m.criada_em });
      }
      eventos.sort((x, y) => x.em - y.em || (x.tipo === 'mensagem') - (y.tipo === 'mensagem') || (x.id ?? 0) - (y.id ?? 0));
      const ativos = interesses.filter(i => i.ativo);
      const ultimoFim = interesses.filter(i => !i.ativo).at(-1)?.motivo_fim || null;
      return {
        id: c.id,
        anuncio: { id: a.id, titulo: a.titulo, situacao: sit.estado, formacaoAberta: Boolean(a.formacao_aberta) },
        souAutor: eu === a.autor_id,
        outro: perfilDe(outro),
        ativos: ativos.map(i => i.instrumento ?? null),
        instrumentosOferecidos: oferecidos,
        porVaga: !a.formacao_aberta,
        decisao: c.decisao,
        decididoEm: c.decidido_em,
        estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
        eventos,
        encerrado: c.encerrado_por ? (c.encerrado_por === eu ? 'eu' : 'outro') : null,
        bloqueio: b ? (b.bloqueador_id === eu ? 'eu' : 'outro') : null
      };
    },

    // Sem N+1: busca contatos, última mensagem, contagem de não lidas, perfis e interesses em lote.
    async conversas(ctx) {
      const eu = ctx.usuario.id;
      const linhas = await db.todos(`SELECT c.*, a.autor_id, a.titulo, a.formacao_aberta,
          (SELECT COUNT(*) FROM mensagens m WHERE m.contato_id = c.id AND m.autor_id <> ?
            AND m.id > CASE WHEN a.autor_id = ? THEN c.lido_autor_msg_id ELSE c.lido_interessado_msg_id END) AS nao_lidos,
          (SELECT MAX(criado_em) FROM interesses i WHERE i.contato_id = c.id) AS ultimo_interesse
        FROM contatos c JOIN anuncios a ON a.id = c.anuncio_id
        WHERE c.interessado_id = ? OR a.autor_id = ?`, eu, eu, eu, eu);
      if (!linhas.length) return [];
      const contatoIds = linhas.map(c => c.id);
      const outroIds = [...new Set(linhas.map(c => c.autor_id === eu ? c.interessado_id : c.autor_id))];
      const [outros, todosInteresses, ultimasMsgs] = await Promise.all([
        db.todos('SELECT id, nome, instrumentos, foto IS NOT NULL AS tem_foto, foto_atualizada_em FROM usuarios WHERE id = ANY(?::bigint[])', outroIds),
        db.todos(`SELECT i.*, g.instrumento FROM interesses i LEFT JOIN vagas g ON g.id = i.vaga_id WHERE i.contato_id = ANY(?::bigint[]) ORDER BY g.ordem, i.id`, contatoIds),
        db.todos(`SELECT DISTINCT ON (contato_id) * FROM mensagens WHERE contato_id = ANY(?::bigint[]) ORDER BY contato_id, id DESC`, contatoIds)
      ]);
      const outroPor = new Map(outros.map(u => [u.id, perfilDe(u)]));
      const intsPor = agruparPor(todosInteresses, 'contato_id');
      const ultimaPor = new Map(ultimasMsgs.map(m => [m.contato_id, m]));
      return linhas.map(c => {
        const outroId = c.autor_id === eu ? c.interessado_id : c.autor_id;
        const ints = intsPor.get(c.id) || [];
        const ativos = ints.filter(i => i.ativo);
        const ultimoFim = ints.filter(i => !i.ativo).at(-1)?.motivo_fim || null;
        const ultima = ultimaPor.get(c.id) || null;
        return {
          id: c.id,
          anuncio: { id: c.anuncio_id, titulo: c.titulo, formacaoAberta: Boolean(c.formacao_aberta) },
          souAutor: c.autor_id === eu,
          outro: outroPor.get(outroId),
          ativos: ativos.map(i => i.instrumento ?? null),
          instrumentosOferecidos: json(c.instrumentos_oferecidos),
          decisao: c.decisao,
          estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
          ultima: ultima ? { de: ultima.autor_id, texto: ultima.texto, em: ultima.criada_em } : null,
          naoLidos: c.nao_lidos,
          encerrado: Boolean(c.encerrado_por),
          em: Math.max(ultima?.criada_em ?? 0, c.decidido_em ?? 0, c.ultimo_interesse ?? c.criado_em)
        };
      }).sort((x, y) => y.em - x.em);
    },

    // Só quem publicou vê quem se candidatou (sem N+1).
    async interessados(ctx, anuncioId) {
      const a = await anuncios.carregar(anuncioId);
      if (a.autor_id !== ctx.usuario.id) throw proibido('Só quem publicou vê quem se candidatou.');
      const contatos = await db.todos(`SELECT c.*, u.id AS u_id, u.nome AS u_nome, u.instrumentos AS u_instrumentos,
          u.foto IS NOT NULL AS u_tem_foto, u.foto_atualizada_em AS u_foto_versao
        FROM contatos c JOIN usuarios u ON u.id = c.interessado_id
        WHERE c.anuncio_id = ? ORDER BY c.id DESC`, a.id);
      if (!contatos.length) return [];
      const todosInteresses = await db.todos(`SELECT i.*, g.instrumento FROM interesses i LEFT JOIN vagas g ON g.id = i.vaga_id
        WHERE i.contato_id = ANY(?::bigint[]) ORDER BY g.ordem, i.id`, contatos.map(c => c.id));
      const intsPor = agruparPor(todosInteresses, 'contato_id');
      return contatos.map(c => {
        const ints = intsPor.get(c.id) || [];
        const ativos = ints.filter(i => i.ativo);
        const ultimoFim = ints.filter(i => !i.ativo).at(-1)?.motivo_fim || null;
        return {
          contatoId: c.id,
          usuario: {
            id: c.u_id, nome: c.u_nome, instrumentos: json(c.u_instrumentos),
            temFoto: Boolean(c.u_tem_foto), fotoVersao: c.u_foto_versao || 0
          },
          ativos: ativos.map(i => ({ vagaId: i.vaga_id, instrumento: i.instrumento ?? null })),
          instrumentosOferecidos: json(c.instrumentos_oferecidos),
          decisao: c.decisao,
          estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
          encerrado: Boolean(c.encerrado_por)
        };
      });
    },

    async meuContato(ctx, anuncioId) {
      if (!ctx?.usuario) return null;
      const c = await contatoPorPar(anuncioId, ctx.usuario.id);
      if (!c) return null;
      const ints = await db.todos('SELECT * FROM interesses WHERE contato_id = ? ORDER BY id', c.id);
      const ativos = ints.filter(i => i.ativo);
      const ultimoFim = ints.filter(i => !i.ativo).at(-1)?.motivo_fim || null;
      return {
        id: c.id,
        ativos: ativos.map(i => i.vaga_id ?? null),
        instrumentosOferecidos: json(c.instrumentos_oferecidos),
        decisao: c.decisao,
        estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
        encerrado: Boolean(c.encerrado_por)
      };
    },

    temContatoCom: async (ctx, anuncioId) => Boolean(ctx?.usuario && Number.isSafeInteger(anuncioId) && await contatoPorPar(anuncioId, ctx.usuario.id)),

    // Há relação de candidatura entre as duas contas (em qualquer sentido)?
    relacionados: async (a, b) => Boolean(await db.um(`SELECT 1 FROM contatos c JOIN anuncios x ON x.id = c.anuncio_id
        WHERE (c.interessado_id = ? AND x.autor_id = ?) OR (c.interessado_id = ? AND x.autor_id = ?) LIMIT 1`, a, b, b, a)),

    // Apenas eventos reais (candidaturas, decisões e convites de formação), sem mensagens de chat e sem N+1.
    async avisos(ctx) {
      const linhas = await db.todos(`SELECT av.*, COALESCE(av.anuncio_id, c.anuncio_id) AS ref_anuncio_id, a.titulo,
          u.id AS de_u_id, u.nome AS de_nome, u.instrumentos AS de_instrumentos, u.foto IS NOT NULL AS de_tem_foto, u.foto_atualizada_em AS de_foto_versao
        FROM avisos av
        JOIN usuarios u ON u.id = av.de_id
        LEFT JOIN contatos c ON c.id = av.contato_id
        LEFT JOIN anuncios a ON a.id = COALESCE(av.anuncio_id, c.anuncio_id)
        WHERE av.usuario_id = ? AND av.tipo <> 'mensagem'
        ORDER BY av.id DESC LIMIT 100`, ctx.usuario.id);
      return linhas.map(n => ({
        id: n.id, tipo: n.tipo, contatoId: n.contato_id, anuncioId: n.ref_anuncio_id,
        de: {
          id: n.de_u_id, nome: n.de_nome, instrumentos: json(n.de_instrumentos),
          temFoto: Boolean(n.de_tem_foto), fotoVersao: n.de_foto_versao || 0
        },
        resumo: n.resumo, titulo: n.titulo, lido: Boolean(n.lido), em: n.criado_em
      }));
    },

    async contagens(ctx) {
      const eu = ctx.usuario.id;
      const [av, msgs] = await Promise.all([
        db.um(`SELECT COUNT(*) AS n FROM avisos WHERE usuario_id = ? AND lido = 0 AND tipo <> 'mensagem'`, eu),
        db.um(`SELECT COUNT(*) AS n FROM mensagens m
          JOIN contatos c ON c.id = m.contato_id
          JOIN anuncios a ON a.id = c.anuncio_id
          WHERE (c.interessado_id = ? OR a.autor_id = ?) AND m.autor_id <> ?
            AND m.id > CASE WHEN a.autor_id = ? THEN c.lido_autor_msg_id ELSE c.lido_interessado_msg_id END`, eu, eu, eu, eu)
      ]);
      return { naoLidos: av.n, conversasNaoLidas: msgs.n };
    },

    async marcarLidos(ctx, { contatoId, avisoId, anuncioId } = {}) {
      if (contatoId != null) await marcarConversaLida(ctx, contatoId);
      else if (avisoId != null) await db.executar('UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND id = ?', ctx.usuario.id, v.id(avisoId));
      else if (anuncioId != null) await db.executar('UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND anuncio_id = ?', ctx.usuario.id, v.id(anuncioId));
      else await db.executar(`UPDATE avisos SET lido = 1 WHERE usuario_id = ? AND tipo <> 'mensagem'`, ctx.usuario.id);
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
