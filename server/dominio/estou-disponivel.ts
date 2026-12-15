// Estou disponível (ADR 0006): a oferta de um músico, uma por pessoa, que só o Líder de uma Banda com Vaga
// aberta naquele instrumento vê. Não é diretório: não há busca por nome, ranking nem lista pública.
import { and, eq, gt, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { anuncios, bloqueios, contatos, estouDisponivel, usuarios, vagas } from '../db/schema.js';
import { json, parsearDisponibilidade } from './comum.js';
import type { Banco } from '../db/index.js';
import { exigirAdulto, type ContextoSessao } from './contas.js';
import type { ServicoBanda } from './banda.js';
import { naoEncontrado, recusar, validar, validarId } from '../erros.js';
import { estouDisponivelSchema } from '../../shared/schemas.js';
import { NIVEIS, REGIOES } from '../../shared/catalogo.js';
import type { EstouDisponivel, MusicoDisponivel, Nivel, Regiao } from '../../shared/tipos.js';

const DIA = 86_400_000;
/** Sem confirmar por 30 dias, a oferta conta como expirada. */
export const DIAS_PARA_EXPIRAR = 30;
/** A partir daqui o Início pede "Ainda estou procurando". */
export const DIAS_PARA_PEDIR_CONFIRMACAO = 23;

type LinhaOferta = typeof estouDisponivel.$inferSelect;


export function criarEstouDisponivel({ db, agora, banda: servicoBanda }: { db: Banco; agora: () => number; banda: ServicoBanda }) {
  const daPessoa = async (usuarioId: number) =>
    (await db.orm.select().from(estouDisponivel).where(eq(estouDisponivel.usuarioId, usuarioId)).limit(1))[0];

  const expirada = (o: { confirmadoEm: number }) => agora() - o.confirmadoEm >= DIAS_PARA_EXPIRAR * DIA;

  /** Ofertas que uma Banda pode ver agora: não pausadas, confirmadas nos últimos 30 dias e de conta não suspensa. */
  const visiveis = (onde?: SQL) => db.orm.select({
    oferta: estouDisponivel,
    nome: usuarios.nome,
    instrumentosDoPerfil: usuarios.instrumentos,
    temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
    fotoAtualizadaEm: usuarios.fotoAtualizadaEm
  })
    .from(estouDisponivel)
    .innerJoin(usuarios, eq(usuarios.id, estouDisponivel.usuarioId))
    .where(and(
      eq(estouDisponivel.pausado, 0),
      gt(estouDisponivel.confirmadoEm, agora() - DIAS_PARA_EXPIRAR * DIA),
      isNull(usuarios.suspensoEm),
      onde
    ));

  /** Contas com Bloqueio em qualquer sentido com a pessoa. */
  async function bloqueadosCom(usuarioId: number): Promise<Set<number>> {
    const linhas = await db.orm.select({ de: bloqueios.bloqueadorId, para: bloqueios.bloqueadoId }).from(bloqueios)
      .where(or(eq(bloqueios.bloqueadorId, usuarioId), eq(bloqueios.bloqueadoId, usuarioId)));
    return new Set(linhas.map(l => l.de === usuarioId ? l.para : l.de));
  }

  const instrumentosDe = (o: { instrumentos: string }) => json<string[]>(o.instrumentos, []);

  function paraQuemPublicou(o: LinhaOferta): EstouDisponivel {
    return {
      instrumentos: json<string[]>(o.instrumentos, []),
      nivel: NIVEIS.find(n => n === o.nivel) as Nivel,
      regiao: REGIOES.find(r => r === o.regiao) as Regiao,
      disponibilidade: parsearDisponibilidade(o.disponibilidade),
      frase: o.frase,
      pausado: Boolean(o.pausado),
      expirada: expirada(o),
      pedirConfirmacao: agora() - o.confirmadoEm >= DIAS_PARA_PEDIR_CONFIRMACAO * DIA,
      confirmadoEm: o.confirmadoEm,
      expiraEm: o.confirmadoEm + DIAS_PARA_EXPIRAR * DIA,
      criadoEm: o.criadoEm
    };
  }

  async function exigirMinha(ctx: ContextoSessao): Promise<LinhaOferta> {
    const o = await daPessoa(ctx.usuario.id);
    if (!o) throw naoEncontrado('Você não tem um Estou disponível publicado.');
    return o;
  }

  async function atualizar(ctx: ContextoSessao, mudancas: Partial<LinhaOferta>): Promise<EstouDisponivel> {
    await exigirMinha(ctx);
    const [o] = await db.orm.update(estouDisponivel).set(mudancas).where(eq(estouDisponivel.usuarioId, ctx.usuario.id)).returning();
    return paraQuemPublicou(o);
  }

  return {
    async minha(ctx: ContextoSessao): Promise<EstouDisponivel | null> {
      exigirAdulto(ctx);
      const o = await daPessoa(ctx.usuario.id);
      return o ? paraQuemPublicou(o) : null;
    },

    /** Publica ou edita a oferta. Editar conta como confirmação. */
    async publicar(ctx: ContextoSessao, entrada: unknown): Promise<EstouDisponivel> {
      exigirAdulto(ctx);
      const d = validar(estouDisponivelSchema, entrada);
      const t = agora();
      const campos = {
        instrumentos: JSON.stringify(d.instrumentos),
        nivel: d.nivel,
        regiao: d.regiao,
        disponibilidade: JSON.stringify(d.disponibilidade),
        frase: d.frase,
        confirmadoEm: t
      };
      const [o] = await db.orm.insert(estouDisponivel)
        .values({ usuarioId: ctx.usuario.id, ...campos, criadoEm: t })
        .onConflictDoUpdate({ target: estouDisponivel.usuarioId, set: campos })
        .returning();
      return paraQuemPublicou(o);
    },

    /** Retomar também confirma: quem volta a oferecer ainda está procurando. */
    async pausar(ctx: ContextoSessao, pausado: unknown): Promise<EstouDisponivel> {
      exigirAdulto(ctx);
      if (typeof pausado !== 'boolean') throw recusar('Indique se o Estou disponível fica pausado.');
      return atualizar(ctx, pausado ? { pausado: 1 } : { pausado: 0, confirmadoEm: agora() });
    },

    confirmar: (ctx: ContextoSessao) => {
      exigirAdulto(ctx);
      return atualizar(ctx, { confirmadoEm: agora() });
    },

    async retirar(ctx: ContextoSessao) {
      exigirAdulto(ctx);
      await exigirMinha(ctx);
      await db.orm.delete(estouDisponivel).where(eq(estouDisponivel.usuarioId, ctx.usuario.id));
    },

    /**
     * Músicos disponíveis para uma Vaga, só para o Líder da Banda: a mesma Região da Banda primeiro, depois quem
     * confirmou por último. Ficam de fora quem tem Bloqueio com o Líder, os Integrantes da Banda e o próprio Líder.
     */
    async paraVaga(ctx: ContextoSessao, bandaId: unknown, vagaId: unknown): Promise<MusicoDisponivel[]> {
      exigirAdulto(ctx);
      const { banda } = await servicoBanda.exigir(ctx, validarId(bandaId, 'Anúncio'), 'gerir');
      const [vaga] = await db.orm.select().from(vagas)
        .where(and(eq(vagas.id, validarId(vagaId, 'Vaga')), eq(vagas.anuncioId, banda.id))).limit(1);
      if (!vaga) throw naoEncontrado('Vaga não encontrada.');
      if (!vaga.aberta) return [];
      const eu = ctx.usuario.id;
      const [linhas, bloqueados, integrantes] = await Promise.all([
        visiveis(ne(estouDisponivel.usuarioId, eu)),
        bloqueadosCom(eu),
        servicoBanda.integrantes([banda])
      ]);
      const daBanda = integrantes.get(banda.id)!;
      const lista = linhas.filter(l => instrumentosDe(l.oferta).includes(vaga.instrumento)
        && !bloqueados.has(l.oferta.usuarioId) && !daBanda.has(l.oferta.usuarioId));
      if (!lista.length) return [];

      const existentes = await db.orm.select({ id: contatos.id, interessadoId: contatos.interessadoId }).from(contatos)
        .where(and(eq(contatos.anuncioId, banda.id), inArray(contatos.interessadoId, lista.map(l => l.oferta.usuarioId))));
      const contatoPor = new Map(existentes.map(c => [c.interessadoId, c.id]));
      const foraDaRegiao = (l: (typeof lista)[number]) => (banda.regiao && l.oferta.regiao === banda.regiao ? 0 : 1);
      return lista
        .sort((x, y) => foraDaRegiao(x) - foraDaRegiao(y) || y.oferta.confirmadoEm - x.oferta.confirmadoEm || y.oferta.id - x.oferta.id)
        .map(l => ({
          usuario: {
            id: l.oferta.usuarioId,
            nome: l.nome,
            instrumentos: json<string[]>(l.instrumentosDoPerfil, []),
            temFoto: Boolean(l.temFoto),
            fotoVersao: l.fotoAtualizadaEm || 0
          },
          instrumentos: instrumentosDe(l.oferta),
          nivel: l.oferta.nivel as Nivel,
          regiao: l.oferta.regiao as Regiao,
          disponibilidade: parsearDisponibilidade(l.oferta.disponibilidade),
          frase: l.oferta.frase,
          confirmadoEm: l.oferta.confirmadoEm,
          contatoId: contatoPor.get(l.oferta.usuarioId) ?? null
        }));
    },

    /** A oferta da pessoa está visível agora e inclui o instrumento (para o convite). */
    async disponivelPara(usuarioId: number, instrumento: string): Promise<boolean> {
      const [l] = await visiveis(eq(estouDisponivel.usuarioId, usuarioId));
      return Boolean(l && instrumentosDe(l.oferta).includes(instrumento));
    },

    /** O Líder vê a oferta da pessoa em alguma Vaga aberta de uma Banda sua (para abrir o perfil). */
    async visivelParaLider(liderId: number, usuarioId: number): Promise<boolean> {
      if (liderId === usuarioId) return false;
      const [l] = await visiveis(eq(estouDisponivel.usuarioId, usuarioId));
      if (!l || (await bloqueadosCom(liderId)).has(usuarioId)) return false;
      const abertas = await db.orm.select({ instrumento: vagas.instrumento }).from(vagas)
        .innerJoin(anuncios, eq(anuncios.id, vagas.anuncioId))
        .where(and(eq(anuncios.autorId, liderId), isNull(anuncios.removidoEm), eq(vagas.aberta, 1)));
      const insts = instrumentosDe(l.oferta);
      return abertas.some(v => insts.includes(v.instrumento));
    }
  };
}

export type ServicoEstouDisponivel = ReturnType<typeof criarEstouDisponivel>;
