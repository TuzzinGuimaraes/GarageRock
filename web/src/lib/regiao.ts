// Região na tela: lista em ordem alfabética e a Região que o visitante escolheu, guardada só neste aparelho (ADR 0005).
import { REGIOES, type Regiao } from '@shared/catalogo';

const CHAVE_REGIAO_VISITANTE = 'bandify_regiao_visitante';

export const REGIOES_ALFABETICAS: Regiao[] = [...REGIOES].sort((a, b) => a.localeCompare(b, 'pt-BR'));

const semAcento = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function buscarRegioes(termo: string): Regiao[] {
  const t = semAcento(termo.trim());
  return t ? REGIOES_ALFABETICAS.filter(r => semAcento(r).includes(t)) : REGIOES_ALFABETICAS;
}

export function regiaoDoVisitante(): Regiao | '' {
  try {
    const v = localStorage.getItem(CHAVE_REGIAO_VISITANTE);
    return REGIOES.find(r => r === v) ?? '';
  } catch { return ''; }
}

export function guardarRegiaoDoVisitante(regiao: Regiao | ''): void {
  try {
    if (regiao) localStorage.setItem(CHAVE_REGIAO_VISITANTE, regiao);
    else localStorage.removeItem(CHAVE_REGIAO_VISITANTE);
  } catch { /* sem armazenamento: a escolha vale só até recarregar */ }
}
