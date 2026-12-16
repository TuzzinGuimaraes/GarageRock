// Repertório leve da Banda: músicas com status (Para tirar / Ensaiando / Pronta), tom e até 2 links externos.
import { and, desc, eq, sql } from 'drizzle-orm';
import { bandaMusicas, usuarios } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { PapelNaBanda, ServicoBanda } from './banda.js';
import { json } from './comum.js';
import { naoEncontrado, proibido, recusar, validar, validarId } from '../erros.js';
import { criarMusicaSchema, editarMusicaSchema, MAX_MUSICAS_BANDA, STATUS_MUSICA } from '../../shared/schemas.js';
import type { LinkMusica, MusicaNaPauta, MusicaRepertorio, RespostaRepertorio, StatusMusica } from '../../shared/tipos.js';

function statusValido(raw: string): StatusMusica {
  return (STATUS_MUSICA as readonly string[]).includes(raw) ? (raw as StatusMusica) : 'para_tirar';
}

export function parsearLinksMusica(raw: string): LinkMusica[] {
  const arr = json<unknown[]>(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((x): x is { url: string; rotulo?: string } => Boolean(x && typeof x === 'object' && typeof (x as { url?: unknown }).url === 'string'))
    .slice(0, 2)
    .map(x => ({ url: x.url, rotulo: typeof x.rotulo === 'string' ? x.rotulo : '' }));
}

export function montarMusicaNaPauta(linha: {
  musicaId: number | null;
  musicaTitulo: string | null;
  musicaArtista: string | null;
  musicaTom: string | null;
  musicaStatus: string | null;
  musicaLinks: string | null;
}): MusicaNaPauta | null {
  if (!linha.musicaId || !linha.musicaTitulo) return null;
  return {
    id: linha.musicaId,
    titulo: linha.musicaTitulo,
    artista: linha.musicaArtista || '',
    tom: linha.musicaTom || '',
    status: statusValido(linha.musicaStatus || ''),
    links: parsearLinksMusica(linha.musicaLinks || '[]')
  };
}

export function criarRepertorio({
  db,
  agora,
  banda: servicoBanda
}: {
  db: Banco;
  agora: () => number;
  banda: ServicoBanda;
}) {
  function mapear(
    m: typeof bandaMusicas.$inferSelect,
    autorNome: string,
    usuarioId: number,
    papel: PapelNaBanda
  ): MusicaRepertorio {
    return {
      id: m.id,
      anuncioId: m.anuncioId,
      autorId: m.autorId,
      autorNome,
      titulo: m.titulo,
      artista: m.artista,
      status: statusValido(m.status),
      tom: m.tom,
      links: parsearLinksMusica(m.links),
      podeRemover: servicoBanda.pode(papel, 'remover-musica', { usuarioId, criadorId: m.autorId }),
      criadaEm: m.criadaEm,
      atualizadaEm: m.atualizadaEm
    };
  }

  return {
    async listar(ctx: ContextoSessao, bandaId: unknown): Promise<RespostaRepertorio> {
      const id = validarId(bandaId, 'Banda');
      const { papel } = await servicoBanda.exigir(ctx, id, 'repertorio');
      const linhas = await db.orm.select({
        musica: bandaMusicas,
        autorNome: usuarios.nome
      })
        .from(bandaMusicas)
        .innerJoin(usuarios, eq(usuarios.id, bandaMusicas.autorId))
        .where(eq(bandaMusicas.anuncioId, id))
        .orderBy(desc(bandaMusicas.atualizadaEm), desc(bandaMusicas.id));

      const musicas = linhas.map(l => mapear(l.musica, l.autorNome, ctx.usuario.id, papel));
      let paraTirar = 0;
      let ensaiando = 0;
      let prontas = 0;
      for (const m of musicas) {
        if (m.status === 'pronta') prontas++;
        else if (m.status === 'ensaiando') ensaiando++;
        else paraTirar++;
      }

      return {
        musicas,
        resumo: { total: musicas.length, paraTirar, ensaiando, prontas }
      };
    },

    async adicionar(ctx: ContextoSessao, bandaId: unknown, entrada: unknown): Promise<MusicaRepertorio> {
      const id = validarId(bandaId, 'Banda');
      const { papel } = await servicoBanda.exigir(ctx, id, 'repertorio');
      const d = validar(criarMusicaSchema, entrada);

      const [{ total }] = await db.orm.select({ total: sql<number>`COUNT(*)::int` })
        .from(bandaMusicas)
        .where(eq(bandaMusicas.anuncioId, id));
      if (total >= MAX_MUSICAS_BANDA) {
        throw recusar(`O repertório comporta até ${MAX_MUSICAS_BANDA} músicas por banda.`);
      }

      const t = agora();
      const [criada] = await db.orm.insert(bandaMusicas).values({
        anuncioId: id,
        autorId: ctx.usuario.id,
        titulo: d.titulo,
        artista: d.artista,
        status: d.status,
        tom: d.tom,
        links: JSON.stringify(d.links),
        criadaEm: t,
        atualizadaEm: t
      }).returning();

      return mapear(criada, ctx.usuario.nome, ctx.usuario.id, papel);
    },

    async editar(ctx: ContextoSessao, bandaId: unknown, musicaId: unknown, entrada: unknown): Promise<MusicaRepertorio> {
      const id = validarId(bandaId, 'Banda');
      const mid = validarId(musicaId, 'Música');
      const { papel } = await servicoBanda.exigir(ctx, id, 'repertorio');
      const d = validar(editarMusicaSchema, entrada);

      const [atual] = await db.orm.select({
        musica: bandaMusicas,
        autorNome: usuarios.nome
      })
        .from(bandaMusicas)
        .innerJoin(usuarios, eq(usuarios.id, bandaMusicas.autorId))
        .where(and(eq(bandaMusicas.id, mid), eq(bandaMusicas.anuncioId, id)))
        .limit(1);
      if (!atual) throw naoEncontrado('Música não encontrada no repertório desta banda.');

      const atualizacao: Partial<typeof bandaMusicas.$inferInsert> = { atualizadaEm: agora() };
      if (d.titulo !== undefined) atualizacao.titulo = d.titulo;
      if (d.artista !== undefined) atualizacao.artista = d.artista;
      if (d.status !== undefined) atualizacao.status = d.status;
      if (d.tom !== undefined) atualizacao.tom = d.tom;
      if (d.links !== undefined) atualizacao.links = JSON.stringify(d.links);

      const [salva] = await db.orm.update(bandaMusicas)
        .set(atualizacao)
        .where(eq(bandaMusicas.id, mid))
        .returning();

      return mapear(salva ?? atual.musica, atual.autorNome, ctx.usuario.id, papel);
    },

    async remover(ctx: ContextoSessao, bandaId: unknown, musicaId: unknown): Promise<void> {
      const id = validarId(bandaId, 'Banda');
      const mid = validarId(musicaId, 'Música');
      const { papel } = await servicoBanda.exigir(ctx, id, 'repertorio');

      const [m] = await db.orm.select().from(bandaMusicas)
        .where(and(eq(bandaMusicas.id, mid), eq(bandaMusicas.anuncioId, id)))
        .limit(1);
      if (!m) throw naoEncontrado('Música não encontrada no repertório desta banda.');

      if (!servicoBanda.pode(papel, 'remover-musica', { usuarioId: ctx.usuario.id, criadorId: m.autorId })) {
        throw proibido('Apenas quem adicionou ou o líder da banda pode remover esta música.');
      }

      await db.orm.delete(bandaMusicas).where(eq(bandaMusicas.id, mid));
    }
  };
}

export type ServicoRepertorio = ReturnType<typeof criarRepertorio>;
