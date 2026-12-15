// Operação global do painel /admin: visão geral, suporte a contas e saúde do sistema (erros_app).
import { and, desc, eq, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { denuncias, escolas, escolaVinculos, usuarios } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import { VALIDADE_SENHA_TEMPORARIA, type ContextoSessao, type ServicoContas } from './contas.js';
import type { ServicoObservabilidade } from './observabilidade.js';
import { exigirAdmin } from './comum.js';
import { numerosDaSemana } from './metricas.js';
import { naoEncontrado, proibido, validar, validarId } from '../erros.js';
import {
  adminContasQuerySchema,
  adminErrosQuerySchema,
  adminVisaoGeralQuerySchema,
  ORIGENS_ERRO
} from '../../shared/schemas.js';
import type {
  ContaAdmin,
  ErroAppAdmin,
  OrigemErro,
  RespostaContasAdmin,
  RespostaSenhaTemporariaAdmin,
  VisaoGeralAdmin
} from '../../shared/tipos.js';

function escaparLike(termo: string): string {
  return termo.replace(/[\\%_]/g, c => `\\${c}`);
}

export function criarAdmin({
  db,
  agora,
  contas,
  observabilidade
}: {
  db: Banco;
  agora: () => number;
  contas: ServicoContas;
  observabilidade: ServicoObservabilidade;
}) {
  return {
    async visaoGeral(ctx: ContextoSessao, semanasRaw?: string): Promise<VisaoGeralAdmin> {
      exigirAdmin(ctx);
      const { semanas } = validar(adminVisaoGeralQuerySchema, { semanas: semanasRaw });

      const [listaSemanas, [resumoUsuarios], [resumoEscolas], [resumoAlunos], [resumoDenuncias], erros24h] = await Promise.all([
        numerosDaSemana(db, agora(), semanas),
        db.orm.select({
          total: sql<number>`COUNT(*)::int`,
          adultos: sql<number>`COUNT(*) FILTER (WHERE ${usuarios.faixaEtaria} <> 'menor')::int`,
          menores: sql<number>`COUNT(*) FILTER (WHERE ${usuarios.faixaEtaria} = 'menor')::int`,
          suspensos: sql<number>`COUNT(*) FILTER (WHERE ${usuarios.suspensoEm} IS NOT NULL)::int`
        }).from(usuarios),
        db.orm.select({
          total: sql<number>`COUNT(*)::int`,
          ativas: sql<number>`COUNT(*) FILTER (WHERE ${escolas.ativa} = 1)::int`
        }).from(escolas),
        db.orm.select({
          alunosVinculados: sql<number>`COUNT(DISTINCT ${escolaVinculos.usuarioId})::int`
        })
          .from(escolaVinculos)
          .innerJoin(escolas, eq(escolas.id, escolaVinculos.escolaId))
          .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
          .where(and(
            eq(escolaVinculos.papel, 'aluno'),
            isNull(escolaVinculos.removidoEm),
            eq(escolas.ativa, 1),
            isNull(usuarios.suspensoEm)
          )),
        db.orm.select({
          abertas: sql<number>`COUNT(*)::int`
        }).from(denuncias).where(eq(denuncias.estado, 'aberta')),
        observabilidade.resumoUltimas24h()
      ]);

      return {
        usuarios: {
          total: resumoUsuarios?.total ?? 0,
          adultos: resumoUsuarios?.adultos ?? 0,
          menores: resumoUsuarios?.menores ?? 0,
          suspensos: resumoUsuarios?.suspensos ?? 0
        },
        escolas: {
          ativas: resumoEscolas?.ativas ?? 0,
          total: resumoEscolas?.total ?? 0,
          alunosVinculados: resumoAlunos?.alunosVinculados ?? 0
        },
        denunciasAbertas: resumoDenuncias?.abertas ?? 0,
        erros24h,
        semanas: listaSemanas
      };
    },

    async listarContas(
      ctx: ContextoSessao,
      opcoes: { q?: string; filtro?: string; limite?: string; offset?: string } = {}
    ): Promise<RespostaContasAdmin> {
      exigirAdmin(ctx);
      const { q: busca, filtro, limite, offset } = validar(adminContasQuerySchema, opcoes);

      const conds: SQL[] = [];
      if (busca) {
        const padrao = `%${escaparLike(busca)}%`;
        conds.push(or(ilike(usuarios.nome, padrao), ilike(usuarios.email, padrao))!);
      }
      if (filtro === 'admins') conds.push(eq(usuarios.papel, 'admin'));
      else if (filtro === 'suspensas') conds.push(isNotNull(usuarios.suspensoEm));
      else if (filtro === 'menores') conds.push(eq(usuarios.faixaEtaria, 'menor'));

      const where = conds.length ? and(...conds) : undefined;

      const [[contagem], linhas] = await Promise.all([
        db.orm.select({ total: sql<number>`COUNT(*)::int` }).from(usuarios).where(where),
        db.orm.select({
          id: usuarios.id,
          nome: usuarios.nome,
          email: usuarios.email,
          papel: usuarios.papel,
          faixaEtaria: usuarios.faixaEtaria,
          suspensoEm: usuarios.suspensoEm,
          criadoEm: usuarios.criadoEm
        })
          .from(usuarios)
          .where(where)
          .orderBy(desc(usuarios.criadoEm), desc(usuarios.id))
          .limit(limite)
          .offset(offset)
      ]);

      const ids = linhas.map(u => u.id);
      const escolasPorUsuario = new Map<number, ContaAdmin['escolas']>();
      if (ids.length) {
        const vinculos = await db.orm.select({
          usuarioId: escolaVinculos.usuarioId,
          escolaId: escolas.id,
          escolaNome: escolas.nome,
          papel: escolaVinculos.papel
        })
          .from(escolaVinculos)
          .innerJoin(escolas, eq(escolas.id, escolaVinculos.escolaId))
          .where(and(inArray(escolaVinculos.usuarioId, ids), isNull(escolaVinculos.removidoEm)));

        for (const v of vinculos) {
          const lista = escolasPorUsuario.get(v.usuarioId) ?? [];
          lista.push({
            id: v.escolaId,
            nome: v.escolaNome,
            papel: v.papel === 'gestor' ? 'gestor' : 'aluno'
          });
          escolasPorUsuario.set(v.usuarioId, lista);
        }
      }

      const total = contagem?.total ?? 0;
      const listaContas: ContaAdmin[] = linhas.map(u => ({
        id: u.id,
        nome: u.nome,
        email: u.email,
        papel: u.papel === 'admin' ? 'admin' : 'usuario',
        faixaEtaria: u.faixaEtaria === 'menor' ? 'menor' : 'adulto',
        suspensa: Boolean(u.suspensoEm),
        suspensoEm: u.suspensoEm ?? null,
        criadoEm: u.criadoEm,
        escolas: escolasPorUsuario.get(u.id) ?? []
      }));

      return {
        contas: listaContas,
        total,
        temMais: offset + listaContas.length < total
      };
    },

    async gerarSenhaTemporaria(ctx: ContextoSessao, usuarioId: unknown): Promise<RespostaSenhaTemporariaAdmin> {
      exigirAdmin(ctx);
      const id = validarId(usuarioId, 'Conta');
      if (id === ctx.usuario.id) {
        throw proibido('Não é possível gerar Senha temporária para a própria conta em uso.');
      }
      const senhaTemporaria = await contas.gerarSenhaTemporariaPorId(id);
      return { senhaTemporaria, expiraEm: agora() + VALIDADE_SENHA_TEMPORARIA };
    },

    async listarErros(
      ctx: ContextoSessao,
      opcoes: { origem?: string; limite?: string } = {}
    ): Promise<ErroAppAdmin[]> {
      exigirAdmin(ctx);
      const { origem, limite } = validar(adminErrosQuerySchema, opcoes);
      const linhas = await observabilidade.listarRecentes(limite, origem);
      return linhas.map(e => ({
        id: e.id,
        assinatura: e.assinatura,
        origem: ((ORIGENS_ERRO as readonly string[]).includes(e.origem) ? e.origem : 'servidor') as OrigemErro,
        requestId: e.requestId ?? null,
        rota: e.rota,
        metodo: e.metodo,
        status: e.status ?? null,
        mensagem: e.mensagem,
        pilha: e.pilha,
        ocorrencias: e.ocorrencias,
        primeiroEm: e.primeiroEm,
        ultimoEm: e.ultimoEm
      }));
    },

    async descartarErro(ctx: ContextoSessao, idRaw: unknown): Promise<void> {
      exigirAdmin(ctx);
      const id = validarId(idRaw, 'Erro');
      const removido = await observabilidade.descartar(id);
      if (!removido) throw naoEncontrado('Erro não encontrado.');
    }
  };
}

export type ServicoAdmin = ReturnType<typeof criarAdmin>;
