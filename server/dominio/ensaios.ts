// Domínio de Ensaios & Tryouts: agendamento avulso ou toda semana (série), presença de integrantes/candidatos,
// anotações (pauta + pós-ensaio, com as pendências do último Ensaio) e a rotina de hora em hora, que estende as séries
// e manda o lembrete da véspera.
import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lte, max, ne, or, sql } from 'drizzle-orm';
import {
  anuncios,
  avisos,
  bandaMusicas,
  contatos,
  ensaioNotas,
  ensaioParticipantes,
  ensaioSeries,
  ensaios,
  ensaioSugestoesHorario,
  escolaSalas,
  escolas,
  usuarios
} from '../db/schema.js';
import type { z } from 'zod';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { Emissao, ServicoAvisos } from './avisos.js';
import type { Integrantes, LinhaBanda, ServicoBanda } from './banda.js';
import { LIMPAR_COMPARECIMENTO, type ServicoEscola } from './escola.js';
import { exigir, naoEncontrado, proibido, validar, validarId } from '../erros.js';
import { agruparPor, json } from './comum.js';
import { montarMusicaNaPauta } from './repertorio.js';
import { inicioDaJanelaDeResposta } from '../../shared/tempo.js';
import {
  cancelarEnsaioSchema,
  criarEnsaioSchema,
  editarEnsaioSchema,
  notaEnsaioSchema,
  presencaEnsaioSchema,
  trazerPendenciaSchema
} from '../../shared/schemas.js';
import type { Ensaio, EnsaioNota, EnsaioParticipante, MomentoNota, PendenciasDaPauta, StatusPresenca, StatusReservaSala, SugestaoHorarioReserva } from '../../shared/tipos.js';

const DIA_MS = 86_400_000;
/** O lembrete vale para Ensaios que começam nas próximas 24 horas. */
export const JANELA_DO_LEMBRETE_MS = DIA_MS;
/** Ensaios por transação na rotina. */
const LOTE_DE_LEMBRETES = 20;
/** A rotina não começa lote novo depois disso; a função da Vercel tem 15 s (`vercel.json`). */
const TEMPO_DA_ROTINA_MS = 8_000;
/** Tempo das séries na rotina, antes dos lembretes. */
const TEMPO_DAS_SERIES_MS = 3_000;

const SEMANA_MS = 7 * DIA_MS;
/** Um Ensaio que se repete tem sempre as ocorrências das próximas 8 semanas. */
const SEMANAS_A_FRENTE = 8;

type Serie = typeof ensaioSeries.$inferSelect;
type LinhaEnsaio = typeof ensaios.$inferSelect;

/**
 * Data da ocorrência `ordem` (0 = a primeira) de uma série. Brasília não tem horário de verão desde 2019 e o piloto é
 * só lá (ADR 0003, ADR 0005): somar 7 dias em milissegundos mantém o mesmo dia da semana e a mesma hora de relógio.
 */
const dataDaOcorrencia = (serie: Serie, ordem: number) => serie.inicio + ordem * SEMANA_MS;

const intervalo = (de: number, n: number) => Array.from({ length: n }, (_, i) => de + i);

const fimDe = (e: { dataInicio: number; duracaoMin: number }) => e.dataInicio + e.duracaoMin * 60_000;

/** O próximo Ensaio da Banda (o primeiro que ainda não terminou) e o último que já terminou. */
function proximoEUltimo<T extends { dataInicio: number; duracaoMin: number }>(daBanda: T[], t: number) {
  let proximo: T | null = null;
  let ultimo: T | null = null;
  for (const e of daBanda) {
    if (fimDe(e) <= t) {
      if (!ultimo || e.dataInicio > ultimo.dataInicio) ultimo = e;
    } else if (!proximo || e.dataInicio < proximo.dataInicio) {
      proximo = e;
    }
  }
  return { proximo, ultimo };
}

type NotaDaPauta = { id: number; momento: string; concluido: number; trazidaDe: number | null };

/** Pendências: itens da Pauta do último Ensaio não concluídos e ainda não trazidos para o próximo. */
function pendentes<T extends NotaDaPauta>(notasDoUltimo: T[], notasDoProximo: NotaDaPauta[]): T[] {
  const trazidas = new Set(notasDoProximo.map(n => n.trazidaDe));
  return notasDoUltimo.filter(n => n.momento === 'pauta' && !n.concluido && !trazidas.has(n.id));
}

/** Uma linha de Presença por Integrante; quem marcou já vai, como num Ensaio avulso. */
function linhasDePresenca(ensaioId: number, membros: Integrantes, criadorId: number, t: number): (typeof ensaioParticipantes.$inferInsert)[] {
  return [...membros.entries()].map(([uid, insts]) => ({
    ensaioId,
    usuarioId: uid,
    contatoId: null,
    tipo: 'integrante',
    instrumentos: JSON.stringify(insts),
    status: uid === criadorId ? 'confirmado' : 'pendente',
    respondidoEm: uid === criadorId ? t : null
  }));
}

export function criarEnsaios({
  db,
  agora,
  banda: servicoBanda,
  avisos: servicoAvisos,
  escola: servicoEscola,
  tempoDasSeriesMs = TEMPO_DAS_SERIES_MS
}: {
  db: Banco;
  agora: () => number;
  banda: ServicoBanda;
  avisos: ServicoAvisos;
  escola?: ServicoEscola;
  /** Tempo das séries em cada chamada da rotina (os testes usam 0: uma série por chamada). */
  tempoDasSeriesMs?: number;
}) {
  function exigirDataValida(dataInicio: number) {
    const t = agora();
    exigir(dataInicio >= t - DIA_MS && dataInicio <= t + 730 * DIA_MS, 'Escolha uma data entre ontem e daqui a dois anos.');
  }

  async function carregarEnsaio(id: unknown) {
    const eid = validarId(id, 'Ensaio');
    const [e] = await db.orm.select().from(ensaios).where(and(eq(ensaios.id, eid), isNull(ensaios.canceladoEm))).limit(1);
    if (!e) throw naoEncontrado('Ensaio não encontrado.');
    return e;
  }

  /** A série que continua (ativa) da ocorrência; "Este e os próximos" só vale para ela. */
  async function exigirSerieAtiva(e: LinhaEnsaio): Promise<Serie> {
    const [serie] = e.serieId
      ? await db.orm.select().from(ensaioSeries).where(and(eq(ensaioSeries.id, e.serieId), eq(ensaioSeries.ativa, 1))).limit(1)
      : [];
    exigir(serie && e.serieOrdem !== null, 'Este ensaio não se repete toda semana: a mudança vale só para ele.');
    exigir(e.dataInicio > agora(), 'Este ensaio já começou: escolha "Só este".');
    return serie;
  }

  /**
   * Cria as ocorrências `ordens` da série, na transação em curso, cada uma com as linhas de Presença dos Integrantes.
   * A ocorrência que já existe fica como está (índice único por série e semana): chamar de novo não duplica.
   */
  async function gerarOcorrencias(serie: Serie, ordens: number[], membros: Integrantes, t: number) {
    if (!ordens.length) return [];
    const criadas = await db.orm.insert(ensaios).values(ordens.map(ordem => ({
      anuncioId: serie.anuncioId,
      criadorId: serie.criadorId,
      titulo: serie.titulo,
      dataInicio: dataDaOcorrencia(serie, ordem),
      duracaoMin: serie.duracaoMin,
      localTexto: serie.localTexto,
      observacoes: serie.observacoes,
      serieId: serie.id,
      serieOrdem: ordem,
      criadoEm: t
    }))).onConflictDoNothing().returning({ id: ensaios.id, ordem: ensaios.serieOrdem });
    const linhas = criadas.flatMap(c => linhasDePresenca(c.id, membros, serie.criadorId, t));
    if (linhas.length) await db.orm.insert(ensaioParticipantes).values(linhas);
    return criadas.map(c => ({ id: c.id, ordem: c.ordem! })).sort((a, b) => a.ordem - b.ordem);
  }

  /**
   * Editar "Este e os próximos": a série fecha a partir desta ocorrência e abre uma nova com os valores novos, com as
   * ocorrências das próximas 8 semanas. As ocorrências substituídas saem (as Presenças delas se perdem; a tela avisa) e
   * a Pauta de cada uma passa para a ocorrência nova da mesma posição. A semana já tirada com "Só este" (um feriado)
   * continua fora na série nova. As anteriores não mudam.
   */
  async function refazerSerie(e: LinhaEnsaio, d: z.infer<typeof editarEnsaioSchema>): Promise<{ id: number }> {
    const serie = await exigirSerieAtiva(e);
    const banda = await servicoBanda.carregar(e.anuncioId);
    const membros = (await servicoBanda.integrantes([banda])).get(banda.id)!;
    const t = agora();
    return db.transacao(async tx => {
      await tx.update(ensaioSeries).set({ ativa: 0 }).where(eq(ensaioSeries.id, serie.id));
      const tiradas = await tx.select({ ordem: ensaios.serieOrdem }).from(ensaios)
        .where(and(eq(ensaios.serieId, serie.id), gte(ensaios.serieOrdem, e.serieOrdem!), isNotNull(ensaios.canceladoEm), gt(ensaios.dataInicio, t)));
      const substituidas = await tx.update(ensaios).set({ canceladoEm: t })
        .where(and(eq(ensaios.serieId, serie.id), gte(ensaios.serieOrdem, e.serieOrdem!), isNull(ensaios.canceladoEm), gt(ensaios.dataInicio, t)))
        .returning({ id: ensaios.id, ordem: ensaios.serieOrdem });
      const [nova] = await tx.insert(ensaioSeries).values({
        anuncioId: serie.anuncioId,
        // Quem marcou continua sendo quem marcou a série (ADR 0002: cancela junto com o Líder).
        criadorId: serie.criadorId,
        titulo: d.titulo ?? e.titulo,
        inicio: d.dataInicio ?? e.dataInicio,
        duracaoMin: d.duracaoMin ?? e.duracaoMin,
        localTexto: d.localTexto ?? e.localTexto,
        observacoes: d.observacoes ?? e.observacoes,
        ativa: 1,
        criadoEm: t
      }).returning();
      const criadas = await gerarOcorrencias(nova, intervalo(0, SEMANAS_A_FRENTE), membros, t);
      const novaNaPosicao = new Map(criadas.map(c => [c.ordem, c.id]));
      for (const velha of substituidas) {
        const destino = novaNaPosicao.get(velha.ordem! - e.serieOrdem!);
        if (destino) await tx.update(ensaioNotas).set({ ensaioId: destino }).where(eq(ensaioNotas.ensaioId, velha.id));
      }
      // A ocorrência nasce cancelada na mesma posição: o índice único por série e semana impede a rotina de recriá-la.
      const foraDaNova = tiradas.map(x => novaNaPosicao.get(x.ordem! - e.serieOrdem!)).filter((id): id is number => id !== undefined);
      if (foraDaNova.length) await tx.update(ensaios).set({ canceladoEm: t }).where(inArray(ensaios.id, foraDaNova));
      return { id: criadas[0].id };
    });
  }

  /**
   * Cancelar "Este e os próximos": cancela esta ocorrência e as seguintes e desativa a série, com um Aviso só para
   * quem foi chamado e para os Integrantes de agora (quem entrou depois de a série ser marcada não tem a Presença).
   */
  async function cancelarSerie(ctx: ContextoSessao, e: LinhaEnsaio, banda: LinhaBanda) {
    const serie = await exigirSerieAtiva(e);
    const membros = (await servicoBanda.integrantes([banda])).get(banda.id)!;
    const t = agora();
    await db.transacao(async tx => {
      await tx.update(ensaioSeries).set({ ativa: 0 }).where(eq(ensaioSeries.id, serie.id));
      const canceladas = await tx.update(ensaios).set({ canceladoEm: t })
        .where(and(eq(ensaios.serieId, serie.id), gte(ensaios.serieOrdem, e.serieOrdem!), isNull(ensaios.canceladoEm), gt(ensaios.dataInicio, t)))
        .returning({ id: ensaios.id });
      const chamados = await tx.selectDistinct({ usuarioId: ensaioParticipantes.usuarioId }).from(ensaioParticipantes)
        .where(and(inArray(ensaioParticipantes.ensaioId, canceladas.map(c => c.id)), ne(ensaioParticipantes.usuarioId, ctx.usuario.id)));
      const avisados = new Set([...chamados.map(p => p.usuarioId), ...membros.keys()]);
      avisados.delete(ctx.usuario.id);
      await servicoAvisos.emitir([...avisados].map(uid => ({
        evento: 'serie-cancelada' as const, para: uid, de: ctx.usuario.id, anuncioId: banda.id, ensaioId: e.id
      })));
    });
  }

  /**
   * Um lote de lembretes, na transação em curso. Marcar e avisar vão juntos: o UPDATE só pega Ensaio ainda sem
   * lembrete, então duas chamadas seguidas (ou ao mesmo tempo) não mandam o mesmo lembrete duas vezes.
   */
  async function lembrarLote(): Promise<{ ensaios: number; lembretes: number }> {
    const t = agora();
    const daJanela = db.orm.select({ id: ensaios.id }).from(ensaios)
      .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
      .where(and(
        isNull(ensaios.lembreteEnviadoEm),
        isNull(ensaios.canceladoEm),
        isNull(anuncios.removidoEm),
        gt(ensaios.dataInicio, t),
        lte(ensaios.dataInicio, t + JANELA_DO_LEMBRETE_MS)
      ))
      .orderBy(asc(ensaios.dataInicio), asc(ensaios.id))
      .limit(LOTE_DE_LEMBRETES);
    const marcados = await db.orm.update(ensaios)
      .set({ lembreteEnviadoEm: t })
      .where(and(inArray(ensaios.id, daJanela), isNull(ensaios.lembreteEnviadoEm)))
      .returning({ id: ensaios.id, anuncioId: ensaios.anuncioId, criadorId: ensaios.criadorId });
    if (!marcados.length) return { ensaios: 0, lembretes: 0 };

    const ids = marcados.map(m => m.id);
    const [bandas, parts] = await Promise.all([
      db.orm.select({ id: anuncios.id, autorId: anuncios.autorId }).from(anuncios)
        .where(inArray(anuncios.id, [...new Set(marcados.map(m => m.anuncioId))])),
      db.orm.select({
        ensaioId: ensaioParticipantes.ensaioId,
        usuarioId: ensaioParticipantes.usuarioId,
        contatoId: ensaioParticipantes.contatoId,
        tipo: ensaioParticipantes.tipo,
        status: ensaioParticipantes.status
      }).from(ensaioParticipantes).where(inArray(ensaioParticipantes.ensaioId, ids))
    ]);
    const membrosPor = await servicoBanda.integrantes(bandas);
    const partPor = agruparPor(parts, 'ensaioId');

    // Chamados: os Integrantes de agora e os Candidatos chamados para o tryout, menos quem respondeu Não vou.
    // Quem entrou na Banda depois do Ensaio marcado ganha a linha de Presença pendente, para responder pelo lembrete.
    const novasLinhas: (typeof ensaioParticipantes.$inferInsert)[] = [];
    const emissoes: Emissao[] = [];
    for (const e of marcados) {
      const membros = membrosPor.get(e.anuncioId) || new Map<number, string[]>();
      const linhas = partPor.get(e.id) || [];
      const linhaDe = new Map(linhas.map(p => [p.usuarioId, p]));
      const chamados = new Set([...membros.keys(), ...linhas.filter(p => p.tipo === 'candidato').map(p => p.usuarioId)]);
      for (const uid of chamados) {
        const linha = linhaDe.get(uid);
        if (linha?.status === 'recusado') continue;
        if (!linha) {
          novasLinhas.push({
            ensaioId: e.id, usuarioId: uid, contatoId: null, tipo: 'integrante',
            instrumentos: JSON.stringify(membros.get(uid) || []), status: 'pendente', respondidoEm: null
          });
        }
        emissoes.push({ evento: 'lembrete', para: uid, de: e.criadorId, anuncioId: e.anuncioId, ensaioId: e.id, contatoId: linha?.contatoId ?? null });
      }
    }
    if (novasLinhas.length) await db.orm.insert(ensaioParticipantes).values(novasLinhas).onConflictDoNothing();
    await servicoAvisos.emitir(emissoes);
    return { ensaios: marcados.length, lembretes: emissoes.length };
  }

  return {
    async listar(ctx: ContextoSessao): Promise<Ensaio[]> {
      const eu = ctx.usuario.id;
      // Fora das bandas de que é integrante, a pessoa só vê ensaios para os quais foi chamada como candidata.
      const minhasPart = await db.orm.select({ ensaioId: ensaioParticipantes.ensaioId })
        .from(ensaioParticipantes)
        .where(and(eq(ensaioParticipantes.usuarioId, eu), eq(ensaioParticipantes.tipo, 'candidato')));

      const minhas = (await servicoBanda.minhasBandas(eu)).filter(m => !m.banda.removidoEm);
      const bandaIds = minhas.map(m => m.banda.id);
      const papelPor = new Map(minhas.map(m => [m.banda.id, m.papel]));
      const partIds = [...new Set(minhasPart.map(p => p.ensaioId))];
      if (!bandaIds.length && !partIds.length) return [];

      const conds = [];
      if (partIds.length) conds.push(inArray(ensaios.id, partIds));
      if (bandaIds.length) conds.push(inArray(ensaios.anuncioId, bandaIds));

      const linhas = await db.orm.select({
        ensaio: ensaios,
        bandaTitulo: anuncios.titulo,
        bandaAutorId: anuncios.autorId,
        serieAtiva: ensaioSeries.ativa
      })
        .from(ensaios)
        .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
        .leftJoin(ensaioSeries, eq(ensaioSeries.id, ensaios.serieId))
        .where(and(isNull(ensaios.canceladoEm), isNull(anuncios.removidoEm), or(...conds)))
        .orderBy(asc(ensaios.dataInicio), asc(ensaios.id));

      if (!linhas.length) return [];
      const ids = linhas.map(l => l.ensaio.id);
      const bandasDaLista = [...new Map(linhas.map(l => [l.ensaio.anuncioId, { id: l.ensaio.anuncioId, autorId: l.bandaAutorId }])).values()];
      const membrosPor = await servicoBanda.integrantes(bandasDaLista);
      const todosMembros = [...new Set([...membrosPor.values()].flatMap(m => [...m.keys()]))];

      const [todosPart, todasNotas, pessoas, todasSugestoes, salasEnvolvidas] = await Promise.all([
        db.orm.select({
          ensaioId: ensaioParticipantes.ensaioId,
          usuarioId: ensaioParticipantes.usuarioId,
          contatoId: ensaioParticipantes.contatoId,
          tipo: ensaioParticipantes.tipo,
          instrumentos: ensaioParticipantes.instrumentos,
          status: ensaioParticipantes.status,
          respondidoEm: ensaioParticipantes.respondidoEm,
          nome: usuarios.nome,
          temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
          fotoVersao: usuarios.fotoAtualizadaEm
        })
          .from(ensaioParticipantes)
          .innerJoin(usuarios, eq(usuarios.id, ensaioParticipantes.usuarioId))
          .where(inArray(ensaioParticipantes.ensaioId, ids))
          .orderBy(asc(ensaioParticipantes.tipo), asc(usuarios.nome)),
        db.orm.select({
          id: ensaioNotas.id,
          ensaioId: ensaioNotas.ensaioId,
          autorId: ensaioNotas.autorId,
          autorNome: usuarios.nome,
          momento: ensaioNotas.momento,
          texto: ensaioNotas.texto,
          concluido: ensaioNotas.concluido,
          trazidaDe: ensaioNotas.trazidaDe,
          musicaId: ensaioNotas.musicaId,
          musicaTitulo: bandaMusicas.titulo,
          musicaArtista: bandaMusicas.artista,
          musicaTom: bandaMusicas.tom,
          musicaStatus: bandaMusicas.status,
          musicaLinks: bandaMusicas.links,
          criadoEm: ensaioNotas.criadoEm
        })
          .from(ensaioNotas)
          .innerJoin(usuarios, eq(usuarios.id, ensaioNotas.autorId))
          .leftJoin(bandaMusicas, eq(bandaMusicas.id, ensaioNotas.musicaId))
          .where(inArray(ensaioNotas.ensaioId, ids))
          .orderBy(asc(ensaioNotas.id)),
        db.orm.select({
          id: usuarios.id,
          nome: usuarios.nome,
          temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
          fotoVersao: usuarios.fotoAtualizadaEm
        }).from(usuarios).where(inArray(usuarios.id, todosMembros)),
        db.orm.select({
          id: ensaioSugestoesHorario.id,
          ensaioId: ensaioSugestoesHorario.ensaioId,
          salaId: ensaioSugestoesHorario.salaId,
          salaNome: escolaSalas.nome,
          dataInicio: ensaioSugestoesHorario.dataInicio,
          duracaoMin: ensaioSugestoesHorario.duracaoMin,
          aceitaEm: ensaioSugestoesHorario.aceitaEm
        })
          .from(ensaioSugestoesHorario)
          .innerJoin(escolaSalas, eq(escolaSalas.id, ensaioSugestoesHorario.salaId))
          .where(inArray(ensaioSugestoesHorario.ensaioId, ids))
          .orderBy(asc(ensaioSugestoesHorario.dataInicio)),
        (() => {
          const salaIds = [...new Set(linhas.map(l => l.ensaio.salaId).filter((x): x is number => x !== null))];
          return salaIds.length
            ? db.orm.select({ id: escolaSalas.id, nome: escolaSalas.nome, escolaNome: escolas.nome })
              .from(escolaSalas)
              .innerJoin(escolas, eq(escolas.id, escolaSalas.escolaId))
              .where(inArray(escolaSalas.id, salaIds))
            : Promise.resolve([]);
        })()
      ]);

      const partPor = agruparPor(todosPart, 'ensaioId');
      const notasPor = agruparPor(todasNotas, 'ensaioId');
      const sugPor = agruparPor(todasSugestoes, 'ensaioId');
      const salaPor = new Map(salasEnvolvidas.map(s => [s.id, s]));
      const pessoaPor = new Map(pessoas.map(p => [p.id, p]));
      const t = agora();
      const desde = inicioDaJanelaDeResposta(t);
      const paraNota = (n: (typeof todasNotas)[number]): EnsaioNota => ({
        id: n.id,
        autorId: n.autorId,
        autorNome: n.autorNome,
        momento: n.momento as MomentoNota,
        texto: n.texto,
        concluido: Boolean(n.concluido),
        musica: montarMusicaNaPauta(n),
        criadoEm: n.criadoEm
      });

      // Pendências na Pauta: o próximo Ensaio de cada Banda de que a pessoa é Integrante mostra o que ficou do último.
      const pendenciasPor = new Map<number, PendenciasDaPauta>();
      for (const [bandaId, daBanda] of agruparPor(linhas.map(l => l.ensaio), 'anuncioId')) {
        if (!servicoBanda.pode(papelPor.get(bandaId) ?? null, 'ensaiar', { usuarioId: eu })) continue;
        const { proximo, ultimo } = proximoEUltimo(daBanda, t);
        if (!proximo || !ultimo) continue;
        const itens = pendentes(notasPor.get(ultimo.id) || [], notasPor.get(proximo.id) || []);
        if (itens.length) {
          pendenciasPor.set(proximo.id, { ensaio: { id: ultimo.id, titulo: ultimo.titulo, dataInicio: ultimo.dataInicio }, itens: itens.map(paraNota) });
        }
      }

      return linhas.map(({ ensaio: e, bandaTitulo, serieAtiva }) => {
        const membros = membrosPor.get(e.anuncioId) || new Map();
        // Quem saiu da banda some da lista; candidatos ficam.
        const ps = (partPor.get(e.id) || [])
          .filter(p => p.tipo === 'candidato' || membros.has(p.usuarioId))
          .map<EnsaioParticipante>(p => ({
            usuarioId: p.usuarioId,
            nome: p.nome,
            temFoto: Boolean(p.temFoto),
            fotoVersao: p.fotoVersao || 0,
            contatoId: p.contatoId,
            tipo: p.tipo as 'integrante' | 'candidato',
            instrumentos: json<string[]>(p.instrumentos, []),
            status: p.status as StatusPresenca,
            respondidoEm: p.respondidoEm
          }));
        // Quem entrou na banda depois do ensaio marcado entra como pendente enquanto ainda dá para responder.
        if (e.dataInicio > desde) {
          for (const [uid, insts] of membros) {
            if (ps.some(p => p.usuarioId === uid)) continue;
            const pessoa = pessoaPor.get(uid);
            if (!pessoa) continue;
            ps.push({
              usuarioId: uid,
              nome: pessoa.nome,
              temFoto: Boolean(pessoa.temFoto),
              fotoVersao: pessoa.fotoVersao || 0,
              contatoId: null,
              tipo: 'integrante',
              instrumentos: insts,
              status: 'pendente',
              respondidoEm: null
            });
          }
        }
        const euPart = ps.find(p => p.usuarioId === eu);
        const papel = papelPor.get(e.anuncioId) ?? null;
        const podeGerir = servicoBanda.pode(papel, 'ensaiar', { usuarioId: eu });
        const ns = (notasPor.get(e.id) || [])
          .filter(n => podeGerir || n.momento === 'pauta')
          .map(paraNota);

        return {
          id: e.id,
          banda: { id: e.anuncioId, titulo: bandaTitulo },
          criadorId: e.criadorId,
          titulo: e.titulo,
          dataInicio: e.dataInicio,
          duracaoMin: e.duracaoMin,
          localTexto: e.localTexto,
          observacoes: e.observacoes,
          criadoEm: e.criadoEm,
          meuTipo: euPart?.tipo ?? (podeGerir ? 'integrante' : 'candidato'),
          meuStatus: euPart?.status ?? 'confirmado',
          podeGerir,
          podeCancelar: servicoBanda.pode(papel, 'cancelar-ensaio', { usuarioId: eu, criadorId: e.criadorId }),
          repete: serieAtiva === 1,
          serieId: serieAtiva === 1 ? e.serieId : null,
          salaId: e.salaId ?? null,
          salaNome: e.salaId ? (salaPor.get(e.salaId)?.nome ?? null) : null,
          escolaNome: e.salaId ? (salaPor.get(e.salaId)?.escolaNome ?? null) : null,
          reservaStatus: (e.reservaStatus as StatusReservaSala | null) ?? null,
          reservaJustificativa: e.reservaJustificativa ?? null,
          sugestoesHorario: (sugPor.get(e.id) || []).map<SugestaoHorarioReserva>(s => ({
            id: s.id,
            salaId: s.salaId,
            salaNome: s.salaNome,
            dataInicio: s.dataInicio,
            duracaoMin: s.duracaoMin,
            aceitaEm: s.aceitaEm ?? null
          })),
          participantes: ps,
          notas: ns,
          pendencias: pendenciasPor.get(e.id) ?? null
        };
      });
    },

    async criar(ctx: ContextoSessao, entrada: unknown) {
      const d = validar(criarEnsaioSchema, entrada);
      exigirDataValida(d.dataInicio);
      const { banda } = await servicoBanda.exigir(ctx, d.anuncioId, 'ensaiar');
      const membros = (await servicoBanda.integrantes([banda])).get(banda.id)!;
      const t = agora();

      // Validar candidatos aprovados se enviados
      const candidatosValidos: { usuarioId: number; contatoId: number; instrumentos: string[] }[] = [];
      if (d.candidatos.length) {
        const contatoIds = [...new Set(d.candidatos.map(c => c.contatoId))];
        const linhasContatos = await db.orm.select().from(contatos).where(
          and(eq(contatos.anuncioId, banda.id), inArray(contatos.id, contatoIds))
        );
        const porId = new Map(linhasContatos.map(c => [c.id, c]));
        for (const cand of d.candidatos) {
          const c = porId.get(cand.contatoId);
          exigir(Boolean(c), 'Candidato não encontrado nesta banda.');
          exigir(c!.decisao === 'aprovado', 'Só é possível convidar candidatos aprovados para um tryout.');
          if (!membros.has(c!.interessadoId)) {
            candidatosValidos.push({ usuarioId: c!.interessadoId, contatoId: c!.id, instrumentos: cand.instrumentos });
          }
        }
      }

      return db.transacao(async tx => {
        if (d.repetir) {
          // Ensaio que se repete: a série guarda a regra e já cria as ocorrências das próximas 8 semanas.
          const [serie] = await tx.insert(ensaioSeries).values({
            anuncioId: banda.id,
            criadorId: ctx.usuario.id,
            titulo: d.titulo,
            inicio: d.dataInicio,
            duracaoMin: d.duracaoMin,
            localTexto: d.localTexto,
            observacoes: d.observacoes,
            ativa: 1,
            criadoEm: t
          }).returning();
          const [primeira] = await gerarOcorrencias(serie, intervalo(0, SEMANAS_A_FRENTE), membros, t);
          if (d.pautaInicial) {
            await tx.insert(ensaioNotas).values({ ensaioId: primeira.id, autorId: ctx.usuario.id, momento: 'pauta', texto: d.pautaInicial, concluido: 0, criadoEm: t });
          }
          // Um Aviso para a série, não um por ocorrência.
          await servicoAvisos.emitir([...membros.keys()].filter(uid => uid !== ctx.usuario.id).map(uid => ({
            evento: 'serie-marcada' as const, para: uid, de: ctx.usuario.id, anuncioId: banda.id, ensaioId: primeira.id
          })));
          return { id: primeira.id };
        }

        let salaInfo: { sala: { id: number; nome: string }; escola: { nome: string }; gestoresIds: number[] } | null = null;
        if (d.salaId) {
          exigir(Boolean(servicoEscola), 'Reserva de sala indisponível.');
          salaInfo = await servicoEscola!.prepararReservaSala(ctx, {
            salaId: d.salaId,
            dataInicio: d.dataInicio,
            duracaoMin: d.duracaoMin
          });
        }

        const [{ id }] = await tx.insert(ensaios).values({
          anuncioId: banda.id,
          criadorId: ctx.usuario.id,
          titulo: d.titulo,
          dataInicio: d.dataInicio,
          duracaoMin: d.duracaoMin,
          localTexto: salaInfo ? `${salaInfo.sala.nome} (${salaInfo.escola.nome})` : d.localTexto,
          observacoes: d.observacoes,
          salaId: salaInfo ? salaInfo.sala.id : null,
          reservaStatus: salaInfo ? 'pendente' : null,
          criadoEm: t
        }).returning({ id: ensaios.id });

        const rowsPart = linhasDePresenca(id, membros, ctx.usuario.id, t);
        for (const cand of candidatosValidos) {
          rowsPart.push({
            ensaioId: id,
            usuarioId: cand.usuarioId,
            contatoId: cand.contatoId,
            tipo: 'candidato',
            instrumentos: JSON.stringify(cand.instrumentos),
            status: 'pendente',
            respondidoEm: null
          });
        }
        if (rowsPart.length) {
          await tx.insert(ensaioParticipantes).values(rowsPart);
        }

        if (d.pautaInicial) {
          await tx.insert(ensaioNotas).values({
            ensaioId: id,
            autorId: ctx.usuario.id,
            momento: 'pauta',
            texto: d.pautaInicial,
            concluido: 0,
            criadoEm: t
          });
        }

        await servicoAvisos.emitir([
          ...rowsPart.filter(p => p.usuarioId !== ctx.usuario.id).map(p => {
            const refs = { para: p.usuarioId, de: ctx.usuario.id, anuncioId: banda.id, ensaioId: id };
            return p.tipo === 'candidato'
              ? { evento: 'tryout' as const, ...refs, contatoId: p.contatoId ?? null, instrumentos: json<string[]>(p.instrumentos || '[]', []) }
              : { evento: 'ensaio-marcado' as const, ...refs };
          }),
          ...(salaInfo
            ? salaInfo.gestoresIds
              .filter(gid => gid !== ctx.usuario.id)
              .map(gid => ({
                evento: 'reserva-solicitada' as const,
                para: gid,
                de: ctx.usuario.id,
                anuncioId: banda.id,
                ensaioId: id,
                salaNome: salaInfo.sala.nome
              }))
            : [])
        ]);

        return { id };
      });
    },

    async editar(ctx: ContextoSessao, id: unknown, entrada: unknown): Promise<{ id: number }> {
      const e = await carregarEnsaio(id);
      await servicoBanda.exigir(ctx, e.anuncioId, 'ensaiar');
      const d = validar(editarEnsaioSchema, entrada);
      if (d.dataInicio !== undefined) exigirDataValida(d.dataInicio);
      if (d.alcance === 'este-e-proximos') {
        exigir(!d.salaId && !e.salaId, 'Reservas em sala da escola valem apenas para ensaios avulsos.');
        return refazerSerie(e, d);
      }
      const novaData = d.dataInicio !== undefined && d.dataInicio !== e.dataInicio;
      const novaDuracao = d.duracaoMin !== undefined && d.duracaoMin !== e.duracaoMin;
      const proxSalaId = d.salaId !== undefined ? d.salaId : e.salaId;
      const mudouSala = proxSalaId !== e.salaId;
      const proxData = d.dataInicio ?? e.dataInicio;
      const proxDur = d.duracaoMin ?? e.duracaoMin;

      await db.transacao(async tx => {
        if (proxSalaId && (mudouSala || novaData || novaDuracao)) {
          exigir(Boolean(servicoEscola), 'Reserva de sala indisponível.');
          const salaInfo = await servicoEscola!.prepararReservaSala(ctx, {
            salaId: proxSalaId,
            dataInicio: proxData,
            duracaoMin: proxDur,
            ignorarEnsaioId: e.id
          });
          await tx.update(ensaios).set({
            titulo: d.titulo ?? e.titulo,
            dataInicio: proxData,
            lembreteEnviadoEm: novaData ? null : e.lembreteEnviadoEm,
            duracaoMin: proxDur,
            localTexto: `${salaInfo.sala.nome} (${salaInfo.escola.nome})`,
            observacoes: d.observacoes ?? e.observacoes,
            salaId: salaInfo.sala.id,
            reservaStatus: 'pendente',
            reservaJustificativa: null,
            reservaDecididaPor: null,
            reservaDecididaEm: null,
            ...LIMPAR_COMPARECIMENTO
          }).where(eq(ensaios.id, e.id));
          await tx.delete(ensaioSugestoesHorario).where(eq(ensaioSugestoesHorario.ensaioId, e.id));
          await servicoAvisos.emitir(
            salaInfo.gestoresIds
              .filter(gid => gid !== ctx.usuario.id)
              .map(gid => ({
                evento: 'reserva-solicitada' as const,
                para: gid,
                de: ctx.usuario.id,
                anuncioId: e.anuncioId,
                ensaioId: e.id,
                salaNome: salaInfo.sala.nome
              }))
          );
          return;
        }

        if (mudouSala && !proxSalaId) {
          await tx.delete(ensaioSugestoesHorario).where(eq(ensaioSugestoesHorario.ensaioId, e.id));
        }

        await tx.update(ensaios).set({
          titulo: d.titulo ?? e.titulo,
          dataInicio: proxData,
          // Data nova, lembrete novo: a rotina volta a avisar na véspera da data nova.
          lembreteEnviadoEm: novaData ? null : e.lembreteEnviadoEm,
          duracaoMin: proxDur,
          localTexto: d.localTexto ?? e.localTexto,
          observacoes: d.observacoes ?? e.observacoes,
          ...(mudouSala && !proxSalaId
            ? {
                salaId: null,
                reservaStatus: null,
                reservaJustificativa: null,
                reservaDecididaPor: null,
                reservaDecididaEm: null,
                ...LIMPAR_COMPARECIMENTO
              }
            : {})
        }).where(eq(ensaios.id, e.id));
      });
      return { id: e.id };
    },

    async cancelar(ctx: ContextoSessao, id: unknown, entrada: unknown = {}) {
      const e = await carregarEnsaio(id);
      const { banda } = await servicoBanda.exigir(ctx, e.anuncioId, 'cancelar-ensaio', { criadorId: e.criadorId });
      const { alcance } = validar(cancelarEnsaioSchema, entrada);
      if (alcance === 'este-e-proximos') return cancelarSerie(ctx, e, banda);
      const parts = await db.orm.select({ usuarioId: ensaioParticipantes.usuarioId, contatoId: ensaioParticipantes.contatoId })
        .from(ensaioParticipantes)
        .where(and(eq(ensaioParticipantes.ensaioId, e.id), ne(ensaioParticipantes.usuarioId, ctx.usuario.id)));

      await db.transacao(async tx => {
        await tx.update(ensaios).set({ canceladoEm: agora() }).where(eq(ensaios.id, e.id));
        await servicoAvisos.emitir(parts.map(p => ({
          evento: 'ensaio-cancelado' as const, para: p.usuarioId, de: ctx.usuario.id, anuncioId: banda.id, ensaioId: e.id, contatoId: p.contatoId
        })));
      });
    },

    /** "Trazer para esta Pauta": copia um item pendente do último Ensaio da Banda para o próximo. Repetir não duplica. */
    async trazerPendencia(ctx: ContextoSessao, id: unknown, entrada: unknown): Promise<{ id: number }> {
      const e = await carregarEnsaio(id);
      await servicoBanda.exigir(ctx, e.anuncioId, 'ensaiar');
      const { notaId } = validar(trazerPendenciaSchema, entrada);
      const daBanda = await db.orm.select({ id: ensaios.id, dataInicio: ensaios.dataInicio, duracaoMin: ensaios.duracaoMin })
        .from(ensaios).where(and(eq(ensaios.anuncioId, e.anuncioId), isNull(ensaios.canceladoEm)));
      const { proximo, ultimo } = proximoEUltimo(daBanda, agora());
      exigir(proximo?.id === e.id && ultimo, 'Só o próximo ensaio da banda recebe as pendências do último.');
      const notas = await db.orm.select().from(ensaioNotas).where(inArray(ensaioNotas.ensaioId, [ultimo.id, e.id]));
      const item = pendentes(notas.filter(n => n.ensaioId === ultimo.id), notas.filter(n => n.ensaioId === e.id)).find(n => n.id === notaId);
      const jaTrazida = notas.find(n => n.ensaioId === e.id && n.trazidaDe === notaId);
      if (jaTrazida) return { id: jaTrazida.id };
      exigir(item, 'Este item não está entre as pendências do último ensaio.');
      const [nova] = await db.orm.insert(ensaioNotas).values({
        ensaioId: e.id,
        autorId: ctx.usuario.id,
        momento: 'pauta',
        texto: item.texto,
        concluido: 0,
        trazidaDe: item.id,
        musicaId: item.musicaId ?? null,
        criadoEm: agora()
      }).onConflictDoNothing().returning({ id: ensaioNotas.id });
      if (nova) return nova;
      // Outra pessoa trouxe o mesmo item ao mesmo tempo.
      const [existente] = await db.orm.select({ id: ensaioNotas.id }).from(ensaioNotas)
        .where(and(eq(ensaioNotas.ensaioId, e.id), eq(ensaioNotas.trazidaDe, item.id))).limit(1);
      return existente;
    },

    async responderPresenca(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const e = await carregarEnsaio(id);
      const { status } = validar(presencaEnsaioSchema, entrada);
      const [part] = await db.orm.select().from(ensaioParticipantes)
        .where(and(eq(ensaioParticipantes.ensaioId, e.id), eq(ensaioParticipantes.usuarioId, ctx.usuario.id)))
        .limit(1);
      const banda = await servicoBanda.carregar(e.anuncioId);
      const membros = (await servicoBanda.integrantes([banda])).get(banda.id)!;
      const souMembro = membros.has(ctx.usuario.id);
      // Candidato responde pela própria linha; integrante só enquanto estiver na banda (inclusive quem entrou depois).
      if (part ? part.tipo !== 'candidato' && !souMembro : !souMembro) throw proibido('Você não faz parte deste ensaio.');

      const t = agora();
      const alvoNotif = e.criadorId !== ctx.usuario.id ? e.criadorId : (banda.autorId !== ctx.usuario.id ? banda.autorId : null);
      const contatoId = part?.contatoId ?? null;

      await db.transacao(async tx => {
        if (part) {
          await tx.update(ensaioParticipantes)
            .set({ status, respondidoEm: t })
            .where(and(eq(ensaioParticipantes.ensaioId, e.id), eq(ensaioParticipantes.usuarioId, ctx.usuario.id)));
        } else {
          await tx.insert(ensaioParticipantes).values({
            ensaioId: e.id,
            usuarioId: ctx.usuario.id,
            contatoId: null,
            tipo: 'integrante',
            instrumentos: JSON.stringify(membros.get(ctx.usuario.id) || []),
            status,
            respondidoEm: t
          });
        }

        // Marca como lido eventual aviso pendente deste ensaio para quem respondeu
        await tx.update(avisos)
          .set({ lido: 1 })
          .where(and(eq(avisos.usuarioId, ctx.usuario.id), eq(avisos.ensaioId, e.id)));

        if (alvoNotif) {
          await servicoAvisos.emitir([{
            evento: 'presenca', para: alvoNotif, de: ctx.usuario.id, anuncioId: banda.id, ensaioId: e.id, contatoId, status
          }]);
        }
      });
    },

    async adicionarNota(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const e = await carregarEnsaio(id);
      await servicoBanda.exigir(ctx, e.anuncioId, 'ensaiar');
      const d = validar(notaEnsaioSchema, entrada);
      let musicaId: number | null = null;
      let texto = d.texto;

      if (d.musicaId) {
        const [m] = await db.orm.select({ id: bandaMusicas.id, titulo: bandaMusicas.titulo, artista: bandaMusicas.artista })
          .from(bandaMusicas)
          .where(and(eq(bandaMusicas.id, d.musicaId), eq(bandaMusicas.anuncioId, e.anuncioId)))
          .limit(1);
        if (!m) throw naoEncontrado('Música não encontrada no repertório desta banda.');

        const [jaAberta] = await db.orm.select({ id: ensaioNotas.id })
          .from(ensaioNotas)
          .where(and(
            eq(ensaioNotas.ensaioId, e.id),
            eq(ensaioNotas.momento, 'pauta'),
            eq(ensaioNotas.musicaId, m.id),
            eq(ensaioNotas.concluido, 0)
          ))
          .limit(1);
        if (jaAberta) return { id: jaAberta.id, jaExistia: true };

        musicaId = m.id;
        if (!texto) {
          texto = (m.artista ? `${m.titulo} — ${m.artista}` : m.titulo).slice(0, 300);
        }
      }

      const [{ id: notaId }] = await db.orm.insert(ensaioNotas).values({
        ensaioId: e.id,
        autorId: ctx.usuario.id,
        momento: d.momento,
        texto,
        concluido: 0,
        musicaId,
        criadoEm: agora()
      }).returning({ id: ensaioNotas.id });
      return { id: notaId };
    },

    async alterarNota(ctx: ContextoSessao, id: unknown, notaId: unknown, concluido: unknown) {
      const e = await carregarEnsaio(id);
      await servicoBanda.exigir(ctx, e.anuncioId, 'ensaiar');
      exigir(typeof concluido === 'boolean', 'Indique se o item está concluído.');
      const nid = validarId(notaId, 'Anotação');
      const r = await db.orm.update(ensaioNotas)
        .set({ concluido: concluido ? 1 : 0 })
        .where(and(eq(ensaioNotas.id, nid), eq(ensaioNotas.ensaioId, e.id)))
        .returning({ id: ensaioNotas.id });
      if (!r.length) throw naoEncontrado('Anotação não encontrada.');
    },

    async removerNota(ctx: ContextoSessao, id: unknown, notaId: unknown) {
      const e = await carregarEnsaio(id);
      const { papel } = await servicoBanda.exigir(ctx, e.anuncioId, 'ensaiar');
      const nid = validarId(notaId, 'Anotação');
      const [nota] = await db.orm.select().from(ensaioNotas)
        .where(and(eq(ensaioNotas.id, nid), eq(ensaioNotas.ensaioId, e.id))).limit(1);
      if (!nota) throw naoEncontrado('Anotação não encontrada.');
      if (nota.autorId !== ctx.usuario.id && !servicoBanda.pode(papel, 'remover-anotacao-alheia', { usuarioId: ctx.usuario.id })) {
        throw proibido('Apenas quem escreveu ou o líder da banda pode remover esta anotação.');
      }
      await db.orm.delete(ensaioNotas).where(eq(ensaioNotas.id, nid));
    },

    /**
     * Rotina de hora em hora: toda série ativa de Banda não removida fica com as ocorrências das próximas 8 semanas.
     * Cada série vai na sua transação; a ocorrência que já existe não se repete, então duas chamadas não duplicam.
     * Devolve quantas ocorrências criou.
     */
    async estenderSeries(): Promise<number> {
      const inicio = performance.now();
      const t = agora();
      const ativas = await db.orm.select({ serie: ensaioSeries, autorId: anuncios.autorId, ultimaOrdem: max(ensaios.serieOrdem) })
        .from(ensaioSeries)
        .innerJoin(anuncios, eq(anuncios.id, ensaioSeries.anuncioId))
        .leftJoin(ensaios, eq(ensaios.serieId, ensaioSeries.id))
        .where(and(eq(ensaioSeries.ativa, 1), isNull(anuncios.removidoEm)))
        .groupBy(ensaioSeries.id, anuncios.autorId);
      // A primeira semana que ainda não começou e as 7 seguintes.
      const primeiraDe = (serie: Serie) => Math.max(0, Math.floor((t - serie.inicio) / SEMANA_MS) + 1);
      const ultimaData = (a: (typeof ativas)[number]) => (a.ultimaOrdem === null ? -Infinity : dataDaOcorrencia(a.serie, a.ultimaOrdem));
      // Só as séries que precisam de ocorrência, a mais atrasada (última ocorrência mais cedo) primeiro: se o tempo
      // acabar, a que ficou de fora numa chamada vem antes na seguinte, em vez de começar sempre pela mesma.
      const atrasadas = ativas
        .filter(a => a.ultimaOrdem === null || a.ultimaOrdem < primeiraDe(a.serie) + SEMANAS_A_FRENTE - 1)
        .sort((a, b) => ultimaData(a) - ultimaData(b) || a.serie.id - b.serie.id);
      if (!atrasadas.length) return 0;
      const membrosPor = await servicoBanda.integrantes(atrasadas.map(a => ({ id: a.serie.anuncioId, autorId: a.autorId })));
      let criadas = 0;
      for (const { serie } of atrasadas) {
        const novas = await db.transacao(async tx => {
          // "Este e os próximos" ou o cancelamento podem ter fechado a série depois da leitura acima. A linha travada
          // resolve a corrida: quem fecha a série espera esta transação (e cancela o que ela criou), e esta espera quem
          // já começou a fechar, e então não acha mais a série ativa.
          const [aindaAtiva] = await tx.select({ id: ensaioSeries.id }).from(ensaioSeries)
            .where(and(eq(ensaioSeries.id, serie.id), eq(ensaioSeries.ativa, 1))).for('update');
          if (!aindaAtiva) return [];
          return gerarOcorrencias(serie, intervalo(primeiraDe(serie), SEMANAS_A_FRENTE), membrosPor.get(serie.anuncioId)!, t);
        });
        criadas += novas.length;
        if (performance.now() - inicio > tempoDasSeriesMs) break;
      }
      return criadas;
    },

    /**
     * Rotina de hora em hora: lembrete, como Aviso e push, dos Ensaios que começam nas próximas 24 horas e ainda não
     * tiveram lembrete. Vai em lotes, cada um na sua transação, e para antes do limite de tempo da função da Vercel;
     * o que sobrar sai na próxima chamada.
     */
    async enviarLembretes(): Promise<{ ensaios: number; lembretes: number }> {
      const inicio = performance.now();
      const total = { ensaios: 0, lembretes: 0 };
      for (;;) {
        const lote = await db.transacao(() => lembrarLote());
        total.ensaios += lote.ensaios;
        total.lembretes += lote.lembretes;
        if (lote.ensaios < LOTE_DE_LEMBRETES || performance.now() - inicio > TEMPO_DA_ROTINA_MS) return total;
      }
    },

    // Mesma regra de listar: candidato pela própria linha; integrante só enquanto estiver na banda,
    // contando também ensaios marcados antes de entrar e ainda sem resposta. De um Ensaio que se repete, conta só a
    // próxima ocorrência: a rotina mantém 8 semanas à frente, e o selo não pode ficar em 8 para sempre.
    async pendentesDe(usuarioId: number): Promise<number> {
      const desde = inicioDaJanelaDeResposta(agora());
      const bandaIds = (await servicoBanda.minhasBandas(usuarioId)).filter(m => !m.banda.removidoEm).map(m => m.banda.id);
      const souIntegrante = bandaIds.length ? inArray(ensaios.anuncioId, bandaIds) : sql`false`;
      const linhas = await db.orm.select({ serieId: ensaios.serieId, serieAtiva: ensaioSeries.ativa, status: ensaioParticipantes.status })
        .from(ensaios)
        .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
        .leftJoin(ensaioSeries, eq(ensaioSeries.id, ensaios.serieId))
        .leftJoin(ensaioParticipantes, and(eq(ensaioParticipantes.ensaioId, ensaios.id), eq(ensaioParticipantes.usuarioId, usuarioId)))
        .where(and(
          isNull(ensaios.canceladoEm),
          isNull(anuncios.removidoEm),
          gt(ensaios.dataInicio, desde),
          // Sem linha de Presença, só conta para quem é Integrante agora (entrou depois de o Ensaio ser marcado).
          or(eq(ensaioParticipantes.tipo, 'candidato'), souIntegrante)
        ))
        .orderBy(asc(ensaios.dataInicio), asc(ensaios.id));
      const seriesVistas = new Set<number>();
      let pendentes = 0;
      for (const l of linhas) {
        if (l.serieId !== null && l.serieAtiva === 1) {
          if (seriesVistas.has(l.serieId)) continue;
          seriesVistas.add(l.serieId);
        }
        if (l.status === null || l.status === 'pendente') pendentes++;
      }
      return pendentes;
    },

    async proximoPorContato(contatoId: number, usuarioId: number) {
      const [row] = await db.orm.select({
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
          eq(ensaioParticipantes.contatoId, contatoId),
          isNull(ensaios.canceladoEm),
          gt(ensaios.dataInicio, inicioDaJanelaDeResposta(agora()))
        ))
        .orderBy(asc(ensaios.dataInicio))
        .limit(1);
      if (!row) return null;
      return {
        id: row.id,
        titulo: row.titulo,
        dataInicio: row.dataInicio,
        duracaoMin: row.duracaoMin,
        localTexto: row.localTexto,
        instrumentos: json<string[]>(row.instrumentos, []),
        status: row.status as StatusPresenca,
        meuStatus: row.partUsuarioId === usuarioId ? (row.status as StatusPresenca) : 'confirmado'
      };
    }
  };
}

export type ServicoEnsaios = ReturnType<typeof criarEnsaios>;
