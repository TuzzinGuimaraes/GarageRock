import { describe, expect, it } from 'vitest';
import { descreverCapa, FORMAS_DE_CAPA, iniciaisDaBanda } from '../../web/src/lib/capa.ts';

describe('capa gerada por Banda', () => {
  it('é determinística para o mesmo nome e estilos', () => {
    expect(descreverCapa('Os Ruídos', ['Rock', 'Indie'])).toEqual(descreverCapa('Os Ruídos', ['Rock', 'Indie']));
  });

  it('não depende de maiúsculas e espaços nas pontas do nome', () => {
    expect(descreverCapa('  os ruídos ', ['Rock'])).toEqual(descreverCapa('Os Ruídos', ['Rock']));
  });

  it('a cor principal vem do primeiro estilo', () => {
    expect(descreverCapa('A', ['Rock']).cor1).not.toBe(descreverCapa('A', ['Choro']).cor1);
  });

  it('Bandas do mesmo estilo quase nunca ficam iguais (formas × giros × cores × iniciais)', () => {
    const nomes = Array.from({ length: 120 }, (_, i) => `Banda ${String.fromCharCode(65 + (i % 26))}${i}`);
    const distintas = new Set(nomes.map(n => JSON.stringify(descreverCapa(n, ['Rock']))));
    expect(distintas.size).toBeGreaterThan(100);
  });

  it('usa todas as formas disponíveis', () => {
    const formas = new Set(Array.from({ length: 200 }, (_, i) => descreverCapa(`Banda ${i}`, ['Pop']).forma));
    expect(formas.size).toBe(FORMAS_DE_CAPA);
  });

  it('a segunda cor sempre difere da primeira', () => {
    for (let i = 0; i < 200; i++) {
      const c = descreverCapa(`Banda ${i}`, ['Rock', 'Rock']);
      expect(c.cor2).not.toBe(c.cor1);
    }
  });

  it('iniciais ignoram artigos e aceitam nome de uma palavra', () => {
    expect(iniciaisDaBanda('Os Ruídos')).toBe('RU');
    expect(iniciaisDaBanda('Choro de Quintal')).toBe('CQ');
    expect(iniciaisDaBanda('Ferrugem')).toBe('FE');
    expect(iniciaisDaBanda('!!!')).toBe('?');
  });
});
