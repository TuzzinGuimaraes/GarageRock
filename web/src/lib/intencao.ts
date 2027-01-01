// Para onde a intenção leva depois do cadastro (ticket 10) e a marca de "Agora não", de cada conta neste aparelho.
import type { Intencao } from '@shared/catalogo';

const chaveAdiada = (usuarioId: number) => `bandify_intencao_adiada:${usuarioId}`;

export function destinoDaIntencao(intencao: Intencao): string {
  if (intencao === 'achar') return '/mural';
  if (intencao === 'completar') return '/publicar';
  return '/publicar?modo=fechada';
}

export function intencaoAdiada(usuarioId: number): boolean {
  try { return localStorage.getItem(chaveAdiada(usuarioId)) === '1'; } catch { return false; }
}

export function adiarIntencao(usuarioId: number): void {
  try { localStorage.setItem(chaveAdiada(usuarioId), '1'); } catch { /* sem armazenamento: a pergunta volta, sem prejuízo */ }
}
