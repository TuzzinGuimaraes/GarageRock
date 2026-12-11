// Observabilidade no próprio Postgres: sanitização sem PII, agrupamento por assinatura,
// logs estruturados em JSON, limpeza periódica e formatação para CLI (ADR 0010).
import crypto from 'node:crypto';
import { desc, lt, sql } from 'drizzle-orm';
import { errosApp } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import { FUSO_BRASILIA, formatarDataHoraCurta } from '../../shared/tempo.js';

const DIA = 86_400_000;
const LIMITE_MENSAGEM = 500;
const LIMITE_PILHA = 4000;
const LIMITE_ROTA = 200;

export type OrigemErro = 'servidor' | 'fundo' | 'push' | 'previa' | 'rotina' | 'cliente';
export type RegistroErro = typeof errosApp.$inferSelect;

export interface EventoErro {
  origem: OrigemErro;
  requestId?: string | null;
  rota?: string;
  metodo?: string;
  status?: number | null;
  mensagem?: string;
  pilha?: string;
  erro?: unknown;
  usuarioId?: number | null;
}

/** Remove e-mails, Bearer tokens e pares chave=valor sensíveis antes de gravar ou logar. */
export function sanitizarTexto(bruto: string, limite: number): string {
  const limpo = bruto
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redigido]')
    .replace(/\b(senha|password|token|secret|segredo|cookie|authorization)\s*([:=])\s*[^\s&;,}'"]+/gi, '$1$2[redigido]')
    .replace(/([?&](?:token|senha|code|key|secret|segredo)=)[^&\s]+/gi, '$1[redigido]')
    .trim();
  return limpo.length > limite ? limpo.slice(0, limite) : limpo;
}

/** Remove query string e normaliza IDs numéricos e tokens de convite para agrupar rotas equivalentes. */
export function normalizarRota(rota: string): string {
  const semQuery = rota.split('?')[0] ?? '';
  const normalizada = semQuery
    .replace(/\/(convites|convite-banda|entrar-banda)\/[^/]+/g, '/$1/:token')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .trim();
  return normalizada.slice(0, LIMITE_ROTA);
}

/** Assinatura estável de 24 hex chars para agrupar ocorrências do mesmo erro. */
export function calcularAssinatura({ origem, rota, mensagem }: { origem: OrigemErro; rota: string; mensagem: string }): string {
  const rotaNorm = normalizarRota(rota);
  const msgNorm = sanitizarTexto(mensagem, 160)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':uuid')
    .replace(/\b\d{4,}\b/g, ':n');
  return crypto.createHash('sha256').update(`${origem}|${rotaNorm}|${msgNorm}`).digest('hex').slice(0, 24);
}

function extrairMensagemEPilha(evento: EventoErro): { mensagem: string; pilha: string } {
  const e = evento.erro;
  let mensagem = evento.mensagem ?? '';
  let pilha = evento.pilha ?? '';
  if (e instanceof Error) {
    if (!mensagem) mensagem = e.message || e.name || 'Erro desconhecido';
    if (!pilha && e.stack) pilha = e.stack;
  } else if (e !== undefined && !mensagem) {
    mensagem = typeof e === 'string' ? e : (() => { try { return JSON.stringify(e); } catch { return String(e); } })();
  }
  return {
    mensagem: sanitizarTexto(mensagem || 'Erro sem mensagem', LIMITE_MENSAGEM),
    pilha: sanitizarTexto(pilha, LIMITE_PILHA)
  };
}

/** Formata os erros recentes para leitura no terminal (horário de Brasília, ADR 0003). */
export function formatarListaErros(lista: RegistroErro[]): string {
  if (!lista.length) return 'Nenhum erro registrado.';
  return lista.map(e => {
    const quando = formatarDataHoraCurta(e.ultimoEm, { fuso: FUSO_BRASILIA });
    const alvo = [e.metodo, e.rota].filter(Boolean).join(' ') || '-';
    const cab = `${quando} · [${e.origem}] ${e.ocorrencias}x · ${alvo}${e.status ? ` (${e.status})` : ''} · #${e.assinatura.slice(0, 8)}`;
    const primeiraLinhaPilha = e.pilha.split('\n').slice(0, 2).join(' | ');
    return primeiraLinhaPilha ? `${cab}\n  ${e.mensagem}\n  ${primeiraLinhaPilha}` : `${cab}\n  ${e.mensagem}`;
  }).join('\n\n');
}

export function criarObservabilidade({
  db,
  agora,
  logar = console.error,
  aposRegistrar
}: {
  db: Banco;
  agora: () => number;
  logar?: (...args: unknown[]) => void;
  aposRegistrar?: (registro: RegistroErro) => void;
}) {
  return {
    async registrar(evento: EventoErro): Promise<RegistroErro | null> {
      const t = agora();
      const rota = normalizarRota(evento.rota ?? '');
      const metodo = (evento.metodo ?? '').slice(0, 12).toUpperCase();
      const { mensagem, pilha } = extrairMensagemEPilha(evento);
      const assinatura = calcularAssinatura({ origem: evento.origem, rota, mensagem });
      const requestId = evento.requestId ?? null;
      const status = evento.status ?? null;
      const usuarioId = evento.usuarioId ?? null;

      logar(JSON.stringify({
        nivel: 'erro',
        ts: t,
        requestId,
        origem: evento.origem,
        metodo,
        rota,
        status,
        assinatura,
        mensagem
      }));

      try {
        const [salvo] = await db.orm.insert(errosApp)
          .values({
            assinatura,
            origem: evento.origem,
            requestId,
            rota,
            metodo,
            status,
            mensagem,
            pilha,
            usuarioId,
            ocorrencias: 1,
            primeiroEm: t,
            ultimoEm: t
          })
          .onConflictDoUpdate({
            target: errosApp.assinatura,
            set: {
              ocorrencias: sql`${errosApp.ocorrencias} + 1`,
              ultimoEm: t,
              requestId,
              status,
              mensagem,
              pilha,
              usuarioId: sql`COALESCE(${usuarioId}, ${errosApp.usuarioId})`
            }
          })
          .returning();
        if (salvo && aposRegistrar) aposRegistrar(salvo);
        return salvo ?? null;
      } catch (falhaBanco) {
        logar(JSON.stringify({
          nivel: 'erro',
          ts: t,
          origem: 'observabilidade',
          assinatura,
          mensagem: sanitizarTexto(falhaBanco instanceof Error ? falhaBanco.message : String(falhaBanco), 200)
        }));
        return null;
      }
    },

    async listarRecentes(limite = 20): Promise<RegistroErro[]> {
      return db.orm.select().from(errosApp).orderBy(desc(errosApp.ultimoEm)).limit(limite);
    },

    async limparAntigos(dias = 30): Promise<number> {
      const corte = agora() - dias * DIA;
      const removidos = await db.orm.delete(errosApp)
        .where(lt(errosApp.ultimoEm, corte))
        .returning({ id: errosApp.id });
      return removidos.length;
    }
  };
}

export type ServicoObservabilidade = ReturnType<typeof criarObservabilidade>;
