import { describe, expect, it } from 'vitest';
import {
  FUSO_BRASILIA,
  JANELA_RESPOSTA_MS,
  aceitaResposta,
  chaveDoDia,
  deslocarMes,
  diaDaSemanaDoPrimeiro,
  diasNoMes,
  formatarDataCompleta,
  formatarDataCurta,
  formatarDataHora,
  formatarDataHoraCurta,
  formatarDataHoraRelativa,
  formatarDiaDaSemana,
  formatarDuracao,
  formatarHora,
  formatarRepeticao,
  inicioDaJanelaDeResposta,
  instanteDe,
  nomeDoMes,
  tempoRelativo
} from '../../shared/tempo.js';

const br = { fuso: FUSO_BRASILIA };
const utc = { fuso: 'UTC' };
// Sábado, 12/12/2026 15:00 em Brasília (UTC-3) = 18:00 UTC.
const sabado15h = Date.UTC(2026, 11, 12, 18, 0);
// 02:30 UTC de domingo 13/12 ainda é a noite de sábado 12/12 em Brasília.
const viradaUtc = Date.UTC(2026, 11, 13, 2, 30);

describe('formatos de data e hora em Brasília', () => {
  it('formata um Ensaio de sábado à tarde', () => {
    expect(formatarHora(sabado15h, br)).toBe('15:00');
    expect(formatarDataCurta(sabado15h, br)).toBe('12/12');
    expect(formatarDataCompleta(sabado15h, br)).toBe('12/12/2026');
    expect(formatarDiaDaSemana(sabado15h, br)).toBe('Sáb, 12 dez');
    expect(formatarDataHora(sabado15h, br)).toBe('Sáb, 12 dez · 15:00');
    expect(formatarDataHoraCurta(sabado15h, br)).toBe('12/12 às 15:00');
  });

  it('02:30 UTC é a noite anterior em Brasília', () => {
    expect(formatarDataHora(viradaUtc, br)).toBe('Sáb, 12 dez · 23:30');
    expect(formatarDataHora(viradaUtc, utc)).toBe('Dom, 13 dez · 02:30');
    expect(chaveDoDia(viradaUtc, br)).toBe('2026-12-12');
    expect(chaveDoDia(viradaUtc, utc)).toBe('2026-12-13');
  });

  it('meia-noite de Brasília abre o dia seguinte', () => {
    const meiaNoite = Date.UTC(2026, 11, 13, 3, 0);
    expect(formatarHora(meiaNoite, br)).toBe('00:00');
    expect(chaveDoDia(meiaNoite, br)).toBe('2026-12-13');
    expect(formatarHora(meiaNoite - 60_000, br)).toBe('23:59');
    expect(chaveDoDia(meiaNoite - 60_000, br)).toBe('2026-12-12');
  });

  it('vira o ano em Brasília', () => {
    const ms = Date.UTC(2027, 0, 1, 2, 0);
    expect(formatarDataCompleta(ms, br)).toBe('31/12/2026');
    expect(chaveDoDia(ms, br)).toBe('2026-12-31');
  });

  it('o resultado com fuso explícito não depende do fuso da máquina', () => {
    expect(formatarDataHoraCurta(viradaUtc, br)).toBe('12/12 às 23:30');
  });
});

describe('duração', () => {
  it('escreve horas cheias e meias horas', () => {
    expect(formatarDuracao(60)).toBe('1h');
    expect(formatarDuracao(90)).toBe('1h30');
    expect(formatarDuracao(120)).toBe('2h');
    expect(formatarDuracao(135)).toBe('2h15');
    expect(formatarDuracao(125)).toBe('2h05');
  });
});

describe('calendário', () => {
  it('conta dias e acha o primeiro dia da semana', () => {
    expect(diasNoMes(2026, 12)).toBe(31);
    expect(diasNoMes(2026, 2)).toBe(28);
    expect(diasNoMes(2028, 2)).toBe(29);
    expect(diaDaSemanaDoPrimeiro(2026, 12)).toBe(2); // 1/12/2026 é terça
    expect(nomeDoMes(12)).toBe('Dezembro');
  });

  it('desloca o mês atravessando o ano', () => {
    expect(deslocarMes(2026, 12, 1)).toEqual({ ano: 2027, mes: 1 });
    expect(deslocarMes(2026, 1, -1)).toEqual({ ano: 2025, mes: 12 });
    expect(deslocarMes(2026, 6, 0)).toEqual({ ano: 2026, mes: 6 });
  });
});

describe('Ensaio que se repete', () => {
  it('diz o dia da semana com o gênero certo e a hora de Brasília', () => {
    expect(formatarRepeticao(sabado15h, br)).toBe('todo sábado às 15:00');
    // Sexta 04/12, 22:00 UTC = 19:00 em Brasília
    expect(formatarRepeticao(Date.UTC(2026, 11, 4, 22, 0), br)).toBe('toda sexta às 19:00');
    // 02:30 UTC de domingo ainda é sábado à noite em Brasília
    expect(formatarRepeticao(viradaUtc, br)).toBe('todo sábado às 23:30');
    expect(formatarRepeticao(viradaUtc, utc)).toBe('todo domingo às 02:30');
    expect(formatarRepeticao(Date.UTC(2026, 11, 7, 23, 0), br)).toBe('toda segunda às 20:00');
  });
});

describe('instanteDe', () => {
  it('converte data e hora de relógio de Brasília em instante', () => {
    expect(instanteDe('2026-12-12', '15:00', br)).toBe(sabado15h);
    expect(instanteDe('2026-12-12', '23:30', br)).toBe(viradaUtc);
    expect(instanteDe('2026-12-13', '00:00', br)).toBe(Date.UTC(2026, 11, 13, 3, 0));
  });

  it('sem fuso usa o do aparelho', () => {
    expect(instanteDe('2026-12-12', '15:00')).toBe(new Date(2026, 11, 12, 15, 0).getTime());
  });
});

describe('"hoje", "amanhã" ou a data', () => {
  it('fala hoje e amanhã pelo dia do calendário de Brasília, não pelas 24 horas', () => {
    // Sexta 11/12, 23:00 em Brasília (02:00 UTC de sábado 12/12).
    const sexta23h = Date.UTC(2026, 11, 12, 2, 0);
    expect(formatarDataHoraRelativa(Date.UTC(2026, 11, 12, 2, 30), sexta23h, br)).toBe('hoje às 23:30');
    // Uma hora depois já é sábado em Brasília: amanhã.
    expect(formatarDataHoraRelativa(Date.UTC(2026, 11, 12, 3, 30), sexta23h, br)).toBe('amanhã às 00:30');
    expect(formatarDataHoraRelativa(sabado15h, sexta23h, br)).toBe('amanhã às 15:00');
    // Domingo e o que já passou saem com a data.
    expect(formatarDataHoraRelativa(sabado15h + 86_400_000, sexta23h, br)).toBe('13/12 às 15:00');
    expect(formatarDataHoraRelativa(sabado15h - 3 * 86_400_000, sexta23h, br)).toBe('09/12 às 15:00');
  });

  it('atravessa a virada do mês e do ano', () => {
    const reveillon = Date.UTC(2027, 0, 1, 1, 0); // 31/12/2026, 22:00 em Brasília
    expect(formatarDataHoraRelativa(Date.UTC(2027, 0, 1, 12, 0), reveillon, br)).toBe('amanhã às 09:00');
    expect(formatarDataHoraRelativa(Date.UTC(2027, 0, 1, 12, 0), reveillon, utc)).toBe('hoje às 12:00');
  });
});

describe('tempo relativo', () => {
  const agora = Date.UTC(2026, 11, 12, 18, 0);
  it('escolhe a unidade pela distância', () => {
    expect(tempoRelativo(agora - 30_000, agora, br)).toBe('agora');
    expect(tempoRelativo(agora - 5 * 60_000, agora, br)).toBe('há 5 min');
    expect(tempoRelativo(agora - 3 * 3_600_000, agora, br)).toBe('há 3 h');
    expect(tempoRelativo(agora - 30 * 3_600_000, agora, br)).toBe('ontem');
    expect(tempoRelativo(agora - 5 * 86_400_000, agora, br)).toBe('há 5 dias');
    expect(tempoRelativo(Date.UTC(2026, 9, 1, 15, 0), agora, br)).toBe('01/10/2026');
  });
});

describe('janela de resposta de 2 h', () => {
  const inicio = sabado15h;
  it('vale 2 h e começa 2 h antes de agora', () => {
    expect(JANELA_RESPOSTA_MS).toBe(7_200_000);
    expect(inicioDaJanelaDeResposta(inicio + 3_600_000)).toBe(inicio - 3_600_000);
  });
  it('aceita resposta até 2 h depois do início, sem incluir o limite', () => {
    expect(aceitaResposta(inicio, inicio - 86_400_000)).toBe(true);
    expect(aceitaResposta(inicio, inicio + 119 * 60_000)).toBe(true);
    expect(aceitaResposta(inicio, inicio + 120 * 60_000)).toBe(false);
    expect(aceitaResposta(inicio, inicio + 121 * 60_000)).toBe(false);
  });
});
