// Domínio de Enquete de ensaio ("Combinar horário"): 2 a 4 opções de data/hora, votos de Integrantes e Candidatos
// chamados, confirmação atômica gerando o Ensaio oficial (com quem votou "posso" já confirmado) e cancelamento.
import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import {
  anuncios,
  contatos,
  ensaioEnqueteCandidatos,
  ensaioEnqueteOpcoes,
  ensaioEnqueteVotos,
  ensaioEnquetes,
  ensaioParticipantes,
  ensaios,
  usuarios
} from '../db/schema.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { Emissao, ServicoAvisos } from './avisos.js';
import type { ServicoBanda } from './banda.js';
import { ErroHttp, exigir, naoEncontrado, proibido, validar, validarId } from '../erros.js';
import { agruparPor, json } from './comum.js';
import { confirmarEnqueteSchema, criarEnqueteEnsaioSchema, votoEnqueteSchema } from '../../shared/schemas.js';
import type { EnqueteEnsaio, VotoEnquete } from '../../shared/tipos.js';

const DIA_MS = 86_400_000;

export function criarEnquetes({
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

  async function carregarEnquete(id: unknown) {
    const eid = validarId(id, 'Enquete');
    const [e] = await db.orm.select().from(ensaioEnquetes).where(eq(ensaioEnquetes.id, eid)).limit(1);
    if (!e) throw naoEncontrado('Enquete não encontrada.');
    return e;
  }

  return {
    async listar(ctx: ContextoSessao): Promise<EnqueteEnsaio[]> {
      const eu = ctx.usuario.id;
      const minhas = (await servicoBanda.minhasBandas(eu)).filter(m => !m.banda.removidoEm);
      const bandaIds = minhas.map(m => m.banda.id);
      const papelPor = new Map(minhas.map(m => [m.banda.id, m.papel]));

      const comoCand = await db.orm.select({ enqueteId: ensaioEnqueteCandidatos.enqueteId })
        .from(ensaioEnqueteCandidatos)
        .where(eq(ensaioEnqueteCandidatos.usuarioId, eu));
      const candEnqueteIds = [...new Set(comoCand.map(c => c.enqueteId))];

      if (!bandaIds.length && !candEnqueteIds.length) return [];

      const conds = [];
      if (bandaIds.length) conds.push(inArray(ensaioEnquetes.anuncioId, bandaIds));
      if (candEnqueteIds.length) conds.push(inArray(ensaioEnquetes.id, candEnqueteIds));

      const linhas = await db.orm.select({
        enquete: ensaioEnquetes,
        bandaTitulo: anuncios.titulo,
        bandaAutorId: anuncios.autorId,
        criadorNome: usuarios.nome
      })
        .from(ensaioEnquetes)
        .innerJoin(anuncios, eq(anuncios.id, ensaioEnquetes.anuncioId))
        .innerJoin(usuarios, eq(usuarios.id, ensaioEnquetes.criadorId))
        .where(and(eq(ensaioEnquetes.estado, 'aberta'), isNull(anuncios.removidoEm), or(...conds)))
        .orderBy(desc(ensaioEnquetes.criadoEm), desc(ensaioEnquetes.id));

      if (!linhas.length) return [];

      const enqueteIds = linhas.map(l => l.enquete.id);
      const bandasDaLista = [...new Map(linhas.map(l => [l.enquete.anuncioId, { id: l.enquete.anuncioId, autorId: l.bandaAutorId }])).values()];

      const [opcoes, cands, membrosPor] = await Promise.all([
        db.orm.select().from(ensaioEnqueteOpcoes)
          .where(inArray(ensaioEnqueteOpcoes.enqueteId, enqueteIds))
          .orderBy(asc(ensaioEnqueteOpcoes.ordem), asc(ensaioEnqueteOpcoes.id)),
        db.orm.select({
          enqueteId: ensaioEnqueteCandidatos.enqueteId,
          usuarioId: ensaioEnqueteCandidatos.usuarioId,
          instrumentos: ensaioEnqueteCandidatos.instrumentos,
          nome: usuarios.nome
        })
          .from(ensaioEnqueteCandidatos)
          .innerJoin(usuarios, eq(usuarios.id, ensaioEnqueteCandidatos.usuarioId))
          .where(inArray(ensaioEnqueteCandidatos.enqueteId, enqueteIds))
          .orderBy(asc(usuarios.nome)),
        servicoBanda.integrantes(bandasDaLista)
      ]);

      const opcaoIds = opcoes.map(o => o.id);
      const votos = opcaoIds.length
        ? await db.orm.select({
            opcaoId: ensaioEnqueteVotos.opcaoId,
            usuarioId: ensaioEnqueteVotos.usuarioId,
            voto: ensaioEnqueteVotos.voto,
            nome: usuarios.nome
          })
            .from(ensaioEnqueteVotos)
            .innerJoin(usuarios, eq(usuarios.id, ensaioEnqueteVotos.usuarioId))
            .where(inArray(ensaioEnqueteVotos.opcaoId, opcaoIds))
            .orderBy(asc(usuarios.nome))
        : [];

      const opcoesPor = agruparPor(opcoes, 'enqueteId');
      const candsPor = agruparPor(cands, 'enqueteId');
      const votosPor = agruparPor(votos, 'opcaoId');

      return linhas.map(({ enquete: e, bandaTitulo, criadorNome }) => {
        const membros = membrosPor.get(e.anuncioId) || new Map<number, string[]>();
        const candsDaEnquete = candsPor.get(e.id) || [];
        const candIds = new Set(candsDaEnquete.map(c => c.usuarioId));
        const papel = papelPor.get(e.anuncioId) ?? null;

        const opcoesFormatadas = (opcoesPor.get(e.id) || []).map(op => {
          // Só conta votos de quem ainda é Integrante da Banda ou Candidato chamado.
          const votosValidos = (votosPor.get(op.id) || [])
            .filter(v => membros.has(v.usuarioId) || candIds.has(v.usuarioId))
            .map(v => ({ usuarioId: v.usuarioId, nome: v.nome, voto: v.voto as VotoEnquete }));
          let posso = 0;
          let naoPosso = 0;
          let meuVoto: VotoEnquete | null = null;
          for (const v of votosValidos) {
            if (v.voto === 'posso') posso++;
            else naoPosso++;
            if (v.usuarioId === eu) meuVoto = v.voto;
          }
          return {
            id: op.id,
            dataInicio: op.dataInicio,
            ordem: op.ordem,
            posso,
            naoPosso,
            meuVoto,
            votos: votosValidos
          };
        });

        return {
          id: e.id,
          banda: { id: e.anuncioId, titulo: bandaTitulo },
          criadorId: e.criadorId,
          criadorNome,
          titulo: e.titulo,
          duracaoMin: e.duracaoMin,
          localTexto: e.localTexto,
          observacoes: e.observacoes,
          criadoEm: e.criadoEm,
          podeEncerrar: servicoBanda.pode(papel, 'encerrar-enquete', { usuarioId: eu, criadorId: e.criadorId }),
          ehTryout: candsDaEnquete.length > 0,
          candidatos: candsDaEnquete.map(c => ({
            usuarioId: c.usuarioId,
            nome: c.nome,
            instrumentos: json<string[]>(c.instrumentos, [])
          })),
          opcoes: opcoesFormatadas
        };
      });
    },

    async criar(ctx: ContextoSessao, entrada: unknown): Promise<{ id: number }> {
      const d = validar(criarEnqueteEnsaioSchema, entrada);
      for (const dataInicio of d.opcoes) exigirDataValida(dataInicio);
      const { banda } = await servicoBanda.exigir(ctx, d.anuncioId, 'ensaiar');
      const membros = (await servicoBanda.integrantes([banda])).get(banda.id)!;
      const t = agora();

      const candidatosValidos: { usuarioId: number; contatoId: number; instrumentos: string[] }[] = [];
      if (d.candidatos.length) {
        const contatoIds = [...new Set(d.candidatos.map(c => c.contatoId))];
        const linhasContatos = await db.orm.select().from(contatos).where(
          and(eq(contatos.anuncioId, banda.id), inArray(contatos.id, contatoIds))
        );
        const porId = new Map(linhasContatos.map(c => [c.id, c]));
        const vistos = new Set<number>();
        for (const cand of d.candidatos) {
          const c = porId.get(cand.contatoId);
          exigir(Boolean(c), 'Candidato não encontrado nesta banda.');
          exigir(c!.decisao === 'aprovado', 'Só é possível convidar candidatos aprovados para um tryout.');
          if (!membros.has(c!.interessadoId) && !vistos.has(c!.interessadoId)) {
            vistos.add(c!.interessadoId);
            candidatosValidos.push({ usuarioId: c!.interessadoId, contatoId: c!.id, instrumentos: cand.instrumentos });
          }
        }
      }

      return db.transacao(async tx => {
        const [{ id }] = await tx.insert(ensaioEnquetes).values({
          anuncioId: banda.id,
          criadorId: ctx.usuario.id,
          titulo: d.titulo,
          duracaoMin: d.duracaoMin,
          localTexto: d.localTexto,
          observacoes: d.observacoes,
          estado: 'aberta',
          criadoEm: t
        }).returning({ id: ensaioEnquetes.id });

        const opcoesCriadas = await tx.insert(ensaioEnqueteOpcoes).values(
          d.opcoes.map((dataInicio, ordem) => ({ enqueteId: id, dataInicio, ordem }))
        ).returning({ id: ensaioEnqueteOpcoes.id });

        // Quem propôs as opções já começa votando "posso" em todas elas (pode mudar depois).
        await tx.insert(ensaioEnqueteVotos).values(
          opcoesCriadas.map(op => ({ opcaoId: op.id, usuarioId: ctx.usuario.id, voto: 'posso', respondidoEm: t }))
        );

        if (candidatosValidos.length) {
          await tx.insert(ensaioEnqueteCandidatos).values(
            candidatosValidos.map(c => ({
              enqueteId: id,
              contatoId: c.contatoId,
              usuarioId: c.usuarioId,
              instrumentos: JSON.stringify(c.instrumentos)
            }))
          );
        }

        const emissoes: Emissao[] = [];
        for (const uid of membros.keys()) {
          if (uid === ctx.usuario.id) continue;
          emissoes.push({
            evento: 'enquete-aberta',
            para: uid,
            de: ctx.usuario.id,
            anuncioId: banda.id,
            tituloEnquete: d.titulo,
            opcoes: d.opcoes
          });
        }
        for (const cand of candidatosValidos) {
          emissoes.push({
            evento: 'enquete-aberta',
            para: cand.usuarioId,
            de: ctx.usuario.id,
            anuncioId: banda.id,
            contatoId: cand.contatoId,
            tituloEnquete: d.titulo,
            opcoes: d.opcoes
          });
        }
        await servicoAvisos.emitir(emissoes);

        return { id };
      });
    },

    async votar(ctx: ContextoSessao, enqueteId: unknown, entrada: unknown): Promise<void> {
      const enq = await carregarEnquete(enqueteId);
      const d = validar(votoEnqueteSchema, entrada);
      const banda = await servicoBanda.carregar(enq.anuncioId);
      const [membrosPor, [cand]] = await Promise.all([
        servicoBanda.integrantes([banda]),
        db.orm.select({ usuarioId: ensaioEnqueteCandidatos.usuarioId })
          .from(ensaioEnqueteCandidatos)
          .where(and(eq(ensaioEnqueteCandidatos.enqueteId, enq.id), eq(ensaioEnqueteCandidatos.usuarioId, ctx.usuario.id)))
          .limit(1)
      ]);
      const membros = membrosPor.get(banda.id)!;
      if (!membros.has(ctx.usuario.id) && !cand) {
        throw proibido('Você não participa desta enquete.');
      }
      if (enq.estado !== 'aberta') {
        throw new ErroHttp(409, 'Esta enquete já foi encerrada.', 'enquete-encerrada');
      }
      const [opcao] = await db.orm.select({ id: ensaioEnqueteOpcoes.id })
        .from(ensaioEnqueteOpcoes)
        .where(and(eq(ensaioEnqueteOpcoes.id, d.opcaoId), eq(ensaioEnqueteOpcoes.enqueteId, enq.id)))
        .limit(1);
      if (!opcao) throw naoEncontrado('Opção de horário não encontrada nesta enquete.');

      const t = agora();
      await db.orm.insert(ensaioEnqueteVotos).values({
        opcaoId: opcao.id,
        usuarioId: ctx.usuario.id,
        voto: d.voto,
        respondidoEm: t
      }).onConflictDoUpdate({
        target: [ensaioEnqueteVotos.opcaoId, ensaioEnqueteVotos.usuarioId],
        set: { voto: d.voto, respondidoEm: t }
      });
    },

    async confirmar(ctx: ContextoSessao, enqueteId: unknown, entrada: unknown): Promise<{ ensaioId: number }> {
      const enq = await carregarEnquete(enqueteId);
      const d = validar(confirmarEnqueteSchema, entrada);
      const { banda } = await servicoBanda.exigir(ctx, enq.anuncioId, 'encerrar-enquete', { criadorId: enq.criadorId });
      const [opcao] = await db.orm.select()
        .from(ensaioEnqueteOpcoes)
        .where(and(eq(ensaioEnqueteOpcoes.id, d.opcaoId), eq(ensaioEnqueteOpcoes.enqueteId, enq.id)))
        .limit(1);
      if (!opcao) throw naoEncontrado('Opção de horário não encontrada nesta enquete.');

      const [membrosPor, cands] = await Promise.all([
        servicoBanda.integrantes([banda]),
        db.orm.select().from(ensaioEnqueteCandidatos).where(eq(ensaioEnqueteCandidatos.enqueteId, enq.id))
      ]);
      const membros = membrosPor.get(banda.id)!;
      const t = agora();

      return db.transacao(async tx => {
        // Transição atômica: impede criação duplicada de Ensaio em confirmações concorrentes.
        const [travada] = await tx.update(ensaioEnquetes)
          .set({ estado: 'confirmada', encerradaEm: t })
          .where(and(eq(ensaioEnquetes.id, enq.id), eq(ensaioEnquetes.estado, 'aberta')))
          .returning({ id: ensaioEnquetes.id });
        if (!travada) throw new ErroHttp(409, 'Esta enquete já foi encerrada.', 'enquete-encerrada');

        const votosDaOpcao = await tx.select({ usuarioId: ensaioEnqueteVotos.usuarioId, voto: ensaioEnqueteVotos.voto })
          .from(ensaioEnqueteVotos)
          .where(eq(ensaioEnqueteVotos.opcaoId, opcao.id));
        const votouPosso = new Set(votosDaOpcao.filter(v => v.voto === 'posso').map(v => v.usuarioId));

        const [{ id: ensaioId }] = await tx.insert(ensaios).values({
          anuncioId: banda.id,
          criadorId: ctx.usuario.id,
          titulo: enq.titulo,
          dataInicio: opcao.dataInicio,
          duracaoMin: enq.duracaoMin,
          localTexto: enq.localTexto,
          observacoes: enq.observacoes,
          criadoEm: t
        }).returning({ id: ensaios.id });

        const rowsPart: (typeof ensaioParticipantes.$inferInsert)[] = [];
        for (const [uid, insts] of membros.entries()) {
          const confirmado = votouPosso.has(uid) || uid === ctx.usuario.id;
          rowsPart.push({
            ensaioId,
            usuarioId: uid,
            contatoId: null,
            tipo: 'integrante',
            instrumentos: JSON.stringify(insts),
            status: confirmado ? 'confirmado' : 'pendente',
            respondidoEm: confirmado ? t : null
          });
        }
        for (const cand of cands) {
          if (membros.has(cand.usuarioId)) continue;
          const confirmado = votouPosso.has(cand.usuarioId);
          rowsPart.push({
            ensaioId,
            usuarioId: cand.usuarioId,
            contatoId: cand.contatoId,
            tipo: 'candidato',
            instrumentos: cand.instrumentos,
            status: confirmado ? 'confirmado' : 'pendente',
            respondidoEm: confirmado ? t : null
          });
        }
        if (rowsPart.length) {
          await tx.insert(ensaioParticipantes).values(rowsPart);
        }

        await tx.update(ensaioEnquetes).set({ ensaioId }).where(eq(ensaioEnquetes.id, enq.id));

        await servicoAvisos.emitir(rowsPart.filter(p => p.usuarioId !== ctx.usuario.id).map(p => {
          const refs = { para: p.usuarioId, de: ctx.usuario.id, anuncioId: banda.id, ensaioId };
          return p.tipo === 'candidato'
            ? { evento: 'tryout' as const, ...refs, contatoId: p.contatoId ?? null, instrumentos: json<string[]>(p.instrumentos || '[]', []) }
            : { evento: 'ensaio-marcado' as const, ...refs };
        }));

        return { ensaioId };
      });
    },

    async cancelar(ctx: ContextoSessao, enqueteId: unknown): Promise<void> {
      const enq = await carregarEnquete(enqueteId);
      const { banda } = await servicoBanda.exigir(ctx, enq.anuncioId, 'encerrar-enquete', { criadorId: enq.criadorId });
      const [membrosPor, cands] = await Promise.all([
        servicoBanda.integrantes([banda]),
        db.orm.select({ usuarioId: ensaioEnqueteCandidatos.usuarioId, contatoId: ensaioEnqueteCandidatos.contatoId })
          .from(ensaioEnqueteCandidatos)
          .where(eq(ensaioEnqueteCandidatos.enqueteId, enq.id))
      ]);
      const membros = membrosPor.get(banda.id)!;
      const t = agora();

      await db.transacao(async tx => {
        const [cancelada] = await tx.update(ensaioEnquetes)
          .set({ estado: 'cancelada', encerradaEm: t })
          .where(and(eq(ensaioEnquetes.id, enq.id), eq(ensaioEnquetes.estado, 'aberta')))
          .returning({ id: ensaioEnquetes.id });
        if (!cancelada) throw new ErroHttp(409, 'Esta enquete já foi encerrada.', 'enquete-encerrada');

        const contatoPor = new Map(cands.map(c => [c.usuarioId, c.contatoId]));
        const destinatarios = new Set([...membros.keys(), ...cands.map(c => c.usuarioId)]);
        destinatarios.delete(ctx.usuario.id);

        await servicoAvisos.emitir([...destinatarios].map(uid => ({
          evento: 'enquete-cancelada' as const,
          para: uid,
          de: ctx.usuario.id,
          anuncioId: banda.id,
          contatoId: contatoPor.get(uid) ?? null,
          tituloEnquete: enq.titulo
        })));
      });
    }
  };
}

export type ServicoEnquetes = ReturnType<typeof criarEnquetes>;
