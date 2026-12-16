// Módulo Banda: quem é Líder, Integrante ou Candidato de uma Banda e o que cada papel pode fazer (ADR 0002).
// No piloto a Banda é a linha de `anuncios` (ADR 0001): o Líder é `autor_id` e o Integrante é o Líder mais
// `integrantes.estado = 'vinculado'`. Só este arquivo conhece essas tabelas para decidir papel; trocar a tabela
// da Banda depois é uma mudança interna daqui.
import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { anuncios, contatos, integrantes, usuarios } from '../db/schema.js';
import { json } from './comum.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import { naoEncontrado, proibido } from '../erros.js';

export type LinhaBanda = typeof anuncios.$inferSelect;

/** `aceito`: aceitou um Convite de formação e espera o Líder confirmar. Não é Integrante, mas vê o Anúncio. */
export type PapelNaBanda = 'lider' | 'integrante' | 'aceito' | 'candidato' | null;

export type AcaoNaBanda =
  | 'ver'
  | 'gerir' // Vagas, Candidaturas (decidir), Efetivar, Convites e Link da banda
  | 'ensaiar' // marcar e editar Ensaio, escrever na Pauta e no Pós-ensaio, abrir Enquete de ensaio
  | 'cancelar-ensaio' // quem marcou (`criadorId`) ou o Líder
  | 'encerrar-enquete' // confirmar ou cancelar Enquete de ensaio: quem abriu (`criadorId`) ou o Líder
  | 'repertorio' // listar, adicionar, editar e mudar status de músicas no Repertório
  | 'remover-musica' // quem adicionou (`criadorId`) ou o Líder
  | 'remover-anotacao-alheia';

/** Integrantes de uma Banda com os instrumentos de cada um, na ordem da Formação (Líder primeiro). */
export type Integrantes = Map<number, string[]>;

interface Contexto { usuarioId: number; criadorId?: number }

const MENSAGENS: Record<AcaoNaBanda, string> = {
  ver: 'Você não tem acesso a esta banda.',
  gerir: 'Só o líder da banda pode fazer isso.',
  ensaiar: 'Apenas integrantes vinculados da banda podem gerenciar ensaios.',
  'cancelar-ensaio': 'Só quem marcou o ensaio ou o líder da banda pode cancelá-lo.',
  'encerrar-enquete': 'Só quem abriu a enquete ou o líder da banda pode encerrá-la.',
  repertorio: 'Apenas integrantes vinculados da banda podem acessar o repertório.',
  'remover-musica': 'Apenas quem adicionou ou o líder da banda pode remover esta música.',
  'remover-anotacao-alheia': 'Apenas quem escreveu ou o líder da banda pode remover esta anotação.'
};

/** Tabela de ações do ADR 0002. */
export function pode(papel: PapelNaBanda, acao: AcaoNaBanda, { usuarioId, criadorId }: Contexto): boolean {
  switch (acao) {
    case 'ver': return papel === 'lider' || papel === 'integrante' || papel === 'aceito';
    case 'gerir':
    case 'remover-anotacao-alheia': return papel === 'lider';
    case 'ensaiar':
    case 'repertorio': return papel === 'lider' || papel === 'integrante';
    case 'cancelar-ensaio':
    case 'encerrar-enquete':
    case 'remover-musica': return papel === 'lider' || (papel === 'integrante' && criadorId === usuarioId);
  }
}

/** Papel de uma pessoa a partir das linhas de `integrantes` já carregadas (sem Candidato, que exige consulta). */
export function papelNaLista(
  banda: { autorId: number },
  lista: { usuarioId: number | null; estado: string }[],
  usuarioId: number
): Exclude<PapelNaBanda, 'candidato'> {
  if (banda.autorId === usuarioId) return 'lider';
  const meu = lista.filter(i => i.usuarioId === usuarioId);
  if (meu.some(i => i.estado === 'vinculado')) return 'integrante';
  if (meu.some(i => i.estado === 'aceito')) return 'aceito';
  return null;
}

export function criarBanda({ db }: { db: Banco }) {
  const porId = async (id: number) => (await db.orm.select().from(anuncios).where(eq(anuncios.id, id)).limit(1))[0];

  async function papel(usuarioId: number, banda: { id: number; autorId: number }): Promise<PapelNaBanda> {
    if (banda.autorId === usuarioId) return 'lider';
    const [vinculos, [candidatura]] = await Promise.all([
      db.orm.select({ usuarioId: integrantes.usuarioId, estado: integrantes.estado }).from(integrantes)
        .where(and(eq(integrantes.anuncioId, banda.id), eq(integrantes.usuarioId, usuarioId))),
      db.orm.select({ id: contatos.id }).from(contatos)
        .where(and(eq(contatos.anuncioId, banda.id), eq(contatos.interessadoId, usuarioId))).limit(1)
    ]);
    return papelNaLista(banda, vinculos, usuarioId) ?? (candidatura ? 'candidato' : null);
  }

  return {
    papel,
    papelNaLista,
    pode,

    /** Bandas de que a pessoa é Líder ou Integrante, da mais recente para a mais antiga. O Líder vê também as removidas. */
    async minhasBandas(usuarioId: number): Promise<{ banda: LinhaBanda; papel: 'lider' | 'integrante' }[]> {
      const vinculadas = await db.orm.select({ anuncioId: integrantes.anuncioId }).from(integrantes)
        .where(and(eq(integrantes.usuarioId, usuarioId), eq(integrantes.estado, 'vinculado')));
      const ids = [...new Set(vinculadas.map(v => v.anuncioId))];
      const condicao = ids.length
        ? or(eq(anuncios.autorId, usuarioId), and(inArray(anuncios.id, ids), isNull(anuncios.removidoEm)))
        : eq(anuncios.autorId, usuarioId);
      const linhas = await db.orm.select().from(anuncios).where(condicao).orderBy(desc(anuncios.publicadoEm), desc(anuncios.id));
      return linhas.map(banda => ({ banda, papel: banda.autorId === usuarioId ? 'lider' : 'integrante' }));
    },

    /** Integrantes (Líder e vínculo `vinculado`) de várias Bandas, com os instrumentos de cada um. */
    async integrantes(bandas: { id: number; autorId: number }[]): Promise<Map<number, Integrantes>> {
      const resultado = new Map<number, Integrantes>();
      if (!bandas.length) return resultado;
      const ids = bandas.map(b => b.id);
      const autorIds = [...new Set(bandas.map(b => b.autorId))];
      const [vinculados, lideres] = await Promise.all([
        db.orm.select({ anuncioId: integrantes.anuncioId, usuarioId: integrantes.usuarioId, instrumento: integrantes.instrumento })
          .from(integrantes)
          .where(and(inArray(integrantes.anuncioId, ids), eq(integrantes.estado, 'vinculado')))
          .orderBy(asc(integrantes.ordem), asc(integrantes.id)),
        db.orm.select({ id: usuarios.id, instrumentos: usuarios.instrumentos })
          .from(usuarios).where(inArray(usuarios.id, autorIds))
      ]);
      const instrumentosDoLider = new Map(lideres.map(u => [u.id, json<string[]>(u.instrumentos, []).slice(0, 1)]));
      for (const b of bandas) resultado.set(b.id, new Map([[b.autorId, instrumentosDoLider.get(b.autorId) || []]]));
      for (const v of vinculados) {
        if (!v.usuarioId) continue;
        const mapa = resultado.get(v.anuncioId)!;
        const atual = mapa.get(v.usuarioId) || [];
        if (!atual.includes(v.instrumento)) atual.push(v.instrumento);
        mapa.set(v.usuarioId, atual);
      }
      return resultado;
    },

    /** A Banda, ou 404 se não existe ou foi removida. */
    async carregar(bandaId: number): Promise<LinhaBanda> {
      const banda = await porId(bandaId);
      if (!banda || banda.removidoEm) throw naoEncontrado('Banda não encontrada.');
      return banda;
    },

    /**
     * Garante que a pessoa da sessão pode fazer `acao` na Banda. Lança 404 se a Banda não existe ou foi removida
     * (salvo `incluirRemovida`) e 403 se o papel não permite. Devolve a Banda e o papel, para quem precisar decidir
     * mais alguma coisa sem consultar de novo.
     */
    async exigir(
      ctx: ContextoSessao,
      bandaId: number,
      acao: AcaoNaBanda,
      { criadorId, incluirRemovida = false, naoEncontrada = 'Banda não encontrada.' }: { criadorId?: number; incluirRemovida?: boolean; naoEncontrada?: string } = {}
    ): Promise<{ banda: LinhaBanda; papel: PapelNaBanda }> {
      const banda = await porId(bandaId);
      if (!banda || (banda.removidoEm && !incluirRemovida)) throw naoEncontrado(naoEncontrada);
      const meu = await papel(ctx.usuario.id, banda);
      if (!pode(meu, acao, { usuarioId: ctx.usuario.id, criadorId })) throw proibido(MENSAGENS[acao]);
      return { banda, papel: meu };
    }
  };
}

export type ServicoBanda = ReturnType<typeof criarBanda>;
