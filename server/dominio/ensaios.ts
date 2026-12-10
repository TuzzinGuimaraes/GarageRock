// Domínio de Ensaios & Tryouts: agendamento pontual, presença de integrantes/candidatos, anotações (pauta + pós-ensaio)
// e o lembrete da véspera, mandado pela rotina de hora em hora.
import { and, asc, eq, gt, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import {
  anuncios,
  avisos,
  contatos,
  ensaioNotas,
  ensaioParticipantes,
  ensaios,
  usuarios
} from '../db/schema.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { Emissao, ServicoAvisos } from './avisos.js';
import type { ServicoBanda } from './banda.js';
import { exigir, naoEncontrado, proibido, validar, validarId } from '../erros.js';
import { inicioDaJanelaDeResposta } from '../../shared/tempo.js';
import { criarEnsaioSchema, editarEnsaioSchema, notaEnsaioSchema, presencaEnsaioSchema } from '../../shared/schemas.js';
import type { Ensaio, EnsaioNota, EnsaioParticipante, MomentoNota, StatusPresenca } from '../../shared/tipos.js';

const json = <T>(s: string, fallback: T): T => {
  try { return JSON.parse(s) as T; } catch { return fallback; }
};

function agruparPor<T, K extends keyof T>(linhas: T[], chave: K): Map<T[K], T[]> {
  const mapa = new Map<T[K], T[]>();
  for (const x of linhas) {
    let lista = mapa.get(x[chave]);
    if (!lista) { lista = []; mapa.set(x[chave], lista); }
    lista.push(x);
  }
  return mapa;
}

const DIA_MS = 86_400_000;
/** O lembrete vale para Ensaios que começam nas próximas 24 horas. */
export const JANELA_DO_LEMBRETE_MS = DIA_MS;
/** Ensaios por transação na rotina. */
const LOTE_DE_LEMBRETES = 20;
/** A rotina não começa lote novo depois disso; a função da Vercel tem 15 s (`vercel.json`). */
const TEMPO_DA_ROTINA_MS = 8_000;

export function criarEnsaios({
  db,
  agora,
  banda: servicoBanda,
  avisos: servicoAvisos
}: {
  db: Banco;
  agora: () => number;
  banda: ServicoBanda;
  avisos: ServicoAvisos;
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
        bandaAutorId: anuncios.autorId
      })
        .from(ensaios)
        .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
        .where(and(isNull(ensaios.canceladoEm), isNull(anuncios.removidoEm), or(...conds)))
        .orderBy(asc(ensaios.dataInicio), asc(ensaios.id));

      if (!linhas.length) return [];
      const ids = linhas.map(l => l.ensaio.id);
      const bandasDaLista = [...new Map(linhas.map(l => [l.ensaio.anuncioId, { id: l.ensaio.anuncioId, autorId: l.bandaAutorId }])).values()];
      const membrosPor = await servicoBanda.integrantes(bandasDaLista);
      const todosMembros = [...new Set([...membrosPor.values()].flatMap(m => [...m.keys()]))];

      const [todosPart, todasNotas, pessoas] = await Promise.all([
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
          criadoEm: ensaioNotas.criadoEm
        })
          .from(ensaioNotas)
          .innerJoin(usuarios, eq(usuarios.id, ensaioNotas.autorId))
          .where(inArray(ensaioNotas.ensaioId, ids))
          .orderBy(asc(ensaioNotas.id)),
        db.orm.select({
          id: usuarios.id,
          nome: usuarios.nome,
          temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
          fotoVersao: usuarios.fotoAtualizadaEm
        }).from(usuarios).where(inArray(usuarios.id, todosMembros))
      ]);

      const partPor = agruparPor(todosPart, 'ensaioId');
      const notasPor = agruparPor(todasNotas, 'ensaioId');
      const pessoaPor = new Map(pessoas.map(p => [p.id, p]));
      const desde = inicioDaJanelaDeResposta(agora());

      return linhas.map(({ ensaio: e, bandaTitulo }) => {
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
          .map<EnsaioNota>(n => ({
            id: n.id,
            autorId: n.autorId,
            autorNome: n.autorNome,
            momento: n.momento as MomentoNota,
            texto: n.texto,
            concluido: Boolean(n.concluido),
            criadoEm: n.criadoEm
          }));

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
          participantes: ps,
          notas: ns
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
        const [{ id }] = await tx.insert(ensaios).values({
          anuncioId: banda.id,
          criadorId: ctx.usuario.id,
          titulo: d.titulo,
          dataInicio: d.dataInicio,
          duracaoMin: d.duracaoMin,
          localTexto: d.localTexto,
          observacoes: d.observacoes,
          criadoEm: t
        }).returning({ id: ensaios.id });

        const rowsPart: (typeof ensaioParticipantes.$inferInsert)[] = [];
        for (const [uid, insts] of membros.entries()) {
          rowsPart.push({
            ensaioId: id,
            usuarioId: uid,
            contatoId: null,
            tipo: 'integrante',
            instrumentos: JSON.stringify(insts),
            status: uid === ctx.usuario.id ? 'confirmado' : 'pendente',
            respondidoEm: uid === ctx.usuario.id ? t : null
          });
        }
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

        await servicoAvisos.emitir(rowsPart.filter(p => p.usuarioId !== ctx.usuario.id).map(p => {
          const refs = { para: p.usuarioId, de: ctx.usuario.id, anuncioId: banda.id, ensaioId: id };
          return p.tipo === 'candidato'
            ? { evento: 'tryout' as const, ...refs, contatoId: p.contatoId ?? null, instrumentos: json<string[]>(p.instrumentos || '[]', []) }
            : { evento: 'ensaio-marcado' as const, ...refs };
        }));

        return { id };
      });
    },

    async editar(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const e = await carregarEnsaio(id);
      await servicoBanda.exigir(ctx, e.anuncioId, 'ensaiar');
      const d = validar(editarEnsaioSchema, entrada);
      if (d.dataInicio !== undefined) exigirDataValida(d.dataInicio);
      const novaData = d.dataInicio !== undefined && d.dataInicio !== e.dataInicio;
      await db.orm.update(ensaios).set({
        titulo: d.titulo ?? e.titulo,
        dataInicio: d.dataInicio ?? e.dataInicio,
        // Data nova, lembrete novo: a rotina volta a avisar na véspera da data nova.
        lembreteEnviadoEm: novaData ? null : e.lembreteEnviadoEm,
        duracaoMin: d.duracaoMin ?? e.duracaoMin,
        localTexto: d.localTexto ?? e.localTexto,
        observacoes: d.observacoes ?? e.observacoes
      }).where(eq(ensaios.id, e.id));
    },

    async cancelar(ctx: ContextoSessao, id: unknown) {
      const e = await carregarEnsaio(id);
      const { banda } = await servicoBanda.exigir(ctx, e.anuncioId, 'cancelar-ensaio', { criadorId: e.criadorId });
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
      const [{ id: notaId }] = await db.orm.insert(ensaioNotas).values({
        ensaioId: e.id,
        autorId: ctx.usuario.id,
        momento: d.momento,
        texto: d.texto,
        concluido: 0,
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
    // contando também ensaios marcados antes de entrar e ainda sem resposta.
    async pendentesDe(usuarioId: number): Promise<number> {
      const desde = inicioDaJanelaDeResposta(agora());
      const bandaIds = (await servicoBanda.minhasBandas(usuarioId)).filter(m => !m.banda.removidoEm).map(m => m.banda.id);
      const souIntegrante = bandaIds.length ? inArray(ensaios.anuncioId, bandaIds) : sql`false`;
      const [[comLinha], [semLinha]] = await Promise.all([
        db.orm.select({ n: sql<number>`COUNT(*)` })
          .from(ensaioParticipantes)
          .innerJoin(ensaios, eq(ensaios.id, ensaioParticipantes.ensaioId))
          .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
          .where(and(
            eq(ensaioParticipantes.usuarioId, usuarioId),
            eq(ensaioParticipantes.status, 'pendente'),
            isNull(ensaios.canceladoEm),
            isNull(anuncios.removidoEm),
            gt(ensaios.dataInicio, desde),
            or(eq(ensaioParticipantes.tipo, 'candidato'), souIntegrante)
          )),
        db.orm.select({ n: sql<number>`COUNT(*)` })
          .from(ensaios)
          .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
          .where(and(
            isNull(ensaios.canceladoEm),
            isNull(anuncios.removidoEm),
            gt(ensaios.dataInicio, desde),
            souIntegrante,
            sql`NOT EXISTS (SELECT 1 FROM ensaio_participantes p WHERE p.ensaio_id = ${ensaios.id} AND p.usuario_id = ${usuarioId})`
          ))
      ]);
      return Number(comLinha?.n || 0) + Number(semLinha?.n || 0);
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
