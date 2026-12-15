// Regras puras de agenda de Salas de ensaio (sobreposição, expediente semanal e bloqueios em FUSO_BRASILIA).
import { chaveDeData, chaveDoDia, DIAS_SEMANA, FUSO_BRASILIA, instanteDe, partesDoInstante } from './tempo.js';

export interface ExpedienteDia {
  /** 0 = domingo .. 6 = sábado */
  dia: number;
  ativo: boolean;
  /** Minutos desde 00:00 no horário de Brasília (0..1440). */
  inicioMin: number;
  fimMin: number;
}

export interface BloqueioParaValidacao {
  tipo: 'semanal' | 'pontual';
  diaSemana?: number | null;
  horaInicioMin?: number | null;
  horaFimMin?: number | null;
  inicioEm?: number | null;
  fimEm?: number | null;
}

const MINUTO_MS = 60_000;
const DIA_MS = 86_400_000;
const DIAS_NOMES = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

export function formatarMinutosHora(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parsearHoraMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Sobreposição de intervalos semiabertos [inicioA, fimA) e [inicioB, fimB). */
export function intervalosSobrepoem(inicioA: number, fimA: number, inicioB: number, fimB: number): boolean {
  return inicioA < fimB && inicioB < fimA;
}

export function resumirExpediente(exp: ExpedienteDia[]): string {
  const ativos = exp.filter(x => x.ativo);
  if (!ativos.length) return 'Sem expediente definido';
  const partes = ativos.slice(0, 3).map(x => `${DIAS_SEMANA[x.dia]} ${formatarMinutosHora(x.inicioMin)}–${formatarMinutosHora(x.fimMin)}`);
  return ativos.length > 3 ? `${partes.join(' · ')} (+${ativos.length - 3} dias)` : partes.join(' · ');
}

export function expedientePadraoSemana(): ExpedienteDia[] {
  return [0, 1, 2, 3, 4, 5, 6].map(dia => ({
    dia,
    ativo: dia >= 1 && dia <= 6,
    inicioMin: dia === 6 ? 9 * 60 : 14 * 60,
    fimMin: dia === 6 ? 18 * 60 : 21 * 60
  }));
}

export function validarExpediente(
  dataInicioMs: number,
  duracaoMin: number,
  expediente: ExpedienteDia[],
  fuso = FUSO_BRASILIA
): { ok: boolean; motivo?: string } {
  const fimMs = dataInicioMs + duracaoMin * MINUTO_MS;
  const pIni = partesDoInstante(dataInicioMs, { fuso });
  const pFim = partesDoInstante(fimMs - 1, { fuso });
  if (pIni.ano !== pFim.ano || pIni.mes !== pFim.mes || pIni.dia !== pFim.dia) {
    return { ok: false, motivo: 'A reserva na sala precisa começar e terminar no mesmo dia.' };
  }
  const diaRegra = expediente.find(e => e.dia === pIni.diaSemana);
  if (!diaRegra || !diaRegra.ativo) {
    return { ok: false, motivo: `Esta sala não funciona em ${DIAS_NOMES[pIni.diaSemana]}.` };
  }
  const iniMin = pIni.hora * 60 + pIni.minuto;
  const fimMin = iniMin + duracaoMin;
  if (iniMin < diaRegra.inicioMin || fimMin > diaRegra.fimMin) {
    return {
      ok: false,
      motivo: `Fora do expediente da sala (${DIAS_NOMES[pIni.diaSemana]}: ${formatarMinutosHora(diaRegra.inicioMin)} às ${formatarMinutosHora(diaRegra.fimMin)}).`
    };
  }
  return { ok: true };
}

export function conflitaComBloqueio(
  dataInicioMs: number,
  duracaoMin: number,
  bloqueio: BloqueioParaValidacao,
  fuso = FUSO_BRASILIA
): boolean {
  const fimMs = dataInicioMs + duracaoMin * MINUTO_MS;
  if (bloqueio.tipo === 'pontual') {
    if (bloqueio.inicioEm == null || bloqueio.fimEm == null) return false;
    return intervalosSobrepoem(dataInicioMs, fimMs, bloqueio.inicioEm, bloqueio.fimEm);
  }
  if (bloqueio.diaSemana == null || bloqueio.horaInicioMin == null || bloqueio.horaFimMin == null) return false;
  const pIni = partesDoInstante(dataInicioMs, { fuso });
  if (pIni.diaSemana !== bloqueio.diaSemana) return false;
  const iniMin = pIni.hora * 60 + pIni.minuto;
  const fimMin = iniMin + duracaoMin;
  return intervalosSobrepoem(iniMin, fimMin, bloqueio.horaInicioMin, bloqueio.horaFimMin);
}

/** Calcula a semana Dom–Sáb no horário de Brasília contendo `semanaIso` (ou `agoraMs`). */
export function intervaloSemanaBrasilia(semanaIso?: string, agoraMs = Date.now()): {
  inicioSemanaIso: string;
  inicioMs: number;
  fimMs: number;
  dias: { diaSemana: number; iso: string }[];
} {
  const refIso = semanaIso && /^\d{4}-\d{2}-\d{2}$/.test(semanaIso)
    ? semanaIso
    : chaveDoDia(agoraMs, { fuso: FUSO_BRASILIA });
  const [ano, mes, dia] = refIso.split('-').map(Number);
  const dtRef = new Date(Date.UTC(ano, (mes || 1) - 1, dia || 1));
  const domingoUtc = new Date(dtRef.getTime() - dtRef.getUTCDay() * DIA_MS);
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(domingoUtc.getTime() + i * DIA_MS);
    return {
      diaSemana: i,
      iso: chaveDeData(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
    };
  });
  const inicioSemanaIso = dias[0].iso;
  const inicioMs = instanteDe(inicioSemanaIso, '00:00', { fuso: FUSO_BRASILIA });
  const fimMs = inicioMs + 7 * DIA_MS;
  return { inicioSemanaIso, inicioMs, fimMs, dias };
}
