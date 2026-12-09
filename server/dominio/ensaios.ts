// Domínio de Ensaios & Tryouts: agendamento pontual, presença de integrantes/candidatos e anotações (pauta + pós-ensaio).
import { and, asc, desc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import {
  anuncios,
  avisos,
  contatos,
  ensaioNotas,
  ensaioParticipantes,
  ensaios,
  integrantes,
  usuarios
} from '../db/schema.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { CargaPush } from '../push.js';
import { exigir, naoEncontrado, proibido, recusar, validar, validarId } from '../erros.js';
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

function formatarDataCurta(ms: number): string {
  const d = new Date(ms);
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dia}/${mes} às ${hh}:${mm}`;
}

export function criarEnsaios({
  db,
  agora,
  notificar = async () => {}
}: {
  db: Banco;
  agora: () => number;
  notificar?: (usuarioId: number, carga: CargaPush) => void | Promise<void>;
}) {
  async function carregarBanda(anuncioId: number) {
    const [a] = await db.orm.select().from(anuncios).where(eq(anuncios.id, anuncioId)).limit(1);
    if (!a || a.removidoEm) throw naoEncontrado('Banda não encontrada.');
    return a;
  }

  async function membrosDaBanda(anuncioId: number, autorId: number) {
    const ints = await db.orm.select({
      usuarioId: integrantes.usuarioId,
      instrumento: integrantes.instrumento,
      estado: integrantes.estado
    }).from(integrantes).where(
      and(
        eq(integrantes.anuncioId, anuncioId),
        or(eq(integrantes.estado, 'vinculado'), eq(integrantes.estado, 'aceito'))
      )
    );
    const mapa = new Map<number, string[]>();
    const [autor] = await db.orm.select({ instrumentos: usuarios.instrumentos })
      .from(usuarios).where(eq(usuarios.id, autorId)).limit(1);
    const instAutor = autor ? json<string[]>(autor.instrumentos, []).slice(0, 1) : [];
    mapa.set(autorId, instAutor);
    for (const i of ints) {
      if (!i.usuarioId) continue;
      const atual = mapa.get(i.usuarioId) || [];
      if (!atual.includes(i.instrumento)) atual.push(i.instrumento);
      mapa.set(i.usuarioId, atual);
    }
    return mapa;
  }

  async function exigirMembro(ctx: ContextoSessao, anuncioId: number) {
    const banda = await carregarBanda(anuncioId);
    const membros = await membrosDaBanda(banda.id, banda.autorId);
    if (!membros.has(ctx.usuario.id)) {
      throw proibido('Apenas integrantes vinculados da banda podem gerenciar ensaios.');
    }
    return { banda, membros };
  }

  async function carregarEnsaio(id: unknown) {
    const eid = validarId(id, 'Ensaio');
    const [e] = await db.orm.select().from(ensaios).where(and(eq(ensaios.id, eid), isNull(ensaios.canceladoEm))).limit(1);
    if (!e) throw naoEncontrado('Ensaio não encontrado.');
    return e;
  }

  return {
    async listar(ctx: ContextoSessao): Promise<Ensaio[]> {
      const eu = ctx.usuario.id;
      const minhasPart = await db.orm.select({ ensaioId: ensaioParticipantes.ensaioId })
        .from(ensaioParticipantes)
        .where(eq(ensaioParticipantes.usuarioId, eu));

      const bandasVinculadas = await db.orm.select({ id: anuncios.id })
        .from(anuncios)
        .leftJoin(integrantes, and(
          eq(integrantes.anuncioId, anuncios.id),
          eq(integrantes.usuarioId, eu),
          or(eq(integrantes.estado, 'vinculado'), eq(integrantes.estado, 'aceito'))
        ))
        .where(and(
          isNull(anuncios.removidoEm),
          or(eq(anuncios.autorId, eu), sql`${integrantes.id} IS NOT NULL`)
        ));

      const bandaIds = [...new Set(bandasVinculadas.map(b => b.id))];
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

      const [todosPart, todasNotas] = await Promise.all([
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
          .orderBy(asc(ensaioNotas.id))
      ]);

      const partPor = agruparPor(todosPart, 'ensaioId');
      const notasPor = agruparPor(todasNotas, 'ensaioId');
      const setBandasMembro = new Set(bandaIds);

      return linhas.map(({ ensaio: e, bandaTitulo }) => {
        const ps = (partPor.get(e.id) || []).map<EnsaioParticipante>(p => ({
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
        const euPart = ps.find(p => p.usuarioId === eu);
        const podeGerir = setBandasMembro.has(e.anuncioId);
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
          participantes: ps,
          notas: ns
        };
      });
    },

    async criar(ctx: ContextoSessao, entrada: unknown) {
      const d = validar(criarEnsaioSchema, entrada);
      const { banda, membros } = await exigirMembro(ctx, d.anuncioId);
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

        const quando = formatarDataCurta(d.dataInicio);
        const notifs: { uid: number; titulo: string; corpo: string; resumo: string; contatoId: number | null; url: string }[] = [];

        for (const p of rowsPart) {
          if (p.usuarioId === ctx.usuario.id) continue;
          if (p.tipo === 'candidato') {
            const insts = json<string[]>(p.instrumentos || '[]', []).join(', ');
            notifs.push({
              uid: p.usuarioId,
              titulo: `Convite de tryout · ${banda.titulo}`,
              corpo: `${banda.titulo} convidou você para testar ${insts} em ${quando}.`,
              resumo: `convidou você para um tryout (${insts}) em ${quando}`,
              contatoId: p.contatoId ?? null,
              url: '/avisos'
            });
          } else {
            notifs.push({
              uid: p.usuarioId,
              titulo: `Novo ensaio · ${banda.titulo}`,
              corpo: `${ctx.usuario.nome} marcou "${d.titulo}" em ${quando}.`,
              resumo: `marcou "${d.titulo}" em ${quando}`,
              contatoId: null,
              url: '/ensaios'
            });
          }
        }

        if (notifs.length) {
          await tx.insert(avisos).values(notifs.map(n => ({
            usuarioId: n.uid,
            tipo: 'ensaio',
            contatoId: n.contatoId,
            anuncioId: banda.id,
            ensaioId: id,
            deId: ctx.usuario.id,
            resumo: n.resumo,
            criadoEm: t
          })));
          db.depois(() => {
            for (const n of notifs) {
              notificar(n.uid, { titulo: n.titulo, corpo: n.corpo, url: n.url });
            }
          });
        }

        return { id };
      });
    },

    async editar(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const e = await carregarEnsaio(id);
      await exigirMembro(ctx, e.anuncioId);
      const d = validar(editarEnsaioSchema, entrada);
      await db.orm.update(ensaios).set({
        titulo: d.titulo ?? e.titulo,
        dataInicio: d.dataInicio ?? e.dataInicio,
        duracaoMin: d.duracaoMin ?? e.duracaoMin,
        localTexto: d.localTexto ?? e.localTexto,
        observacoes: d.observacoes ?? e.observacoes
      }).where(eq(ensaios.id, e.id));
    },

    async cancelar(ctx: ContextoSessao, id: unknown) {
      const e = await carregarEnsaio(id);
      const { banda } = await exigirMembro(ctx, e.anuncioId);
      const t = agora();
      const parts = await db.orm.select({ usuarioId: ensaioParticipantes.usuarioId, contatoId: ensaioParticipantes.contatoId })
        .from(ensaioParticipantes)
        .where(and(eq(ensaioParticipantes.ensaioId, e.id), ne(ensaioParticipantes.usuarioId, ctx.usuario.id)));

      await db.transacao(async tx => {
        await tx.update(ensaios).set({ canceladoEm: t }).where(eq(ensaios.id, e.id));
        if (parts.length) {
          const quando = formatarDataCurta(e.dataInicio);
          await tx.insert(avisos).values(parts.map(p => ({
            usuarioId: p.usuarioId,
            tipo: 'ensaio',
            contatoId: p.contatoId,
            anuncioId: banda.id,
            ensaioId: e.id,
            deId: ctx.usuario.id,
            resumo: `cancelou "${e.titulo}" de ${quando}`,
            criadoEm: t
          })));
          db.depois(() => {
            for (const p of parts) {
              notificar(p.usuarioId, {
                titulo: `Ensaio cancelado · ${banda.titulo}`,
                corpo: `${ctx.usuario.nome} cancelou "${e.titulo}" (${quando}).`,
                url: '/ensaios'
              });
            }
          });
        }
      });
    },

    async responderPresenca(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const e = await carregarEnsaio(id);
      const { status } = validar(presencaEnsaioSchema, entrada);
      const [part] = await db.orm.select().from(ensaioParticipantes)
        .where(and(eq(ensaioParticipantes.ensaioId, e.id), eq(ensaioParticipantes.usuarioId, ctx.usuario.id)))
        .limit(1);
      if (!part) throw proibido('Você não faz parte deste ensaio.');

      const t = agora();
      const banda = await carregarBanda(e.anuncioId);
      const alvoNotif = e.criadorId !== ctx.usuario.id ? e.criadorId : (banda.autorId !== ctx.usuario.id ? banda.autorId : null);

      await db.transacao(async tx => {
        await tx.update(ensaioParticipantes)
          .set({ status, respondidoEm: t })
          .where(and(eq(ensaioParticipantes.ensaioId, e.id), eq(ensaioParticipantes.usuarioId, ctx.usuario.id)));

        // Marca como lido eventual aviso pendente deste ensaio para quem respondeu
        await tx.update(avisos)
          .set({ lido: 1 })
          .where(and(eq(avisos.usuarioId, ctx.usuario.id), eq(avisos.ensaioId, e.id)));

        if (alvoNotif) {
          const verbo = status === 'confirmado' ? 'confirmou presença' : 'avisou que não poderá ir';
          const quando = formatarDataCurta(e.dataInicio);
          await tx.insert(avisos).values({
            usuarioId: alvoNotif,
            tipo: 'ensaio',
            contatoId: part.contatoId,
            anuncioId: banda.id,
            ensaioId: e.id,
            deId: ctx.usuario.id,
            resumo: `${verbo} em "${e.titulo}" (${quando})`,
            criadoEm: t
          });
          db.depois(() => notificar(alvoNotif, {
            titulo: `${ctx.usuario.nome} ${verbo}`,
            corpo: `${banda.titulo} · ${e.titulo} (${quando})`,
            url: '/ensaios'
          }));
        }
      });
    },

    async adicionarNota(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const e = await carregarEnsaio(id);
      await exigirMembro(ctx, e.anuncioId);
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
      await exigirMembro(ctx, e.anuncioId);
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
      const { banda } = await exigirMembro(ctx, e.anuncioId);
      const nid = validarId(notaId, 'Anotação');
      const [nota] = await db.orm.select().from(ensaioNotas)
        .where(and(eq(ensaioNotas.id, nid), eq(ensaioNotas.ensaioId, e.id))).limit(1);
      if (!nota) throw naoEncontrado('Anotação não encontrada.');
      if (nota.autorId !== ctx.usuario.id && banda.autorId !== ctx.usuario.id) {
        throw proibido('Apenas quem escreveu ou o líder da banda pode remover esta anotação.');
      }
      await db.orm.delete(ensaioNotas).where(eq(ensaioNotas.id, nid));
    },

    async pendentesDe(usuarioId: number): Promise<number> {
      const [row] = await db.orm.select({ n: sql<number>`COUNT(*)` })
        .from(ensaioParticipantes)
        .innerJoin(ensaios, eq(ensaios.id, ensaioParticipantes.ensaioId))
        .where(and(
          eq(ensaioParticipantes.usuarioId, usuarioId),
          eq(ensaioParticipantes.status, 'pendente'),
          isNull(ensaios.canceladoEm),
          gt(ensaios.dataInicio, agora() - 2 * 3600_000)
        ));
      return Number(row?.n || 0);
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
          gt(ensaios.dataInicio, agora() - 2 * 3600_000)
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
