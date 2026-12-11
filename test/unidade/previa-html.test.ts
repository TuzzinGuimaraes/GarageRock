import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { comMetas, metasDaBanda } from '../../server/previa/pagina.js';

const INDEX_HTML = fileURLToPath(new URL('../../web/index.html', import.meta.url));

function contarMeta(html: string, atributo: 'property' | 'name', chave: string): number {
  const escaped = chave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<meta\\s+[^>]*${atributo}="${escaped}"[^>]*>`, 'gi');
  return html.match(re)?.length ?? 0;
}

describe('web/index.html e prévia padrão', () => {
  const htmlReal = readFileSync(INDEX_HTML, 'utf8');

  it('inclui metatags og: e twitter:card padrão apontando para previa-padrao.png', () => {
    expect(htmlReal).toContain('<meta property="og:site_name" content="Garage Rock" />');
    expect(htmlReal).toContain('<meta property="og:locale" content="pt_BR" />');
    expect(htmlReal).toContain('<meta property="og:type" content="website" />');
    expect(htmlReal).toContain('<meta property="og:title" content="Garage Rock" />');
    expect(htmlReal).toMatch(/<meta property="og:description" content="[^"]+" \/>/);
    expect(htmlReal).toContain('<meta property="og:image" content="https://garage-rock.vercel.app/previa-padrao.png" />');
    expect(htmlReal).toContain('<meta property="og:image:type" content="image/png" />');
    expect(htmlReal).toContain('<meta property="og:image:width" content="1200" />');
    expect(htmlReal).toContain('<meta property="og:image:height" content="630" />');
    expect(htmlReal).toContain('<meta property="og:image:alt" content="Garage Rock" />');
    expect(htmlReal).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it('comMetas() substitui as metas sobre o web/index.html real sem duplicar og: nem twitter:', () => {
    const metas = metasDaBanda(
      {
        id: 42,
        titulo: 'Os Ruídos',
        estilos: ['Rock', 'Indie'],
        regiao: 'Plano Piloto',
        formacaoAberta: false,
        vagas: ['Baixo', 'Bateria'],
        versao: '3'
      },
      'anuncio',
      'https://garage-rock.vercel.app',
      'https://garage-rock.vercel.app/anuncio/42'
    );

    const resultado = comMetas(htmlReal, metas);

    for (const chave of [
      'og:site_name',
      'og:locale',
      'og:type',
      'og:title',
      'og:description',
      'og:url',
      'og:image',
      'og:image:type',
      'og:image:width',
      'og:image:height',
      'og:image:alt'
    ]) {
      expect(contarMeta(resultado, 'property', chave), `duplicata em ${chave}`).toBe(1);
    }

    expect(contarMeta(resultado, 'name', 'description')).toBe(1);
    expect(contarMeta(resultado, 'name', 'twitter:card')).toBe(1);
    expect(resultado).toContain('<meta property="og:title" content="Os Ruídos" />');
    expect(resultado).toContain('<meta property="og:image" content="https://garage-rock.vercel.app/api/anuncios/42/imagem.png?v=3" />');
    expect(resultado).not.toContain('previa-padrao.png');
  });
});
