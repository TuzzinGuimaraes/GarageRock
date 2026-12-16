// Controle de limite de tentativas no Postgres com janelas variáveis por ação (ADR 0010).
import { and, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import { tentativas } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import { ErroHttp } from '../erros.js';

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

export type AcaoLimite =
  | 'cadastro'
  | 'entrar'
  | 'entrarIp'
  | 'senhaNova'
  | 'mensagem'
  | 'denuncia'
  | 'publicarAnuncio'
  | 'candidatura'
  | 'gerarConvite'
  | 'ensaio'
  | 'foto'
  | 'erroCliente'
  | 'previaImagem'
  | 'verConvite'
  | 'rotinaInvalida'
  | 'encerrarSessoes'
  | 'senhaTemporariaEscola'
  | 'criarAlunoEscola'
  | 'importarAlunosLote'
  | 'criarBandaEscola'
  | 'repertorio'
  | 'transferirLideranca';

export type LimitesPersonalizados = Partial<Record<AcaoLimite, number>>;

export interface RegraLimite {
  max: number;
  janelaMs: number;
}

export const REGRAS_LIMITE: Record<AcaoLimite, RegraLimite> = {
  cadastro: { max: 20, janelaMs: 15 * MIN },
  entrar: { max: 10, janelaMs: 15 * MIN },
  entrarIp: { max: 40, janelaMs: 15 * MIN },
  senhaNova: { max: 10, janelaMs: 15 * MIN },
  mensagem: { max: 30, janelaMs: 1 * MIN },
  denuncia: { max: 5, janelaMs: 1 * HORA },
  publicarAnuncio: { max: 5, janelaMs: 1 * HORA },
  candidatura: { max: 20, janelaMs: 15 * MIN },
  gerarConvite: { max: 15, janelaMs: 15 * MIN },
  ensaio: { max: 30, janelaMs: 15 * MIN },
  foto: { max: 10, janelaMs: 1 * HORA },
  erroCliente: { max: 20, janelaMs: 15 * MIN },
  previaImagem: { max: 30, janelaMs: 15 * MIN },
  verConvite: { max: 30, janelaMs: 15 * MIN },
  rotinaInvalida: { max: 10, janelaMs: 15 * MIN },
  encerrarSessoes: { max: 10, janelaMs: 15 * MIN },
  senhaTemporariaEscola: { max: 20, janelaMs: 1 * HORA },
  criarAlunoEscola: { max: 30, janelaMs: 1 * HORA },
  importarAlunosLote: { max: 10, janelaMs: 1 * HORA },
  criarBandaEscola: { max: 30, janelaMs: 1 * HORA },
  repertorio: { max: 60, janelaMs: 15 * MIN },
  transferirLideranca: { max: 10, janelaMs: 15 * MIN }
};

/** Calcula quantos segundos faltam até a janela expirar (mínimo 1 s) para o cabeçalho Retry-After. */
export function calcularRetryAfterSeg(expiraEm: number, agora: number): number {
  return Math.max(1, Math.ceil((expiraEm - agora) / 1000));
}

function trechoEspera(retryAfterSeg: number): string {
  const minutos = Math.max(1, Math.ceil(retryAfterSeg / 60));
  if (minutos <= 1) return 'cerca de 1 minuto';
  if (minutos < 60) return `cerca de ${minutos} minutos`;
  return 'cerca de 1 hora';
}

const PREFIXO_ACAO: Partial<Record<AcaoLimite, string>> = {
  mensagem: 'Você enviou muitas mensagens em pouco tempo.',
  foto: 'Você trocou a foto muitas vezes seguidas.',
  denuncia: 'Você enviou muitas denúncias em pouco tempo.',
  publicarAnuncio: 'Você publicou muitas bandas em pouco tempo.',
  ensaio: 'Muitas alterações de ensaio em pouco tempo.',
  encerrarSessoes: 'Muitas solicitações para encerrar sessões em pouco tempo.',
  senhaTemporariaEscola: 'Muitas senhas temporárias geradas pela escola em pouco tempo.',
  criarAlunoEscola: 'Muitos cadastros de alunos em pouco tempo.',
  importarAlunosLote: 'Muitas importações em lote em pouco tempo.',
  criarBandaEscola: 'Muitas bandas criadas pela escola em pouco tempo.',
  repertorio: 'Muitas alterações no repertório em pouco tempo.',
  transferirLideranca: 'Muitas transferências de liderança em pouco tempo.'
};

/** Mensagem amigável de 429 indicando espera aproximada sem revelar a cota exata. */
export function formatarMensagemLimite(retryAfterSeg: number, acao: AcaoLimite): string {
  const inicio = PREFIXO_ACAO[acao] ?? 'Muitas tentativas em pouco tempo.';
  return `${inicio} Espere ${trechoEspera(retryAfterSeg)} e tente de novo.`;
}

export function criarLimites({
  db,
  agora,
  maximos = {}
}: {
  db: Banco;
  agora: () => number;
  maximos?: LimitesPersonalizados;
}) {
  const condicaoExpirada = (t: number) =>
    or(
      and(isNotNull(tentativas.expiraEm), lte(tentativas.expiraEm, t)),
      and(isNull(tentativas.expiraEm), lte(tentativas.inicio, t - DIA))
    );

  return {
    async exigir(acao: AcaoLimite, identificador: string | number): Promise<void> {
      const regra = REGRAS_LIMITE[acao];
      const max = maximos[acao] ?? regra.max;
      const janelaMs = regra.janelaMs;
      const t = agora();
      const expiraNovo = t + janelaMs;
      const chave = `${acao}:${identificador}`;

      const [r] = await db.orm.insert(tentativas)
        .values({ chave, inicio: t, n: 1, expiraEm: expiraNovo })
        .onConflictDoUpdate({
          target: tentativas.chave,
          set: {
            n: sql`CASE WHEN COALESCE(${tentativas.expiraEm}, ${tentativas.inicio} + ${janelaMs}) <= ${t} THEN 1 ELSE ${tentativas.n} + 1 END`,
            inicio: sql`CASE WHEN COALESCE(${tentativas.expiraEm}, ${tentativas.inicio} + ${janelaMs}) <= ${t} THEN ${t} ELSE ${tentativas.inicio} END`,
            expiraEm: sql`CASE WHEN COALESCE(${tentativas.expiraEm}, ${tentativas.inicio} + ${janelaMs}) <= ${t} THEN ${expiraNovo} ELSE COALESCE(${tentativas.expiraEm}, ${tentativas.inicio} + ${janelaMs}) END`
          }
        })
        .returning({ n: tentativas.n, inicio: tentativas.inicio, expiraEm: tentativas.expiraEm });

      if (Math.random() < 0.01) {
        await db.orm.delete(tentativas).where(condicaoExpirada(t));
      }

      if (r.n > max) {
        const expira = r.expiraEm ?? (r.inicio + janelaMs);
        const retryAfterSeg = calcularRetryAfterSeg(expira, t);
        throw new ErroHttp(429, formatarMensagemLimite(retryAfterSeg, acao), 'limite', retryAfterSeg);
      }
    },

    async limparExpiradas(): Promise<number> {
      const removidas = await db.orm.delete(tentativas)
        .where(condicaoExpirada(agora()))
        .returning({ chave: tentativas.chave });
      return removidas.length;
    }
  };
}

export type ServicoLimites = ReturnType<typeof criarLimites>;
