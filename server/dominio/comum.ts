// Ajudas pequenas que vários módulos do servidor usam: ler o JSON das colunas de texto, agrupar linhas, juntar nomes e checar Admin.
import { TURNOS_DISPONIBILIDADE, type TurnoDisponibilidade } from '../../shared/catalogo.js';
import { proibido } from '../erros.js';
import type { ContextoSessao } from './contas.js';

/** Garante que a sessão pertence a um Admin (papel === 'admin'). */
export function exigirAdmin(ctx: ContextoSessao | null, mensagem = 'Área restrita à equipe do Garage Rock.'): void {
  if (ctx?.usuario?.papel !== 'admin') throw proibido(mensagem);
}

/** O JSON que o app grava numa coluna de texto, ou `padrao` se não der para ler. */
export const json = <T>(s: string, padrao: T): T => {
  try { return JSON.parse(s) as T; } catch { return padrao; }
};

/** Lê os turnos de Disponibilidade gravados em JSON, mantendo só valores válidos do catálogo. */
export const parsearDisponibilidade = (s: string): TurnoDisponibilidade[] =>
  json<string[]>(s, []).filter((t): t is TurnoDisponibilidade => (TURNOS_DISPONIBILIDADE as readonly string[]).includes(t));

/** As linhas agrupadas pelo valor de uma coluna, na ordem em que vieram. */
export function agruparPor<T, K extends keyof T>(linhas: T[], chave: K): Map<T[K], T[]> {
  const mapa = new Map<T[K], T[]>();
  for (const x of linhas) {
    let lista = mapa.get(x[chave]);
    if (!lista) { lista = []; mapa.set(x[chave], lista); }
    lista.push(x);
  }
  return mapa;
}

/** "Voz", "Voz e Bateria", "Voz, Bateria e Baixo". */
export const juntar = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] || '') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);
