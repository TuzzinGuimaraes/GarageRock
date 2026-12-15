// Observabilidade no próprio Postgres: sanitização sem PII, agrupamento por assinatura,
// logs estruturados em JSON, limpeza periódica e formatação para CLI (ADR 0010).
import crypto from 'node:crypto';
import { and, desc, eq, gte, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { errosApp } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import { FUSO_BRASILIA, formatarDataHoraCurta } from '../../shared/tempo.js';
import { LIMITE_ERRO_MENSAGEM, LIMITE_ERRO_PILHA, LIMITE_ERRO_ROTA } from '../../shared/schemas.js';
import type { OrigemErro } from '../../shared/tipos.js';

const DIA = 86_400_000;
export const COOLDOWN_ALERTA_MS = 15 * 60_000;
const TIMEOUT_ALERTA_MS = 5_000;

export type { OrigemErro };
export type RegistroErro = typeof errosApp.$inferSelect;

export interface EnvioAlerta {
  url: string;
  headers: Record<string, string>;
  corpo: string;
}

export type EnviadorAlerta = (envio: EnvioAlerta) => Promise<void>;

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

/** Remove e-mails, Bearer tokens e pares chave=valor (inclusive em JSON com aspas) antes de gravar ou logar. */
export function sanitizarTexto(bruto: string, limite: number): string {
  const limpo = bruto
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redigido]')
    .replace(/(["']?(?:senha|password|token|secret|segredo|cookie|authorization)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&;,}'"]+)/gi, '$1[redigido]')
    .replace(/([?&](?:token|senha|code|key|secret|segredo)=)[^&\s]+/gi, '$1[redigido]')
    .trim();
  return limpo.length > limite ? limpo.slice(0, limite) : limpo;
}

/** Remove query string e normaliza IDs numéricos e tokens de convite para agrupar rotas equivalentes. */
export function normalizarRota(rota: string): string {
  const semQuery = rota.split('?')[0] ?? '';
  const normalizada = semQuery
    .replace(/\/(convite|convites|convite-banda|entrar-banda)\/[^/]+/g, '/$1/:token')
    .replace(/\/\d+(?=\/|$)/g, '/:id')
    .trim();
  return normalizada.slice(0, LIMITE_ERRO_ROTA);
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
    mensagem: sanitizarTexto(mensagem || 'Erro sem mensagem', LIMITE_ERRO_MENSAGEM),
    pilha: sanitizarTexto(pilha, LIMITE_ERRO_PILHA)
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

/** Monta o payload HTTP de alerta conforme o destino (Discord, ntfy.sh ou webhook JSON genérico). */
export function montarEnvioAlerta(url: string, registro: RegistroErro): EnvioAlerta {
  const quando = formatarDataHoraCurta(registro.ultimoEm, { fuso: FUSO_BRASILIA });
  const alvo = [registro.metodo, registro.rota].filter(Boolean).join(' ') || '-';
  const resumo = [
    `[${registro.origem}] ${alvo}${registro.status ? ` (${registro.status})` : ''} · ${registro.ocorrencias}x · ${quando}`,
    registro.mensagem,
    registro.requestId ? `req=${registro.requestId} · #${registro.assinatura.slice(0, 8)}` : `#${registro.assinatura.slice(0, 8)}`
  ].join('\n');

  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { /* URL inválida cai no genérico */ }

  if (host === 'discord.com' || host.endsWith('.discord.com') || host === 'discordapp.com' || host.endsWith('.discordapp.com')) {
    return {
      url,
      headers: { 'content-type': 'application/json' },
      corpo: JSON.stringify({ content: `**Garage Rock** · ${resumo}`.slice(0, 1800) })
    };
  }
  if (host === 'ntfy.sh' || host.endsWith('.ntfy.sh')) {
    return {
      url,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        Title: `Garage Rock · [${registro.origem}]`,
        Priority: 'high'
      },
      corpo: resumo
    };
  }
  return {
    url,
    headers: { 'content-type': 'application/json' },
    corpo: JSON.stringify({
      app: 'garage-rock',
      origem: registro.origem,
      assinatura: registro.assinatura,
      rota: registro.rota,
      metodo: registro.metodo,
      status: registro.status,
      ocorrencias: registro.ocorrencias,
      requestId: registro.requestId,
      mensagem: registro.mensagem,
      quando
    })
  };
}

async function enviarHttpPadrao(envio: EnvioAlerta): Promise<void> {
  const r = await fetch(envio.url, {
    method: 'POST',
    headers: envio.headers,
    body: envio.corpo,
    signal: AbortSignal.timeout(TIMEOUT_ALERTA_MS)
  });
  if (!r.ok) throw new Error(`webhook respondeu ${r.status}`);
}

export function criarObservabilidade({
  db,
  agora,
  logar = console.error,
  alertaWebhookUrl = '',
  enviarAlerta = enviarHttpPadrao,
  aoFundo = p => { void p; }
}: {
  db: Banco;
  agora: () => number;
  logar?: (...args: unknown[]) => void;
  alertaWebhookUrl?: string;
  enviarAlerta?: EnviadorAlerta;
  aoFundo?: (p: Promise<unknown>) => void;
}) {
  async function dispararSeElegivel(registro: RegistroErro, t: number): Promise<void> {
    if (!alertaWebhookUrl) return;
    const limite = t - COOLDOWN_ALERTA_MS;
    const [reservado] = await db.orm.update(errosApp)
      .set({ ultimoAlertaEm: t })
      .where(and(
        eq(errosApp.assinatura, registro.assinatura),
        or(isNull(errosApp.ultimoAlertaEm), lte(errosApp.ultimoAlertaEm, limite))
      ))
      .returning({ id: errosApp.id });
    if (!reservado) return;
    const envio = montarEnvioAlerta(alertaWebhookUrl, registro);
    aoFundo(
      enviarAlerta(envio).catch(e => {
        logar(JSON.stringify({
          nivel: 'erro',
          ts: agora(),
          origem: 'alerta',
          assinatura: registro.assinatura,
          mensagem: sanitizarTexto(e instanceof Error ? e.message : String(e), 200)
        }));
      })
    );
  }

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
        if (salvo) await dispararSeElegivel(salvo, t);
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

    async listarRecentes(limite = 20, origem?: OrigemErro): Promise<RegistroErro[]> {
      const consulta = db.orm.select().from(errosApp);
      const filtrada = origem ? consulta.where(eq(errosApp.origem, origem)) : consulta;
      return filtrada.orderBy(desc(errosApp.ultimoEm), desc(errosApp.id)).limit(limite);
    },

    async resumoUltimas24h(): Promise<{ ocorrencias: number; assinaturas: number }> {
      const corte = agora() - DIA;
      const [linha] = await db.orm
        .select({
          ocorrencias: sql<number>`COALESCE(SUM(${errosApp.ocorrencias}), 0)::int`,
          assinaturas: sql<number>`COUNT(*)::int`
        })
        .from(errosApp)
        .where(gte(errosApp.ultimoEm, corte));
      return {
        ocorrencias: linha?.ocorrencias ?? 0,
        assinaturas: linha?.assinaturas ?? 0
      };
    },

    async descartar(id: number): Promise<boolean> {
      const removidos = await db.orm
        .delete(errosApp)
        .where(eq(errosApp.id, id))
        .returning({ id: errosApp.id });
      return removidos.length === 1;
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
