import { describe, expect, it } from 'vitest';
import { AUTORIA, NOTA_RODAPE, RECURSOS_APP, URL_PORTFOLIO } from '../../shared/autoria.js';

describe('constantes de autoria e portfólio', () => {
  it('define URL estática em https:// para o portfólio', () => {
    expect(URL_PORTFOLIO).toBe('https://artport-theta.vercel.app/');
    expect(URL_PORTFOLIO.startsWith('https://')).toBe(true);
  });

  it('usa o nome do projeto e mantém copy natural de produto', () => {
    expect(AUTORIA.autor).toBe('Artur Guimarães');
    expect(AUTORIA.convite).toContain('Garage Rock');
    expect(AUTORIA.descricao).toContain('Artur Guimarães');
    expect(AUTORIA.sobreProjeto.length).toBeGreaterThan(20);
    expect(AUTORIA.cta).toBe('Ver portfólio');
    expect(NOTA_RODAPE).toContain('Garage Rock');

    const textos = Object.values(AUTORIA).join(' ').toLowerCase();
    expect(textos).not.toContain('projeto full stack de portfólio');
  });

  it('lista apenas rotas internas válidas nos recursos do rodapé', () => {
    expect(RECURSOS_APP.length).toBeGreaterThanOrEqual(3);
    for (const r of RECURSOS_APP) {
      expect(r.nome.trim().length).toBeGreaterThan(0);
      expect(r.uso.trim().length).toBeGreaterThan(0);
      expect(r.para.startsWith('/')).toBe(true);
      if (r.paraMenor) expect(r.paraMenor.startsWith('/')).toBe(true);
    }
  });
});
