// Denúncias e moderação manual (sem acesso geral a conversas privadas).
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { anuncios, denuncias, mensagens, usuarios } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao, ServicoContas } from './contas.js';
import type { ServicoAnuncios } from './anuncios.js';
import type { ServicoContatos } from './contatos.js';
import type { ServicoPerfis } from './perfis.js';
import { recusar, proibido, naoEncontrado, conflito, exigir, validar, validarId } from '../erros.js';
import { exigirAdmin as exigirAdminComum } from './comum.js';
import { MOTIVOS_DENUNCIA } from '../../shared/catalogo.js';
import { campoTexto, denunciaSchema } from '../../shared/schemas.js';
import type { DenunciaAdmin } from '../../shared/tipos.js';

export function criarDenuncias({
  db,
  agora,
  anuncios: servicoAnuncios,
  contatos,
  perfis,
  contas
}: {
  db: Banco;
  agora: () => number;
  anuncios: ServicoAnuncios;
  contatos: ServicoContatos;
  perfis: ServicoPerfis;
  contas: ServicoContas;
}) {
  const usuario = async (id: number) => (await db.orm.select({
    id: usuarios.id, nome: usuarios.nome, instrumentos: usuarios.instrumentos,
    descricao: usuarios.descricao, experiencia: usuarios.experiencia, referencias: usuarios.referencias,
    suspensoEm: usuarios.suspensoEm
  }).from(usuarios).where(eq(usuarios.id, id)).limit(1))[0];

  const exigirAdmin = (ctx: ContextoSessao | null) => exigirAdminComum(ctx, 'Área restrita à moderação.');

  async function registroDe(ctx: ContextoSessao, tipo: 'perfil' | 'anuncio' | 'mensagem', alvoId: number, contextoIds: number[]) {
    if (tipo === 'perfil') {
      if (alvoId === ctx.usuario.id || !await perfis.podeVer(ctx, alvoId)) throw naoEncontrado('Perfil indisponível.');
      const u = await usuario(alvoId);
      return {
        alvoUsuarioId: u.id,
        registro: {
          nome: u.nome, instrumentos: JSON.parse(u.instrumentos),
          descricao: u.descricao, experiencia: u.experiencia, referencias: JSON.parse(u.referencias)
        }
      };
    }
    if (tipo === 'anuncio') {
      const d = await servicoAnuncios.detalhe(ctx, alvoId, { temContato: await contatos.temContatoCom(ctx, alvoId) });
      exigir(!d.souAutor, 'Você não pode denunciar o próprio anúncio.');
      return {
        alvoUsuarioId: d.autor.id,
        registro: {
          titulo: d.titulo, descricao: d.descricao, objetivo: d.objetivo,
          referencias: d.referencias, autor: { id: d.autor.id, nome: d.autor.nome }
        }
      };
    }
    const [m] = await db.orm.select().from(mensagens).where(eq(mensagens.id, alvoId)).limit(1);
    if (!m) throw naoEncontrado('Mensagem não encontrada.');
    const conversa = await contatos.conversa(ctx, m.contatoId);
    exigir(m.autorId !== ctx.usuario.id, 'Você não pode denunciar a própria mensagem.');
    const ids = [...new Set(contextoIds)].filter(id => id !== m.id);
    const contexto: { remetente: string; texto: string; em: number }[] = [];
    if (ids.length) {
      const encontradas = await db.orm.select().from(mensagens)
        .where(and(inArray(mensagens.id, ids), eq(mensagens.contatoId, m.contatoId)));
      if (encontradas.length !== ids.length) throw recusar('Só é possível anexar mensagens desta conversa.');
      const autores = await db.orm.select({ id: usuarios.id, nome: usuarios.nome }).from(usuarios)
        .where(inArray(usuarios.id, [...new Set(encontradas.map(x => x.autorId))]));
      const nomePor = new Map(autores.map(u => [u.id, u.nome]));
      for (const x of encontradas) {
        contexto.push({ remetente: nomePor.get(x.autorId) || 'Conta', texto: x.texto, em: x.criadaEm });
      }
      contexto.sort((a, b) => a.em - b.em);
    }
    const remetente = await usuario(m.autorId);
    return {
      alvoUsuarioId: m.autorId,
      registro: {
        mensagem: { texto: m.texto, em: m.criadaEm },
        remetente: { id: m.autorId, nome: remetente.nome },
        anuncio: conversa.anuncio.titulo,
        contexto
      }
    };
  }

  return {
    exigirAdmin,

    async denunciar(ctx: ContextoSessao, entrada: unknown) {
      const d = validar(denunciaSchema, entrada);
      const { alvoUsuarioId, registro } = await registroDe(ctx, d.alvoTipo, d.alvoId, d.contexto);
      const [repetida] = await db.orm.select({ id: denuncias.id }).from(denuncias).where(and(
        eq(denuncias.denuncianteId, ctx.usuario.id),
        eq(denuncias.alvoTipo, d.alvoTipo),
        eq(denuncias.alvoId, d.alvoId),
        eq(denuncias.estado, 'aberta')
      )).limit(1);
      if (repetida) throw conflito('Você já denunciou isso. A moderação vai analisar.');
      await db.orm.insert(denuncias).values({
        denuncianteId: ctx.usuario.id,
        alvoTipo: d.alvoTipo,
        alvoId: d.alvoId,
        alvoUsuarioId,
        motivo: d.motivo,
        detalhe: d.detalhe,
        registro: JSON.stringify(registro),
        criadaEm: agora()
      });
    },

    async fila(ctx: ContextoSessao, estado = 'aberta'): Promise<DenunciaAdmin[]> {
      exigirAdmin(ctx);
      exigir(estado === 'aberta' || estado === 'resolvida', 'Estado inválido.');
      const linhas = await db.orm.select().from(denuncias)
        .where(eq(denuncias.estado, estado))
        .orderBy(desc(denuncias.id))
        .limit(200);
      if (!linhas.length) return [];
      const userIds = [...new Set(linhas.flatMap(x => [x.denuncianteId, x.alvoUsuarioId].filter((v): v is number => Boolean(v))))];
      const anuncioIds = [...new Set(linhas.filter(x => x.alvoTipo === 'anuncio').map(x => x.alvoId))];
      const alvoIds = [...new Set(linhas.map(x => x.alvoUsuarioId).filter((v): v is number => Boolean(v)))];
      const [listaUsers, listaAnuncios, contagens] = await Promise.all([
        db.orm.select({ id: usuarios.id, nome: usuarios.nome, suspensoEm: usuarios.suspensoEm }).from(usuarios).where(inArray(usuarios.id, userIds)),
        anuncioIds.length ? db.orm.select({ id: anuncios.id, removidoEm: anuncios.removidoEm }).from(anuncios).where(inArray(anuncios.id, anuncioIds)) : [],
        alvoIds.length ? db.orm.select({ alvoUsuarioId: denuncias.alvoUsuarioId, n: sql<number>`COUNT(*)` })
          .from(denuncias).where(inArray(denuncias.alvoUsuarioId, alvoIds)).groupBy(denuncias.alvoUsuarioId) : []
      ]);
      const userPor = new Map(listaUsers.map(u => [u.id, u]));
      const anuncioPor = new Map(listaAnuncios.map(a => [a.id, a]));
      const totalPor = new Map(contagens.map(c => [c.alvoUsuarioId, Number(c.n)]));

      return linhas.map(x => {
        const alvo = x.alvoUsuarioId ? userPor.get(x.alvoUsuarioId) : null;
        const anuncio = x.alvoTipo === 'anuncio' ? anuncioPor.get(x.alvoId) : null;
        const total = x.alvoUsuarioId ? (totalPor.get(x.alvoUsuarioId) || 0) : 0;
        return {
          id: x.id,
          alvoTipo: x.alvoTipo as DenunciaAdmin['alvoTipo'],
          alvoId: x.alvoId,
          motivo: MOTIVOS_DENUNCIA[x.motivo as keyof typeof MOTIVOS_DENUNCIA] || x.motivo,
          detalhe: x.detalhe,
          registro: JSON.parse(x.registro),
          criadaEm: x.criadaEm,
          estado: x.estado as DenunciaAdmin['estado'],
          resolucao: x.resolucao,
          denunciante: userPor.get(x.denuncianteId)?.nome || 'Conta',
          alvoUsuario: alvo ? { id: alvo.id, nome: alvo.nome, suspenso: Boolean(alvo.suspensoEm) } : null,
          anuncioRemovido: anuncio ? Boolean(anuncio.removidoEm) : undefined,
          outrasDenuncias: Math.max(0, total - 1)
        };
      });
    },

    async resolver(ctx: ContextoSessao, id: unknown, resolucao: unknown) {
      exigirAdmin(ctx);
      const texto = validar(campoTexto('Resolução', { min: 2, max: 300 }), resolucao);
      const r = await db.orm.update(denuncias)
        .set({ estado: 'resolvida', resolucao: texto, resolvidaPor: ctx.usuario.id, resolvidaEm: agora() })
        .where(and(eq(denuncias.id, validarId(id)), eq(denuncias.estado, 'aberta')))
        .returning({ id: denuncias.id });
      if (!r.length) throw naoEncontrado('Denúncia não encontrada ou já resolvida.');
    },

    async removerAnuncio(ctx: ContextoSessao, anuncioId: unknown) {
      exigirAdmin(ctx);
      const r = await db.orm.update(anuncios)
        .set({ removidoEm: agora() })
        .where(and(eq(anuncios.id, validarId(anuncioId)), isNull(anuncios.removidoEm)))
        .returning({ id: anuncios.id });
      if (!r.length) throw naoEncontrado('Anúncio não encontrado ou já removido.');
    },

    async suspender(ctx: ContextoSessao, usuarioId: unknown) {
      exigirAdmin(ctx);
      const id = validarId(usuarioId);
      exigir(id !== ctx.usuario.id, 'Você não pode suspender a própria conta.');
      await db.transacao(async tx => {
        const [alvo] = await tx.select({ id: usuarios.id, papel: usuarios.papel, suspensoEm: usuarios.suspensoEm })
          .from(usuarios).where(eq(usuarios.id, id)).limit(1);
        if (!alvo) throw naoEncontrado('Conta não encontrada.');
        if (alvo.papel === 'admin') throw proibido('Contas de administração não podem ser suspensas pelo painel.');
        if (alvo.suspensoEm) throw naoEncontrado('Conta não encontrada ou já suspensa.');
        await tx.update(usuarios)
          .set({ suspensoEm: agora() })
          .where(eq(usuarios.id, id));
        await contas.revogarSessoes(id);
      });
    },

    async reativar(ctx: ContextoSessao, usuarioId: unknown) {
      exigirAdmin(ctx);
      const r = await db.orm.update(usuarios)
        .set({ suspensoEm: null })
        .where(and(eq(usuarios.id, validarId(usuarioId)), isNotNull(usuarios.suspensoEm)))
        .returning({ id: usuarios.id });
      if (!r.length) throw naoEncontrado('Conta não encontrada ou não suspensa.');
    }
  };
}
