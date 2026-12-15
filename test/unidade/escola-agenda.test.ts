import { describe, expect, it } from 'vitest';
import {
  conflitaComBloqueio,
  intervaloSemanaBrasilia,
  intervalosSobrepoem,
  validarExpediente,
  type ExpedienteDia
} from '../../shared/escola-agenda.js';
import { FUSO_BRASILIA, instanteDe } from '../../shared/tempo.js';

const EXP_PADRAO: ExpedienteDia[] = [
  { dia: 0, ativo: false, inicioMin: 0, fimMin: 0 },
  { dia: 1, ativo: true, inicioMin: 14 * 60, fimMin: 21 * 60 + 30 },
  { dia: 2, ativo: true, inicioMin: 14 * 60, fimMin: 21 * 60 + 30 },
  { dia: 3, ativo: true, inicioMin: 14 * 60, fimMin: 21 * 60 + 30 },
  { dia: 4, ativo: true, inicioMin: 14 * 60, fimMin: 21 * 60 + 30 },
  { dia: 5, ativo: true, inicioMin: 14 * 60, fimMin: 21 * 60 + 30 },
  { dia: 6, ativo: true, inicioMin: 9 * 60, fimMin: 18 * 60 }
];

describe('escola-agenda (sob TZ=UTC usando FUSO_BRASILIA)', () => {
  it('detecta sobreposição estrita de intervalos semiabertos [inicio, fim)', () => {
    expect(intervalosSobrepoem(100, 200, 150, 250)).toBe(true);
    expect(intervalosSobrepoem(100, 200, 200, 300)).toBe(false); // encostados não conflitam
    expect(intervalosSobrepoem(200, 300, 100, 200)).toBe(false);
    expect(intervalosSobrepoem(100, 300, 120, 180)).toBe(true);
  });

  it('valida expediente em horário de Brasília mesmo cruzando meia-noite UTC', () => {
    // Quarta 16/12/2026 19:30–21:30 BRT (= 22:30 UTC até 00:30 UTC do dia 17!)
    const quaNoite = instanteDe('2026-12-16', '19:30', { fuso: FUSO_BRASILIA });
    expect(validarExpediente(quaNoite, 120, EXP_PADRAO, FUSO_BRASILIA).ok).toBe(true);

    // 20:00–22:00 BRT estoura o fechamento 21:30
    const quaTardeDemais = instanteDe('2026-12-16', '20:00', { fuso: FUSO_BRASILIA });
    expect(validarExpediente(quaTardeDemais, 120, EXP_PADRAO, FUSO_BRASILIA).ok).toBe(false);

    // Domingo (inativo)
    const domingo = instanteDe('2026-12-13', '15:00', { fuso: FUSO_BRASILIA });
    expect(validarExpediente(domingo, 120, EXP_PADRAO, FUSO_BRASILIA).ok).toBe(false);

    // Sábado 09:00–11:00 (ativo 09:00–18:00)
    const sabado = instanteDe('2026-12-19', '09:00', { fuso: FUSO_BRASILIA });
    expect(validarExpediente(sabado, 120, EXP_PADRAO, FUSO_BRASILIA).ok).toBe(true);

    // Cruzando meia-noite em Brasília (23:00 + 2h)
    const meiaNoiteBrt = instanteDe('2026-12-16', '23:00', { fuso: FUSO_BRASILIA });
    expect(validarExpediente(meiaNoiteBrt, 120, EXP_PADRAO, FUSO_BRASILIA).ok).toBe(false);
  });

  it('detecta conflito com bloqueio semanal e pontual em Brasília', () => {
    // Bloqueio semanal: Quarta (3) 18:00–20:00 BRT
    const bloqSemanal = { tipo: 'semanal' as const, diaSemana: 3, horaInicioMin: 18 * 60, horaFimMin: 20 * 60 };
    const qua1630 = instanteDe('2026-12-16', '16:30', { fuso: FUSO_BRASILIA }); // 16:30–18:30 conflita!
    const qua1600 = instanteDe('2026-12-16', '16:00', { fuso: FUSO_BRASILIA }); // 16:00–18:00 encosta, livre!
    const qui1830 = instanteDe('2026-12-17', '18:30', { fuso: FUSO_BRASILIA }); // outro dia, livre!
    expect(conflitaComBloqueio(qua1630, 120, bloqSemanal, FUSO_BRASILIA)).toBe(true);
    expect(conflitaComBloqueio(qua1600, 120, bloqSemanal, FUSO_BRASILIA)).toBe(false);
    expect(conflitaComBloqueio(qui1830, 120, bloqSemanal, FUSO_BRASILIA)).toBe(false);

    // Bloqueio pontual: Sexta 18/12 14:00–16:00 BRT
    const bloqPontual = {
      tipo: 'pontual' as const,
      inicioEm: instanteDe('2026-12-18', '14:00', { fuso: FUSO_BRASILIA }),
      fimEm: instanteDe('2026-12-18', '16:00', { fuso: FUSO_BRASILIA })
    };
    expect(conflitaComBloqueio(instanteDe('2026-12-18', '15:00', { fuso: FUSO_BRASILIA }), 120, bloqPontual, FUSO_BRASILIA)).toBe(true);
    expect(conflitaComBloqueio(instanteDe('2026-12-18', '16:00', { fuso: FUSO_BRASILIA }), 120, bloqPontual, FUSO_BRASILIA)).toBe(false);
  });

  it('calcula semana Dom–Sáb em Brasília independente de TZ=UTC', () => {
    // Quarta 16/12/2026 → semana começa Dom 13/12 e vai até Sáb 19/12
    const sem = intervaloSemanaBrasilia('2026-12-16');
    expect(sem.inicioSemanaIso).toBe('2026-12-13');
    expect(sem.dias.map(d => d.iso)).toEqual([
      '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19'
    ]);
    expect(sem.fimMs - sem.inicioMs).toBe(7 * 86_400_000);
  });
});
