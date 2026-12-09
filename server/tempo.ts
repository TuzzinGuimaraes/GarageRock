// Textos de data gerados no servidor (avisos e push). O servidor roda em UTC na Vercel,
// então a hora mostrada precisa de fuso explícito; a PWA formata no fuso do aparelho.
export const FUSO = 'America/Sao_Paulo';

const formatoCurto = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

/** "05/12 às 19:00" no fuso de Brasília. */
export function formatarDataCurta(ms: number): string {
  const p = Object.fromEntries(formatoCurto.formatToParts(ms).map(x => [x.type, x.value]));
  return `${p.day}/${p.month} às ${p.hour}:${p.minute}`;
}
