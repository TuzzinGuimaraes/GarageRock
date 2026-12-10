// Para onde a intenção leva depois do cadastro (ticket 10) e a marca de "agora não" deste aparelho.
import type { Intencao } from '@shared/catalogo';

const CHAVE_ADIADA = 'gr_intencao_adiada';

export function destinoDaIntencao(intencao: Intencao): string {
  if (intencao === 'achar') return '/mural';
  if (intencao === 'completar') return '/publicar';
  return '/publicar?modo=fechada';
}

export function intencaoAdiada(): boolean {
  try { return localStorage.getItem(CHAVE_ADIADA) === '1'; } catch { return false; }
}

export function adiarIntencao(): void {
  try { localStorage.setItem(CHAVE_ADIADA, '1'); } catch { /* sem armazenamento: a pergunta volta, sem prejuízo */ }
}
