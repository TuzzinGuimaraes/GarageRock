// Módulo Banda: quem é Líder, Integrante ou Candidato de uma Banda e o que cada papel pode fazer (ADR 0002).
// No piloto a Banda é a linha de `anuncios` (ADR 0001): o Líder é `autor_id` e o Integrante é o Líder mais
// `integrantes.estado = 'vinculado'`. Só este arquivo conhece essas tabelas para decidir papel; trocar a tabela
// da Banda depois é uma mudança interna daqui.
import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { anuncios, bloqueios, contatos, integrantes, usuarios, vagas } from '../db/schema.js';
import { json } from './comum.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { ServicoAvisos } from './avisos.js';
import { conflito, ErroHttp, naoEncontrado, proibido, recusar } from '../erros.js';
import type { RespostaTransferirLideranca } from '../../shared/tipos.js';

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

export function criarBanda({
  db,
  agora = Date.now,
  avisos: servicoAvisos
}: {
  db: Banco;
  agora?: () => number;
  avisos?: ServicoAvisos;
}) {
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
    },

    /**
     * Transfere a liderança da Banda (`anuncios.autor_id`) para um Integrante vinculado ativo em uma transação atômica.
     * Usada tanto pelo Líder no app quanto pelo Gestor da Escola no `/escola` (ADR 0001, ADR 0002, ADR 0011).
     */
    async transferirLideranca(
      bandaId: number,
      novoLiderId: number,
      opcoes: { atorId: number; escolaNome?: string; verificarBloqueio?: boolean }
    ): Promise<RespostaTransferirLideranca> {
      return db.transacao(async tx => {
        const [banda] = await tx.select().from(anuncios)
          .where(and(eq(anuncios.id, bandaId), isNull(anuncios.removidoEm)))
          .for('update');
        if (!banda) throw naoEncontrado('Banda não encontrada.');

        const liderAnteriorId = banda.autorId;
        if (novoLiderId === liderAnteriorId) throw recusar('Esta conta já é líder da banda.');

        const vinculos = await tx.select().from(integrantes)
          .where(and(eq(integrantes.anuncioId, banda.id), eq(integrantes.estado, 'vinculado')));
        if (!vinculos.some(v => v.usuarioId === novoLiderId)) {
          throw recusar('Escolha um integrante com conta vinculada nesta banda.');
        }

        const contasEnvolvidas = await tx.select({
          id: usuarios.id,
          nome: usuarios.nome,
          faixaEtaria: usuarios.faixaEtaria,
          suspensoEm: usuarios.suspensoEm,
          instrumentos: usuarios.instrumentos
        }).from(usuarios).where(inArray(usuarios.id, [novoLiderId, liderAnteriorId]));
        const novoLider = contasEnvolvidas.find(u => u.id === novoLiderId);
        const liderAnterior = contasEnvolvidas.find(u => u.id === liderAnteriorId);
        if (!novoLider || novoLider.suspensoEm) throw recusar('A conta escolhida não está disponível.');

        if (opcoes.verificarBloqueio) {
          const [bloq] = await tx.select({ bloqueadorId: bloqueios.bloqueadorId }).from(bloqueios).where(or(
            and(eq(bloqueios.bloqueadorId, liderAnteriorId), eq(bloqueios.bloqueadoId, novoLiderId)),
            and(eq(bloqueios.bloqueadorId, novoLiderId), eq(bloqueios.bloqueadoId, liderAnteriorId))
          )).limit(1);
          if (bloq) throw proibido('Não é possível transferir a liderança para esta conta.');
        }

        // Contas juvenis (-18, ADR 0011) só podem liderar Bandas fechadas, sem vagas abertas nem candidaturas.
        if (novoLider.faixaEtaria === 'menor') {
          const [[vagaAberta], [contatoExistente]] = await Promise.all([
            tx.select({ id: vagas.id }).from(vagas)
              .where(and(eq(vagas.anuncioId, banda.id), eq(vagas.aberta, 1)))
              .limit(1),
            tx.select({ id: contatos.id }).from(contatos)
              .where(eq(contatos.anuncioId, banda.id))
              .limit(1)
          ]);
          if (banda.formacaoAberta === 1 || vagaAberta || contatoExistente) {
            throw new ErroHttp(
              403,
              'Contas juvenis (-18) só podem liderar bandas fechadas, fora do Mural público.',
              'conta-juvenil-restrita'
            );
          }
        }

        const t = agora();
        const atualizadas = await tx.update(anuncios)
          .set({ autorId: novoLiderId, atualizadoEm: t })
          .where(and(eq(anuncios.id, banda.id), eq(anuncios.autorId, liderAnteriorId)))
          .returning({ id: anuncios.id });
        if (atualizadas.length !== 1) throw conflito('A liderança desta banda acabou de ser alterada.');

        // Novo Líder sai de `integrantes` (evita duplicidade); antigo Líder passa a Integrante vinculado.
        await tx.delete(integrantes).where(and(eq(integrantes.anuncioId, banda.id), eq(integrantes.usuarioId, novoLiderId)));
        if (!vinculos.some(v => v.usuarioId === liderAnteriorId)) {
          const instAnterior = json<string[]>(liderAnterior?.instrumentos ?? '[]', [])[0] || 'Outro';
          await tx.insert(integrantes).values({
            anuncioId: banda.id,
            instrumento: instAnterior,
            nome: liderAnterior?.nome || 'Integrante',
            usuarioId: liderAnteriorId,
            estado: 'vinculado',
            papel: 'integrante',
            aparecer: 1,
            ordem: 0
          });
        }

        // Se o novo Líder tinha candidatura/contato anterior na própria banda, encerra o auto-contato.
        await tx.update(contatos)
          .set({ encerradoPor: novoLiderId, encerradoEm: t })
          .where(and(
            eq(contatos.anuncioId, banda.id),
            eq(contatos.interessadoId, novoLiderId),
            isNull(contatos.encerradoEm)
          ));

        if (servicoAvisos) {
          const destinatarios = new Set<number>([novoLiderId, liderAnteriorId]);
          for (const v of vinculos) {
            if (v.usuarioId) destinatarios.add(v.usuarioId);
          }
          destinatarios.delete(opcoes.atorId);
          if (destinatarios.size) {
            await servicoAvisos.emitir([...destinatarios].map(para => ({
              evento: 'lideranca-transferida' as const,
              para,
              de: opcoes.atorId,
              anuncioId: banda.id,
              novoLiderNome: novoLider.nome,
              souNovoLider: para === novoLiderId,
              ...(opcoes.escolaNome ? { escolaNome: opcoes.escolaNome } : {})
            })));
          }
        }

        return { ok: true, novoLider: { id: novoLider.id, nome: novoLider.nome } };
      });
    }
  };
}

export type ServicoBanda = ReturnType<typeof criarBanda>;
