import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RAIZ_WEB = fileURLToPath(new URL('../../web/src', import.meta.url));
const EXTS = new Set(['.ts', '.tsx', '.css']);

function listarArquivos(dir: string): string[] {
  const arquivos: string[] = [];
  for (const entrada of readdirSync(dir)) {
    const caminho = join(dir, entrada);
    const st = statSync(caminho);
    if (st.isDirectory()) arquivos.push(...listarArquivos(caminho));
    else if (EXTS.has(extname(entrada))) arquivos.push(caminho);
  }
  return arquivos;
}

// Captura classes Tailwind `text-[...rem]` / `text-[...px]` e `font-size: ...rem` / `...px` abaixo de 0.75rem (12px).
const PADRAO_ABAIXO_12PX =
  /\btext-\[(?:0\.[0-6]\d*rem|0\.7(?:[0-4]\d*)?rem|(?:[0-9]|1[01])(?:\.\d+)?px)\]|font-size:\s*(?:0\.[0-6]\d*rem|0\.7(?:[0-4]\d*)?rem|(?:[0-9]|1[01])(?:\.\d+)?px)/g;

describe('piso tipográfico mínimo de 12 px (0.75rem)', () => {
  it('não usa tamanho de fonte abaixo de 0.75rem em web/src', () => {
    const violacoes: string[] = [];
    for (const arquivo of listarArquivos(RAIZ_WEB)) {
      const linhas = readFileSync(arquivo, 'utf8').split('\n');
      linhas.forEach((linha, idx) => {
        const ocorrencias = linha.match(PADRAO_ABAIXO_12PX);
        if (ocorrencias) {
          violacoes.push(`${relative(RAIZ_WEB, arquivo)}:${idx + 1} (${ocorrencias.join(', ')})`);
        }
      });
    }
    expect(violacoes).toEqual([]);
  });
});
