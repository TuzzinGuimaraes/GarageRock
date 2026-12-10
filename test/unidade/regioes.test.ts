import { describe, expect, it } from 'vitest';
import { NIVEIS, NIVEIS_VAGA, NIVEL_QUALQUER, REGIOES } from '../../shared/catalogo';
import { nivelSchema, nivelVagaSchema, regiaoSchema } from '../../shared/schemas';

describe('Regiões', () => {
  it('tem as 37 opções, sem repetição', () => {
    expect(REGIOES).toHaveLength(37);
    expect(new Set(REGIOES).size).toBe(37);
  });

  it('traz o Plano Piloto uma vez só, e não as suas partes', () => {
    expect(REGIOES.filter(r => r === 'Plano Piloto')).toHaveLength(1);
    for (const parte of ['Asa Norte', 'Asa Sul', 'Sudoeste', 'Octogonal', 'Noroeste']) {
      expect(REGIOES as readonly string[]).not.toContain(parte);
    }
  });

  it('inclui o Entorno (GO) e Fora do DF', () => {
    expect(REGIOES).toContain('Entorno (GO)');
    expect(REGIOES).toContain('Fora do DF');
  });

  it('o schema só aceita valores da lista', () => {
    expect(regiaoSchema.safeParse('Ceilândia').success).toBe(true);
    expect(regiaoSchema.safeParse('ceilândia').success).toBe(false);
    expect(regiaoSchema.safeParse('Asa Norte').success).toBe(false);
  });
});

describe('Níveis', () => {
  it('a pessoa tem três; a Vaga aceita também Qualquer nível', () => {
    expect([...NIVEIS]).toEqual(['Iniciante', 'Intermediário', 'Experiente']);
    expect([...NIVEIS_VAGA]).toEqual([NIVEL_QUALQUER, ...NIVEIS]);
    expect(nivelSchema.safeParse(NIVEL_QUALQUER).success).toBe(false);
    expect(nivelVagaSchema.safeParse(NIVEL_QUALQUER).success).toBe(true);
  });
});
