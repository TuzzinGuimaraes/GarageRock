// Formatação e aritmética de tempo única para servidor e cliente (ADR 0003).
// O servidor passa sempre FUSO_BRASILIA (as funções da Vercel rodam em UTC); o cliente omite
// o fuso e usa o do aparelho. Nada aqui lê getHours/getDate: tudo passa por Intl.DateTimeFormat.

export const FUSO_BRASILIA = 'America/Sao_Paulo';

export type OpcoesTempo = {
  /** Fuso IANA. Omitido, vale o fuso do aparelho. */
  fuso?: string;
};

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

/** Quanto tempo depois do início um Ensaio ainda aceita resposta (2 h). */
export const JANELA_RESPOSTA_MS = 2 * HORA;

export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const INDICE_DIA_SEMANA: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

type Partes = { ano: number; mes: number; dia: number; hora: number; minuto: number; diaSemana: number };

const formatadores = new Map<string, Intl.DateTimeFormat>();

function formatador(fuso: string | undefined): Intl.DateTimeFormat {
  const chave = fuso ?? '';
  let f = formatadores.get(chave);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      ...(fuso ? { timeZone: fuso } : {}),
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
      hourCycle: 'h23'
    });
    formatadores.set(chave, f);
  }
  return f;
}

/** Ano, mês (1 a 12), dia, hora, minuto e dia da semana (0 = domingo) de um instante no fuso. */
export function partesDoInstante(ms: number, { fuso }: OpcoesTempo = {}): Partes {
  const p: Record<string, string> = {};
  for (const x of formatador(fuso).formatToParts(ms)) p[x.type] = x.value;
  return {
    ano: Number(p.year),
    mes: Number(p.month),
    dia: Number(p.day),
    hora: Number(p.hour) % 24,
    minuto: Number(p.minute),
    diaSemana: INDICE_DIA_SEMANA[p.weekday] ?? 0
  };
}

const dois = (n: number) => String(n).padStart(2, '0');

/** "12/12" */
export function formatarDataCurta(ms: number, op: OpcoesTempo = {}): string {
  const p = partesDoInstante(ms, op);
  return `${dois(p.dia)}/${dois(p.mes)}`;
}

/** "12/12/2026" */
export function formatarDataCompleta(ms: number, op: OpcoesTempo = {}): string {
  const p = partesDoInstante(ms, op);
  return `${dois(p.dia)}/${dois(p.mes)}/${p.ano}`;
}

/** "Sáb, 12 dez" */
export function formatarDiaDaSemana(ms: number, op: OpcoesTempo = {}): string {
  const p = partesDoInstante(ms, op);
  return `${DIAS_SEMANA[p.diaSemana]}, ${p.dia} ${MESES_CURTOS[p.mes - 1]}`;
}

/** "15:00" */
export function formatarHora(ms: number, op: OpcoesTempo = {}): string {
  const p = partesDoInstante(ms, op);
  return `${dois(p.hora)}:${dois(p.minuto)}`;
}

/** "Sáb, 12 dez · 15:00" */
export function formatarDataHora(ms: number, op: OpcoesTempo = {}): string {
  return `${formatarDiaDaSemana(ms, op)} · ${formatarHora(ms, op)}`;
}

/** "12/12 às 15:00": texto de Aviso e de push gerado no servidor. */
export function formatarDataHoraCurta(ms: number, op: OpcoesTempo = {}): string {
  return `${formatarDataCurta(ms, op)} às ${formatarHora(ms, op)}`;
}

/** "hoje às 19:00", "amanhã às 19:00" ou "12/12 às 19:00", pelo dia do calendário no fuso, visto de `agora`. */
export function formatarDataHoraRelativa(ms: number, agora: number, op: OpcoesTempo = {}): string {
  const dia = chaveDoDia(ms, op);
  const hoje = partesDoInstante(agora, op);
  const seguinte = new Date(Date.UTC(hoje.ano, hoje.mes - 1, hoje.dia + 1));
  const quando = dia === chaveDeData(hoje.ano, hoje.mes, hoje.dia) ? 'hoje'
    : dia === chaveDeData(seguinte.getUTCFullYear(), seguinte.getUTCMonth() + 1, seguinte.getUTCDate()) ? 'amanhã'
    : formatarDataCurta(ms, op);
  return `${quando} às ${formatarHora(ms, op)}`;
}

const REPETICAO = ['todo domingo', 'toda segunda', 'toda terça', 'toda quarta', 'toda quinta', 'toda sexta', 'todo sábado'];

/** "toda sexta às 19:00", "todo sábado às 15:00": a regra de um Ensaio que se repete. */
export function formatarRepeticao(ms: number, op: OpcoesTempo = {}): string {
  const p = partesDoInstante(ms, op);
  return `${REPETICAO[p.diaSemana]} às ${dois(p.hora)}:${dois(p.minuto)}`;
}

/** "1h", "1h30", "2h". */
export function formatarDuracao(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const r = minutos % 60;
  return r ? `${h}h${dois(r)}` : `${h}h`;
}

/** Dia do calendário do instante no fuso, "2026-12-12". */
export function chaveDoDia(ms: number, op: OpcoesTempo = {}): string {
  const p = partesDoInstante(ms, op);
  return chaveDeData(p.ano, p.mes, p.dia);
}

/** Chave "AAAA-MM-DD" de uma data do calendário (mês de 1 a 12). */
export function chaveDeData(ano: number, mes: number, dia: number): string {
  return `${ano}-${dois(mes)}-${dois(dia)}`;
}

/** "Dezembro" (mês de 1 a 12). */
export function nomeDoMes(mes: number): string {
  return MESES[mes - 1] ?? '';
}

/** Quantos dias tem o mês (mês de 1 a 12). Aritmética de calendário, sem fuso. */
export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** Dia da semana (0 = domingo) do primeiro dia do mês (mês de 1 a 12). */
export function diaDaSemanaDoPrimeiro(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay();
}

/** Mês anterior ou seguinte (delta em meses), com mês de 1 a 12. */
export function deslocarMes(ano: number, mes: number, delta: number): { ano: number; mes: number } {
  const total = ano * 12 + (mes - 1) + delta;
  return { ano: Math.floor(total / 12), mes: (((total % 12) + 12) % 12) + 1 };
}

/** Instante de uma data ("AAAA-MM-DD") e hora ("HH:MM") de relógio no fuso. */
export function instanteDe(data: string, hora: string, { fuso }: OpcoesTempo = {}): number {
  const [a, m, d] = data.split('-').map(Number);
  const [hh, mm] = hora.split(':').map(Number);
  const alvo = Date.UTC(a, (m || 1) - 1, d || 1, hh || 0, mm || 0);
  // Corrige pelo deslocamento do fuso naquele momento (duas passadas cobrem a troca de horário de verão).
  let ms = alvo;
  for (let i = 0; i < 2; i++) {
    const p = partesDoInstante(ms, { fuso });
    ms += alvo - Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto);
  }
  return ms;
}

/** "agora", "há 3 min", "há 3 h", "ontem", "há 5 dias" ou a data completa. */
export function tempoRelativo(ms: number, agora: number, op: OpcoesTempo = {}): string {
  const minutos = (agora - ms) / MINUTO;
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${Math.floor(minutos)} min`;
  if (minutos < 1440) return `há ${Math.floor(minutos / 60)} h`;
  if (minutos < 2880) return 'ontem';
  if (minutos < 43_200) return `há ${Math.floor(minutos / 1440)} dias`;
  return formatarDataCompleta(ms, op);
}

/** Início mais antigo de um Ensaio que ainda aceita resposta, visto de `agora`. */
export function inicioDaJanelaDeResposta(agora: number): number {
  return agora - JANELA_RESPOSTA_MS;
}

/** O Ensaio ainda aceita resposta até 2 h depois do início. */
export function aceitaResposta(dataInicio: number, agora: number): boolean {
  return dataInicio > inicioDaJanelaDeResposta(agora);
}
