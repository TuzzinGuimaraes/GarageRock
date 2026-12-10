// Candidaturas, triagem (em análise / aprovado / não selecionado), conversas, avisos e bloqueios.
import { and, asc, desc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { anuncios, avisos, bloqueios, contatos, ensaioParticipantes, ensaios, interesses, mensagens, usuarios, vagas } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { ServicoAnuncios } from './anuncios.js';
import type { ServicoBanda } from './banda.js';
import type { ServicoEstouDisponivel } from './estou-disponivel.js';
import type { CargaPush } from '../push.js';
import { recusar, proibido, naoEncontrado, conflito, exigir, validar, validarId } from '../erros.js';
import { inicioDaJanelaDeResposta } from '../../shared/tempo.js';
import { REGIOES } from '../../shared/catalogo.js';
import { candidaturaSchema, convidarDisponivelSchema, decisaoSchema, mensagemSchema } from '../../shared/schemas.js';
import type {
  Aviso, Bloqueado, CandidatoResumo, Contagens, ConversaDetalhe,
  ConversaResumo, DecisaoCandidatura, EstadoCandidatura, EventoConversa, MeuContato, NivelVaga, OrigemCandidatura, ProximoEnsaioResumo, StatusPresenca, UsuarioCurto
} from '../../shared/tipos.js';

const juntar = (xs: string[]) => xs.length < 2 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' e ' + xs.at(-1);
const json = <T>(s: string, padrao: T): T => { try { return JSON.parse(s) as T; } catch { return padrao; } };
const origemDe = (c: { origem: string }): OrigemCandidatura => (c.origem === 'convite' ? 'convite' : 'candidatura');

function agruparPor<T, K extends keyof T>(linhas: T[], chave: K): Map<T[K], T[]> {
  const mapa = new Map<T[K], T[]>();
  for (const x of linhas) {
    let lista = mapa.get(x[chave]);
    if (!lista) { lista = []; mapa.set(x[chave], lista); }
    lista.push(x);
  }
  return mapa;
}

function perfilDe(u: { id: number; nome: string; instrumentos: string; temFoto: boolean; fotoAtualizadaEm: number }): UsuarioCurto {
  return {
    id: u.id,
    nome: u.nome,
    instrumentos: json<string[]>(u.instrumentos, []),
    temFoto: Boolean(u.temFoto),
    fotoVersao: u.fotoAtualizadaEm || 0
  };
}

function estadoCandidatura(
  c: { decisao: string; encerradoPor: number | null },
  ativos: unknown[],
  ultimoFim: string | null
): EstadoCandidatura {
  if (c.decisao === 'aprovado') return 'aprovado';
  if (c.decisao === 'recusado') return 'recusado';
  if (c.encerradoPor) return 'encerrado';
  if (ativos.length) return 'pendente';
  return ultimoFim === 'retirado' ? 'retirado' : 'vaga-fechada';
}

export function criarContatos({
  db,
  agora,
  anuncios: servicoAnuncios,
  banda: servicoBanda,
  estouDisponivel,
  ensaiosPendentes,
  notificar = () => {}
}: {
  db: Banco;
  agora: () => number;
  anuncios: ServicoAnuncios;
  banda: ServicoBanda;
  estouDisponivel: ServicoEstouDisponivel;
  ensaiosPendentes: (usuarioId: number) => Promise<number>;
  notificar?: (usuarioId: number, carga: CargaPush) => void;
}) {
  const contatoPorPar = async (anuncioId: number, interessadoId: number) =>
    (await db.orm.select().from(contatos).where(and(eq(contatos.anuncioId, anuncioId), eq(contatos.interessadoId, interessadoId))).limit(1))[0];
  const contatoPorId = async (id: number) =>
    (await db.orm.select().from(contatos).where(eq(contatos.id, id)).limit(1))[0];

  const usuario = async (id: number) => (await db.orm.select({
    id: usuarios.id,
    nome: usuarios.nome,
    instrumentos: usuarios.instrumentos,
    suspensoEm: usuarios.suspensoEm,
    temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
    fotoAtualizadaEm: usuarios.fotoAtualizadaEm
  }).from(usuarios).where(eq(usuarios.id, id)).limit(1))[0];

  const ativosDe = (contatoId: number) => db.orm.select({
    id: interesses.id,
    vagaId: interesses.vagaId,
    instrumento: vagas.instrumento
  })
    .from(interesses)
    .leftJoin(vagas, eq(vagas.id, interesses.vagaId))
    .where(and(eq(interesses.contatoId, contatoId), eq(interesses.ativo, 1)))
    .orderBy(asc(vagas.ordem), asc(interesses.id));

  const bloqueio = async (a: number, b: number) => (await db.orm.select({ bloqueadorId: bloqueios.bloqueadorId })
    .from(bloqueios)
    .where(or(
      and(eq(bloqueios.bloqueadorId, a), eq(bloqueios.bloqueadoId, b)),
      and(eq(bloqueios.bloqueadorId, b), eq(bloqueios.bloqueadoId, a))
    )).limit(1))[0];

  async function participante(ctx: ContextoSessao, contatoId: unknown) {
    const c = await contatoPorId(validarId(contatoId, 'Conversa'));
    if (!c) throw naoEncontrado('Conversa não encontrada.');
    const a = await servicoAnuncios.carregar(c.anuncioId);
    const eu = ctx.usuario.id;
    if (eu !== c.interessadoId && eu !== a.autorId) throw naoEncontrado('Conversa não encontrada.');
    return { c, a, outroId: eu === a.autorId ? c.interessadoId : a.autorId };
  }

  async function avisar(
    paraId: number,
    tipo: 'interesse' | 'decisao' | 'convite',
    ref: { contatoId?: number | null; anuncioId?: number | null },
    deId: number,
    resumo: string,
    push?: CargaPush
  ) {
    await db.orm.insert(avisos).values({
      usuarioId: paraId,
      tipo,
      contatoId: ref.contatoId ?? null,
      anuncioId: ref.anuncioId ?? null,
      deId,
      resumo,
      criadoEm: agora()
    });
    if (push) db.depois(() => notificar(paraId, push));
  }

  async function marcarConversaLida(ctx: ContextoSessao, contatoId: unknown) {
    const { c, a } = await participante(ctx, contatoId);
    const [{ maxId }] = await db.orm.select({ maxId: sql<number>`COALESCE(MAX(${mensagens.id}), 0)` })
      .from(mensagens).where(eq(mensagens.contatoId, c.id));
    if (a.autorId === ctx.usuario.id) {
      await db.orm.update(contatos)
        .set({ lidoAutorMsgId: sql`GREATEST(${contatos.lidoAutorMsgId}, ${maxId})` })
        .where(eq(contatos.id, c.id));
    } else {
      await db.orm.update(contatos)
        .set({ lidoInteressadoMsgId: sql`GREATEST(${contatos.lidoInteressadoMsgId}, ${maxId})` })
        .where(eq(contatos.id, c.id));
    }
    await db.orm.update(avisos).set({ lido: 1 }).where(and(eq(avisos.usuarioId, ctx.usuario.id), eq(avisos.contatoId, c.id)));
  }

  return {
    bloqueio,
    marcarConversaLida,

    async demonstrarInteresse(ctx: ContextoSessao, anuncioId: unknown, entrada: unknown) {
      const a = await servicoAnuncios.carregar(anuncioId);
      const eu = ctx.usuario.id;
      exigir(await servicoBanda.papel(eu, a) !== 'lider', 'Você não pode se candidatar ao próprio anúncio.');
      const listaVagas = await servicoAnuncios.vagasDe(a.id);
      exigir((await servicoAnuncios.situacao(a, listaVagas)).visivel, 'Este anúncio não está disponível para candidaturas.');
      if (await bloqueio(eu, a.autorId)) throw proibido('Não é possível entrar em contato com esta conta.');

      const normalizado = Array.isArray(entrada) ? { vagas: entrada } : (entrada ?? {});
      const d = validar(candidaturaSchema, normalizado);
      const porVaga = !a.formacaoAberta;

      let alvos: (typeof listaVagas[number] | null)[];
      let oferecidos: string[] = [];
      if (porVaga) {
        const ids = [...new Set(d.vagas || [])];
        exigir(ids.length > 0, 'Escolha ao menos uma vaga aberta.');
        alvos = ids.map(id => {
          const encontrada = listaVagas.find(x => x.id === id && x.aberta);
          if (!encontrada) throw recusar('Escolha só vagas abertas deste anúncio.');
          return encontrada;
        });
      } else {
        exigir(!d.vagas?.length, 'Este anúncio usa formação em aberto e não tem vagas específicas.');
        alvos = [null];
        oferecidos = d.instrumentos?.length ? [...new Set(d.instrumentos)] : json<string[]>(ctx.usuario.instrumentos, []).slice(0, 5);
      }

      const t = agora();
      return db.transacao(async tx => {
        await tx.insert(contatos)
          .values({ anuncioId: a.id, interessadoId: eu, criadoEm: t })
          .onConflictDoNothing({ target: [contatos.anuncioId, contatos.interessadoId] });
        // Trava a linha do contato para impedir candidaturas duplicadas em paralelo.
        const [c] = await tx.select().from(contatos)
          .where(and(eq(contatos.anuncioId, a.id), eq(contatos.interessadoId, eu)))
          .for('update');
        if (c.decisao === 'recusado') throw conflito('A banda encerrou esta candidatura.', 'recusado');
        if (c.encerradoPor) throw conflito('Este contato foi encerrado.', 'encerrado');
        const ativos = await ativosDe(c.id);
        const novos = alvos.filter(g => !ativos.some(x => (x.vagaId ?? null) === (g?.id ?? null)));
        if (!novos.length) throw conflito('Sua candidatura já está registrada.', 'repetido');
        await tx.insert(interesses).values(novos.map(g => ({ contatoId: c.id, vagaId: g?.id ?? null, criadoEm: t })));
        if (!porVaga) {
          await tx.update(contatos).set({ instrumentosOferecidos: JSON.stringify(oferecidos) }).where(eq(contatos.id, c.id));
        }
        const sobre = porVaga
          ? `em ${juntar(novos.map(g => g!.instrumento))}`
          : (oferecidos.length ? `oferecendo ${juntar(oferecidos)}` : 'na formação em aberto');
        await avisar(a.autorId, 'interesse', { contatoId: c.id, anuncioId: a.id }, eu, sobre, {
          titulo: `Nova candidatura · ${a.titulo}`,
          corpo: `${ctx.usuario.nome} se candidatou ${sobre}`,
          url: `/conversa/${c.id}`
        });
        return { contatoId: c.id };
      });
    },

    async retirarInteresse(ctx: ContextoSessao, anuncioId: unknown) {
      const a = await servicoAnuncios.carregar(anuncioId);
      const c = await contatoPorPar(a.id, ctx.usuario.id);
      if (!c) throw recusar('Não há candidatura ativa para retirar.');
      const t = agora();
      await db.transacao(async tx => {
        const atualizados = await tx.update(interesses)
          .set({ ativo: 0, encerradoEm: t, motivoFim: 'retirado' })
          .where(and(eq(interesses.contatoId, c.id), eq(interesses.ativo, 1)))
          .returning({ id: interesses.id });
        if (!atualizados.length) throw recusar('Não há candidatura ativa para retirar.');
        if (c.decisao === 'aprovado') {
          await tx.update(contatos).set({ decisao: 'pendente', decididoEm: null }).where(eq(contatos.id, c.id));
        }
      });
    },

    /**
     * O Líder convida um músico com Estou disponível para uma Vaga: a Candidatura nasce aprovada pela Banda, com a
     * Conversa aberta e a origem `convite`. Se o músico já tem Candidatura neste Anúncio, ela é reaproveitada.
     */
    async convidar(ctx: ContextoSessao, anuncioId: unknown, vagaId: unknown, entrada: unknown) {
      const { banda: a } = await servicoBanda.exigir(ctx, validarId(anuncioId, 'Anúncio'), 'gerir');
      const vid = validarId(vagaId, 'Vaga');
      const vaga = (await servicoAnuncios.vagasDe(a.id)).find(v => v.id === vid);
      if (!vaga) throw naoEncontrado('Vaga não encontrada.');
      exigir(vaga.aberta, 'Reabra a vaga para convidar.');
      const { usuarioId: musicoId } = validar(convidarDisponivelSchema, entrada);
      const eu = ctx.usuario.id;
      exigir(musicoId !== eu, 'Você não pode convidar a si mesmo.');
      const papel = await servicoBanda.papel(musicoId, a);
      exigir(papel !== 'lider' && papel !== 'integrante', 'Este músico já faz parte da banda.');
      if (await bloqueio(eu, musicoId)) throw proibido('Não é possível entrar em contato com esta conta.');
      if (!await estouDisponivel.disponivelPara(musicoId, vaga.instrumento)) {
        throw naoEncontrado('Este músico não está disponível para esta vaga.');
      }

      const t = agora();
      return db.transacao(async tx => {
        const novos = await tx.insert(contatos)
          .values({ anuncioId: a.id, interessadoId: musicoId, criadoEm: t, origem: 'convite', decisao: 'aprovado', decididoEm: t })
          .onConflictDoNothing({ target: [contatos.anuncioId, contatos.interessadoId] })
          .returning({ id: contatos.id });
        // Trava a linha: dois convites em paralelo não duplicam a Vaga nem o Aviso.
        const [c] = await tx.select().from(contatos)
          .where(and(eq(contatos.anuncioId, a.id), eq(contatos.interessadoId, musicoId)))
          .for('update');
        if (c.encerradoPor) throw conflito('Este contato foi encerrado.', 'encerrado');
        const naVaga = (await ativosDe(c.id)).some(x => x.vagaId === vaga.id);
        if (!naVaga) await tx.insert(interesses).values({ contatoId: c.id, vagaId: vaga.id, criadoEm: t });
        const aprovou = c.decisao !== 'aprovado';
        if (aprovou) await tx.update(contatos).set({ decisao: 'aprovado', decididoEm: t }).where(eq(contatos.id, c.id));
        if (novos.length || !naVaga || aprovou) {
          await avisar(musicoId, 'decisao', { contatoId: c.id, anuncioId: a.id }, eu, 'convidado', {
            titulo: `Convite · ${a.titulo}`,
            corpo: `${ctx.usuario.nome} viu que você está disponível e convidou você para tocar ${vaga.instrumento}. Responda na Conversa.`,
            url: `/conversa/${c.id}`
          });
        }
        return { contatoId: c.id };
      });
    },

    async decidir(ctx: ContextoSessao, contatoId: unknown, decisaoEntrada: unknown) {
      const { c, a, outroId } = await participante(ctx, contatoId);
      await servicoBanda.exigir(ctx, a.id, 'gerir', { incluirRemovida: true });
      const { decisao } = validar(decisaoSchema, { decisao: decisaoEntrada });
      if (decisao === 'aprovado') {
        if (await bloqueio(ctx.usuario.id, outroId)) throw proibido('Não é possível aprovar esta conta.');
        if ((await usuario(outroId)).suspensoEm) throw recusar('Esta conta não está disponível.');
      }
      if (c.decisao === decisao) return { decisao };
      const t = agora();
      const anterior = c.decisao;
      await db.transacao(async tx => {
        await tx.update(contatos)
          .set({ decisao, decididoEm: decisao === 'pendente' ? null : t })
          .where(eq(contatos.id, c.id));
        if (decisao === 'aprovado') {
          await avisar(c.interessadoId, 'decisao', { contatoId: c.id, anuncioId: a.id }, ctx.usuario.id, 'aprovado', {
            titulo: `Candidatura aprovada · ${a.titulo}`,
            corpo: 'A banda aprovou sua candidatura para avançar.',
            url: `/conversa/${c.id}`
          });
        } else if (decisao === 'recusado') {
          await avisar(c.interessadoId, 'decisao', { contatoId: c.id, anuncioId: a.id }, ctx.usuario.id, 'recusado', {
            titulo: `Atualização · ${a.titulo}`,
            corpo: 'A banda seguiu com outro perfil desta vez.',
            url: `/conversa/${c.id}`
          });
        } else if (anterior === 'recusado') {
          await avisar(c.interessadoId, 'decisao', { contatoId: c.id, anuncioId: a.id }, ctx.usuario.id, 'reaberto', {
            titulo: `Candidatura reaberta · ${a.titulo}`,
            corpo: 'A banda colocou sua candidatura de volta em análise.',
            url: `/conversa/${c.id}`
          });
        }
      });
      return { decisao };
    },

    async enviarMensagem(ctx: ContextoSessao, contatoId: unknown, textoEntrada: unknown) {
      const { c, a, outroId } = await participante(ctx, contatoId);
      const { texto: corpo } = validar(mensagemSchema, { texto: textoEntrada });
      if (c.decisao === 'recusado') throw conflito('Esta candidatura foi encerrada pela banda.', 'recusado');
      if (c.encerradoPor) throw conflito('Este contato foi encerrado.', 'encerrado');
      if (await bloqueio(ctx.usuario.id, outroId)) throw proibido('Não é possível enviar mensagens para esta conta.');
      if ((await usuario(outroId)).suspensoEm) throw recusar('Esta conta não está disponível.');
      return db.transacao(async tx => {
        const [{ id }] = await tx.insert(mensagens).values({
          contatoId: c.id,
          autorId: ctx.usuario.id,
          texto: corpo,
          criadaEm: agora()
        }).returning({ id: mensagens.id });
        if (a.autorId === ctx.usuario.id) {
          await tx.update(contatos).set({ lidoAutorMsgId: sql`GREATEST(${contatos.lidoAutorMsgId}, ${id})` }).where(eq(contatos.id, c.id));
        } else {
          await tx.update(contatos).set({ lidoInteressadoMsgId: sql`GREATEST(${contatos.lidoInteressadoMsgId}, ${id})` }).where(eq(contatos.id, c.id));
        }
        const curto = corpo.length > 80 ? corpo.slice(0, 80) + '…' : corpo;
        db.depois(() => notificar(outroId, { titulo: `${a.titulo} · ${ctx.usuario.nome}`, corpo: curto, url: `/conversa/${c.id}` }));
        return { id };
      });
    },

    async encerrar(ctx: ContextoSessao, contatoId: unknown) {
      const { c } = await participante(ctx, contatoId);
      const r = await db.orm.update(contatos)
        .set({ encerradoPor: ctx.usuario.id, encerradoEm: agora() })
        .where(and(eq(contatos.id, c.id), isNull(contatos.encerradoPor)))
        .returning({ id: contatos.id });
      if (!r.length) throw conflito('Este contato já está encerrado.');
    },

    async reabrir(ctx: ContextoSessao, contatoId: unknown) {
      const { c } = await participante(ctx, contatoId);
      if (c.encerradoPor !== ctx.usuario.id) throw proibido('Só quem encerrou o contato pode reabri-lo.');
      await db.orm.update(contatos).set({ encerradoPor: null, encerradoEm: null }).where(eq(contatos.id, c.id));
    },

    async conversa(ctx: ContextoSessao, contatoId: unknown): Promise<ConversaDetalhe> {
      const { c, a, outroId } = await participante(ctx, contatoId);
      const eu = ctx.usuario.id;
      const [listaInteresses, listaMensagens, outro, sit, b] = await Promise.all([
        db.orm.select({
          id: interesses.id,
          vagaId: interesses.vagaId,
          ativo: interesses.ativo,
          criadoEm: interesses.criadoEm,
          encerradoEm: interesses.encerradoEm,
          motivoFim: interesses.motivoFim,
          instrumento: vagas.instrumento
        }).from(interesses).leftJoin(vagas, eq(vagas.id, interesses.vagaId)).where(eq(interesses.contatoId, c.id)).orderBy(asc(interesses.id)),
        db.orm.select().from(mensagens).where(eq(mensagens.contatoId, c.id)).orderBy(asc(mensagens.id)),
        usuario(outroId),
        servicoAnuncios.situacao(a),
        bloqueio(eu, outroId)
      ]);
      const eventos: EventoConversa[] = [];
      const oferecidos = json<string[]>(c.instrumentosOferecidos, []);
      const origem = origemDe(c);
      const agrupar = (lista: typeof listaInteresses, chave: 'criadoEm' | 'encerradoEm', tipo: 'interesse' | 'retirada') => {
        const grupos = new Map<number, typeof listaInteresses>();
        for (const i of lista) {
          const k = i[chave]!;
          let g = grupos.get(k);
          if (!g) { g = []; grupos.set(k, g); }
          g.push(i);
        }
        for (const [em, is] of grupos) {
          const insts = is.map(i => i.instrumento).filter((x): x is string => Boolean(x));
          // Na Candidatura que nasceu de convite, o primeiro gesto é da Banda, não do músico.
          if (tipo === 'interesse' && origem === 'convite' && em === c.criadoEm) {
            eventos.push({ tipo: 'convite', em, de: a.autorId, instrumentos: insts });
            continue;
          }
          eventos.push({ tipo, em, de: c.interessadoId, instrumentos: insts.length ? insts : (tipo === 'interesse' ? oferecidos : []) });
        }
      };
      agrupar(listaInteresses, 'criadoEm', 'interesse');
      agrupar(listaInteresses.filter(i => i.motivoFim === 'retirado'), 'encerradoEm', 'retirada');
      for (const m of listaMensagens) {
        eventos.push({ tipo: 'mensagem', id: m.id, de: m.autorId, texto: m.texto, em: m.criadaEm });
      }
      eventos.sort((x, y) => x.em - y.em || Number(x.tipo === 'mensagem') - Number(y.tipo === 'mensagem') || ((x.tipo === 'mensagem' ? x.id : 0) - (y.tipo === 'mensagem' ? y.id : 0)));
      const ativos = listaInteresses.filter(i => i.ativo);
      const ultimoFim = listaInteresses.filter(i => !i.ativo).at(-1)?.motivoFim ?? null;

      const [proxRow] = await db.orm.select({
        id: ensaios.id,
        titulo: ensaios.titulo,
        dataInicio: ensaios.dataInicio,
        duracaoMin: ensaios.duracaoMin,
        localTexto: ensaios.localTexto,
        instrumentos: ensaioParticipantes.instrumentos,
        status: ensaioParticipantes.status,
        partUsuarioId: ensaioParticipantes.usuarioId
      })
        .from(ensaioParticipantes)
        .innerJoin(ensaios, eq(ensaios.id, ensaioParticipantes.ensaioId))
        .where(and(
          eq(ensaioParticipantes.contatoId, c.id),
          isNull(ensaios.canceladoEm),
          gt(ensaios.dataInicio, inicioDaJanelaDeResposta(agora()))
        ))
        .orderBy(asc(ensaios.dataInicio))
        .limit(1);

      const proximoEnsaio: ProximoEnsaioResumo | null = proxRow ? {
        id: proxRow.id,
        titulo: proxRow.titulo,
        dataInicio: proxRow.dataInicio,
        duracaoMin: proxRow.duracaoMin,
        localTexto: proxRow.localTexto,
        instrumentos: json<string[]>(proxRow.instrumentos, []),
        status: proxRow.status as StatusPresenca,
        meuStatus: proxRow.partUsuarioId === eu ? (proxRow.status as StatusPresenca) : 'confirmado'
      } : null;

      return {
        id: c.id,
        anuncio: { id: a.id, titulo: a.titulo, situacao: sit.estado, formacaoAberta: Boolean(a.formacaoAberta) },
        souAutor: eu === a.autorId,
        outro: perfilDe(outro),
        ativos: ativos.map(i => i.instrumento ?? null),
        instrumentosOferecidos: oferecidos,
        porVaga: !a.formacaoAberta,
        decisao: c.decisao as DecisaoCandidatura,
        decididoEm: c.decididoEm,
        estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
        eventos,
        encerrado: c.encerradoPor ? (c.encerradoPor === eu ? 'eu' : 'outro') : null,
        bloqueio: b ? (b.bloqueadorId === eu ? 'eu' : 'outro') : null,
        proximoEnsaio,
        origem
      };
    },

    async conversas(ctx: ContextoSessao): Promise<ConversaResumo[]> {
      const eu = ctx.usuario.id;
      const linhas = await db.orm.select({
        contato: contatos,
        autorId: anuncios.autorId,
        titulo: anuncios.titulo,
        formacaoAberta: anuncios.formacaoAberta,
        naoLidos: sql<number>`(SELECT COUNT(*) FROM mensagens m WHERE m.contato_id = ${contatos.id} AND m.autor_id <> ${eu} AND m.id > CASE WHEN ${anuncios.autorId} = ${eu} THEN ${contatos.lidoAutorMsgId} ELSE ${contatos.lidoInteressadoMsgId} END)`,
        ultimoInteresse: sql<number | null>`(SELECT MAX(criado_em) FROM interesses i WHERE i.contato_id = ${contatos.id})`
      })
        .from(contatos)
        .innerJoin(anuncios, eq(anuncios.id, contatos.anuncioId))
        .where(or(eq(contatos.interessadoId, eu), eq(anuncios.autorId, eu)));

      if (!linhas.length) return [];
      const contatoIds = linhas.map(x => x.contato.id);
      const outroIds = [...new Set(linhas.map(x => x.autorId === eu ? x.contato.interessadoId : x.autorId))];

      const [outros, todosInteresses, todasUltimas] = await Promise.all([
        db.orm.select({
          id: usuarios.id, nome: usuarios.nome, instrumentos: usuarios.instrumentos,
          temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`, fotoAtualizadaEm: usuarios.fotoAtualizadaEm
        }).from(usuarios).where(inArray(usuarios.id, outroIds)),
        db.orm.select({
          contatoId: interesses.contatoId, ativo: interesses.ativo, motivoFim: interesses.motivoFim, instrumento: vagas.instrumento
        }).from(interesses).leftJoin(vagas, eq(vagas.id, interesses.vagaId))
          .where(inArray(interesses.contatoId, contatoIds)).orderBy(asc(vagas.ordem), asc(interesses.id)),
        db.orm.selectDistinctOn([mensagens.contatoId])
          .from(mensagens)
          .where(inArray(mensagens.contatoId, contatoIds))
          .orderBy(mensagens.contatoId, desc(mensagens.id))
      ]);

      const outroPor = new Map(outros.map(u => [u.id, perfilDe(u)]));
      const intsPor = agruparPor(todosInteresses, 'contatoId');
      const ultimaPor = new Map(todasUltimas.map(m => [m.contatoId, m]));

      return linhas.map(x => {
        const c = x.contato;
        const outroId = x.autorId === eu ? c.interessadoId : x.autorId;
        const ints = intsPor.get(c.id) || [];
        const ativos = ints.filter(i => i.ativo);
        const ultimoFim = ints.filter(i => !i.ativo).at(-1)?.motivoFim ?? null;
        const ultima = ultimaPor.get(c.id) || null;
        return {
          id: c.id,
          anuncio: { id: c.anuncioId, titulo: x.titulo, formacaoAberta: Boolean(x.formacaoAberta) },
          souAutor: x.autorId === eu,
          outro: outroPor.get(outroId)!,
          ativos: ativos.map(i => i.instrumento ?? null),
          instrumentosOferecidos: json<string[]>(c.instrumentosOferecidos, []),
          decisao: c.decisao as DecisaoCandidatura,
          estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
          ultima: ultima ? { de: ultima.autorId, texto: ultima.texto, em: ultima.criadaEm } : null,
          naoLidos: Number(x.naoLidos),
          encerrado: Boolean(c.encerradoPor),
          em: Math.max(ultima?.criadaEm ?? 0, c.decididoEm ?? 0, x.ultimoInteresse ?? c.criadoEm),
          origem: origemDe(c)
        };
      }).sort((a, b) => b.em - a.em);
    },

    async interessados(ctx: ContextoSessao, anuncioId: unknown): Promise<CandidatoResumo[]> {
      const a = await servicoAnuncios.carregar(anuncioId);
      await servicoBanda.exigir(ctx, a.id, 'gerir', { incluirRemovida: true });
      const lista = await db.orm.select({
        contato: contatos,
        uId: usuarios.id,
        uNome: usuarios.nome,
        uInstrumentos: usuarios.instrumentos,
        uTemFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
        uFotoVersao: usuarios.fotoAtualizadaEm
      })
        .from(contatos)
        .innerJoin(usuarios, eq(usuarios.id, contatos.interessadoId))
        .where(eq(contatos.anuncioId, a.id))
        .orderBy(desc(contatos.id));

      if (!lista.length) return [];
      const todosInteresses = await db.orm.select({
        contatoId: interesses.contatoId, vagaId: interesses.vagaId, ativo: interesses.ativo,
        motivoFim: interesses.motivoFim, instrumento: vagas.instrumento
      }).from(interesses).leftJoin(vagas, eq(vagas.id, interesses.vagaId))
        .where(inArray(interesses.contatoId, lista.map(x => x.contato.id)))
        .orderBy(asc(vagas.ordem), asc(interesses.id));
      const intsPor = agruparPor(todosInteresses, 'contatoId');
      const comTryout = new Set((await db.orm.select({ contatoId: ensaioParticipantes.contatoId })
        .from(ensaioParticipantes)
        .innerJoin(ensaios, eq(ensaios.id, ensaioParticipantes.ensaioId))
        .where(and(inArray(ensaioParticipantes.contatoId, lista.map(x => x.contato.id)), isNull(ensaios.canceladoEm))))
        .map(r => r.contatoId));

      return lista.map(x => {
        const c = x.contato;
        const ints = intsPor.get(c.id) || [];
        const ativos = ints.filter(i => i.ativo);
        const ultimoFim = ints.filter(i => !i.ativo).at(-1)?.motivoFim ?? null;
        return {
          contatoId: c.id,
          usuario: perfilDe({ id: x.uId, nome: x.uNome, instrumentos: x.uInstrumentos, temFoto: x.uTemFoto, fotoAtualizadaEm: x.uFotoVersao }),
          ativos: ativos.map(i => ({ vagaId: i.vagaId, instrumento: i.instrumento ?? null })),
          instrumentosOferecidos: json<string[]>(c.instrumentosOferecidos, []),
          decisao: c.decisao as DecisaoCandidatura,
          estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
          encerrado: Boolean(c.encerradoPor),
          comTryout: comTryout.has(c.id),
          origem: origemDe(c)
        };
      });
    },

    async meuContato(ctx: ContextoSessao | null, anuncioId: number): Promise<MeuContato | null> {
      if (!ctx?.usuario) return null;
      const c = await contatoPorPar(anuncioId, ctx.usuario.id);
      if (!c) return null;
      const ints = await db.orm.select().from(interesses).where(eq(interesses.contatoId, c.id)).orderBy(asc(interesses.id));
      const ativos = ints.filter(i => i.ativo);
      const ultimoFim = ints.filter(i => !i.ativo).at(-1)?.motivoFim ?? null;
      return {
        id: c.id,
        ativos: ativos.map(i => i.vagaId ?? null),
        instrumentosOferecidos: json<string[]>(c.instrumentosOferecidos, []),
        decisao: c.decisao as DecisaoCandidatura,
        estadoCandidatura: estadoCandidatura(c, ativos, ultimoFim),
        encerrado: Boolean(c.encerradoPor)
      };
    },

    temContatoCom: async (ctx: ContextoSessao | null, anuncioId: number) =>
      Boolean(ctx?.usuario && Number.isSafeInteger(anuncioId) && await contatoPorPar(anuncioId, ctx.usuario.id)),

    relacionados: async (a: number, b: number) => Boolean((await db.orm.select({ id: contatos.id })
      .from(contatos)
      .innerJoin(anuncios, eq(anuncios.id, contatos.anuncioId))
      .where(or(
        and(eq(contatos.interessadoId, a), eq(anuncios.autorId, b)),
        and(eq(contatos.interessadoId, b), eq(anuncios.autorId, a))
      )).limit(1))[0]),

    async avisos(ctx: ContextoSessao): Promise<Aviso[]> {
      const eu = ctx.usuario.id;
      const linhas = await db.orm.select({
        id: avisos.id,
        tipo: avisos.tipo,
        contatoId: avisos.contatoId,
        ensaioId: avisos.ensaioId,
        vagaId: vagas.id,
        vagaInstrumento: vagas.instrumento,
        vagaNivel: vagas.nivel,
        vagaAberta: vagas.aberta,
        refAnuncioId: sql<number | null>`COALESCE(${avisos.anuncioId}, ${contatos.anuncioId})`,
        resumo: avisos.resumo,
        lido: avisos.lido,
        em: avisos.criadoEm,
        titulo: anuncios.titulo,
        regiao: anuncios.regiao,
        deId: usuarios.id,
        deNome: usuarios.nome,
        deInstrumentos: usuarios.instrumentos,
        deTemFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
        deFotoVersao: usuarios.fotoAtualizadaEm
      })
        .from(avisos)
        .innerJoin(usuarios, eq(usuarios.id, avisos.deId))
        .leftJoin(contatos, eq(contatos.id, avisos.contatoId))
        .leftJoin(anuncios, eq(anuncios.id, sql`COALESCE(${avisos.anuncioId}, ${contatos.anuncioId})`))
        .leftJoin(vagas, eq(vagas.id, avisos.vagaId))
        .where(and(eq(avisos.usuarioId, eu), ne(avisos.tipo, 'mensagem')))
        .orderBy(desc(avisos.id))
        .limit(100);

      const ensaioIds = [...new Set(linhas.map(l => l.ensaioId).filter((x): x is number => x != null))];
      const ensaioMapa = new Map<number, ProximoEnsaioResumo>();
      if (ensaioIds.length) {
        const rows = await db.orm.select({
          id: ensaios.id,
          titulo: ensaios.titulo,
          dataInicio: ensaios.dataInicio,
          duracaoMin: ensaios.duracaoMin,
          localTexto: ensaios.localTexto,
          canceladoEm: ensaios.canceladoEm,
          instrumentos: ensaioParticipantes.instrumentos,
          status: ensaioParticipantes.status
        })
          .from(ensaios)
          .leftJoin(ensaioParticipantes, and(eq(ensaioParticipantes.ensaioId, ensaios.id), eq(ensaioParticipantes.usuarioId, eu)))
          .where(inArray(ensaios.id, ensaioIds));
        for (const r of rows) {
          if (r.canceladoEm) continue;
          ensaioMapa.set(r.id, {
            id: r.id,
            titulo: r.titulo,
            dataInicio: r.dataInicio,
            duracaoMin: r.duracaoMin,
            localTexto: r.localTexto,
            instrumentos: json<string[]>(r.instrumentos || '[]', []),
            status: (r.status || 'confirmado') as StatusPresenca,
            meuStatus: (r.status || 'confirmado') as StatusPresenca
          });
        }
      }

      return linhas.map(n => ({
        id: n.id,
        tipo: n.tipo as Aviso['tipo'],
        contatoId: n.contatoId,
        anuncioId: n.refAnuncioId,
        ensaioId: n.ensaioId ?? null,
        ensaio: n.ensaioId ? (ensaioMapa.get(n.ensaioId) ?? null) : null,
        vaga: n.vagaId ? { id: n.vagaId, instrumento: n.vagaInstrumento!, nivel: n.vagaNivel as NivelVaga, aberta: Boolean(n.vagaAberta) } : null,
        regiao: n.vagaId ? (REGIOES.find(r => r === n.regiao) ?? null) : null,
        de: perfilDe({ id: n.deId, nome: n.deNome, instrumentos: n.deInstrumentos, temFoto: n.deTemFoto, fotoAtualizadaEm: n.deFotoVersao }),
        resumo: n.resumo,
        titulo: n.titulo || '',
        lido: Boolean(n.lido),
        em: n.em
      }));
    },

    async contagens(ctx: ContextoSessao): Promise<Contagens> {
      const eu = ctx.usuario.id;
      const [[av], [msgs], ensPend] = await Promise.all([
        db.orm.select({ n: sql<number>`COUNT(*)` }).from(avisos)
          .where(and(eq(avisos.usuarioId, eu), eq(avisos.lido, 0), ne(avisos.tipo, 'mensagem'))),
        db.orm.select({ n: sql<number>`COUNT(*)` })
          .from(mensagens)
          .innerJoin(contatos, eq(contatos.id, mensagens.contatoId))
          .innerJoin(anuncios, eq(anuncios.id, contatos.anuncioId))
          .where(and(
            or(eq(contatos.interessadoId, eu), eq(anuncios.autorId, eu)),
            ne(mensagens.autorId, eu),
            sql`${mensagens.id} > CASE WHEN ${anuncios.autorId} = ${eu} THEN ${contatos.lidoAutorMsgId} ELSE ${contatos.lidoInteressadoMsgId} END`
          )),
        ensaiosPendentes(eu)
      ]);
      return { naoLidos: Number(av.n), conversasNaoLidas: Number(msgs.n), ensaiosPendentes: ensPend };
    },

    async marcarLidos(ctx: ContextoSessao, { contatoId, avisoId, anuncioId }: { contatoId?: unknown; avisoId?: unknown; anuncioId?: unknown } = {}) {
      if (contatoId != null) await marcarConversaLida(ctx, contatoId);
      else if (avisoId != null) await db.orm.update(avisos).set({ lido: 1 }).where(and(eq(avisos.usuarioId, ctx.usuario.id), eq(avisos.id, validarId(avisoId))));
      else if (anuncioId != null) await db.orm.update(avisos).set({ lido: 1 }).where(and(eq(avisos.usuarioId, ctx.usuario.id), eq(avisos.anuncioId, validarId(anuncioId))));
      else await db.orm.update(avisos).set({ lido: 1 }).where(and(eq(avisos.usuarioId, ctx.usuario.id), ne(avisos.tipo, 'mensagem')));
    },

    async bloquear(ctx: ContextoSessao, alvoId: unknown) {
      const id = validarId(alvoId, 'Conta');
      exigir(id !== ctx.usuario.id, 'Você não pode bloquear a própria conta.');
      if (!await usuario(id)) throw naoEncontrado('Conta não encontrada.');
      await db.orm.insert(bloqueios)
        .values({ bloqueadorId: ctx.usuario.id, bloqueadoId: id, criadoEm: agora() })
        .onConflictDoNothing();
    },

    async desbloquear(ctx: ContextoSessao, alvoId: unknown) {
      await db.orm.delete(bloqueios).where(
        and(eq(bloqueios.bloqueadorId, ctx.usuario.id), eq(bloqueios.bloqueadoId, validarId(alvoId, 'Conta')))
      );
    },

    bloqueados: (ctx: ContextoSessao): Promise<Bloqueado[]> =>
      db.orm.select({ id: usuarios.id, nome: usuarios.nome })
        .from(bloqueios)
        .innerJoin(usuarios, eq(usuarios.id, bloqueios.bloqueadoId))
        .where(eq(bloqueios.bloqueadorId, ctx.usuario.id))
        .orderBy(asc(usuarios.nome))
  };
}

export type ServicoContatos = ReturnType<typeof criarContatos>;
