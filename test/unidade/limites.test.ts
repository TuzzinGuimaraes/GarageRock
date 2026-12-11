import { describe, expect, it } from 'vitest';
import { calcularRetryAfterSeg, formatarMensagemLimite } from '../../server/dominio/limites.js';

describe('limites: cálculo de Retry-After e mensagem amigável', () => {
  it('arredonda para cima em segundos e garante mínimo de 1 segundo', () => {
    expect(calcularRetryAfterSeg(10_000, 10_000)).toBe(1);
    expect(calcularRetryAfterSeg(9_500, 10_000)).toBe(1);
    expect(calcularRetryAfterSeg(10_001, 10_000)).toBe(1);
    expect(calcularRetryAfterSeg(11_200, 10_000)).toBe(2);
    expect(calcularRetryAfterSeg(70_000, 10_000)).toBe(60);
  });

  it('gera mensagens claras sem expor cotas numéricas exatas', () => {
    const m1 = formatarMensagemLimite(30, 'mensagem');
    expect(m1).toContain('mensagens');
    expect(m1).toContain('1 minuto');
    expect(m1).not.toMatch(/\b30\b/);

    const m2 = formatarMensagemLimite(600, 'cadastro');
    expect(m2).toContain('10 minutos');
    expect(m2).not.toMatch(/\b20\b/);

    const m3 = formatarMensagemLimite(3600, 'foto');
    expect(m3).toContain('foto');
    expect(m3).toContain('1 hora');
    expect(m3).not.toMatch(/\b10\b/);
  });
});
