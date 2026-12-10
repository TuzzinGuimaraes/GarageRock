// Imagem da prévia no WhatsApp (ticket 14): PNG 1200 × 630 com a capa da Banda e, ao lado, o nome e a Região.
// SVG montado aqui e convertido com resvg, com as fontes do próprio repositório (origem e licença em fontes/LEIAME.md).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { CREME, GRAFITE, desenhoDaCapa, escaparXml, svgDeElementos } from '../../shared/capa.js';

export const LARGURA = 1200;
export const ALTURA = 630;

// Caminhos literais com `new URL(..., import.meta.url)`: é assim que o rastreador de arquivos da Vercel (nft) os enxerga e
// os põe no pacote da função. O `includeFiles` do vercel.json não incluiu nada no `vercel build` (CLI 68.9.0).
const FONTES = [
  fileURLToPath(new URL('./fontes/Fraunces.ttf', import.meta.url)),
  fileURLToPath(new URL('./fontes/DMSans.ttf', import.meta.url))
];
let fontesConferidas = false;

/**
 * Sem os arquivos de fonte (fora do pacote da função, por exemplo), o resvg não reclama: desenha a imagem sem o nome,
 * e ela ficaria um ano no cache. Falhar aqui faz a rota mandar a imagem padrão, com cache curto, e registrar o erro.
 */
function exigirFontes() {
  if (fontesConferidas) return;
  const faltam = FONTES.filter(f => !fs.existsSync(f));
  if (faltam.length) throw new Error(`prévia: fonte não encontrada (${faltam.join(', ')})`);
  fontesConferidas = true;
}
const MARCA = '#A8321F';
const SUAVE = '#5F5A53';
const DISCO = '#2B2A2E';

// Coluna de texto à direita da capa.
const TEXTO_X = 640;
const TEXTO_LARGURA = 500;

const OPCOES = { font: { fontFiles: FONTES, loadSystemFonts: false, defaultFontFamily: 'DM Sans' } };
type Familia = 'Fraunces' | 'DM Sans';

/** Largura do texto desenhado, medida pelo próprio resvg (SVG não quebra linha sozinho). */
function medir(conteudo: string, familia: Familia, tamanho: number): number {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="20000" height="${tamanho * 2}">` +
    `<text x="0" y="${tamanho * 1.5}" font-family="${familia}" font-size="${tamanho}">${escaparXml(conteudo)}</text></svg>`;
  const caixa = new Resvg(svg, OPCOES).innerBBox();
  return caixa ? caixa.x + caixa.width : 0;
}

/** Quebra o texto em até `maxLinhas` linhas que cabem em `largura`, com reticências se sobrar. */
function caber(conteudo: string, familia: Familia, tamanho: number, largura: number, maxLinhas: number): string[] {
  const cabe = (t: string) => medir(t, familia, tamanho) <= largura;
  // Palavra maior que a linha é partida nas letras.
  const partir = (p: string): string[] => {
    if (cabe(p)) return [p];
    const pedacos = [''];
    for (const letra of p) {
      if (cabe(pedacos[pedacos.length - 1] + letra)) pedacos[pedacos.length - 1] += letra;
      else pedacos.push(letra);
    }
    return pedacos;
  };
  const linhas: string[] = [];
  let atual = '';
  for (const p of conteudo.trim().split(/\s+/).flatMap(partir)) {
    const tentativa = atual ? `${atual} ${p}` : p;
    if (cabe(tentativa)) atual = tentativa;
    else { if (atual) linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  if (linhas.length <= maxLinhas) return linhas;
  // Sobrou texto: a última linha leva as palavras que couberem antes das reticências.
  const resto = linhas.slice(maxLinhas - 1).join(' ').split(' ');
  let ultima = '';
  for (const p of resto) {
    const tentativa = ultima ? `${ultima} ${p}` : p;
    if (!cabe(tentativa + '…')) break;
    ultima = tentativa;
  }
  if (!ultima) {
    for (const letra of resto[0]) {
      if (!cabe(ultima + letra + '…')) break;
      ultima += letra;
    }
  }
  return [...linhas.slice(0, maxLinhas - 1), ultima + '…'];
}

/** O maior tamanho de fonte em que o nome cabe em duas linhas; nomes longos descem para três, cortados. */
function linhasDoNome(nome: string): { tamanho: number; linhas: string[] } {
  for (const tamanho of [84, 72, 60]) {
    const linhas = caber(nome, 'Fraunces', tamanho, TEXTO_LARGURA, 3);
    if (linhas.length <= 2 && !linhas[linhas.length - 1].endsWith('…')) return { tamanho, linhas };
  }
  return { tamanho: 50, linhas: caber(nome, 'Fraunces', 50, TEXTO_LARGURA, 3) };
}

/** Os estilos que cabem numa linha; os outros viram "+N". */
function linhaDeEstilos(estilos: readonly string[]): string {
  for (let n = estilos.length; n > 1; n--) {
    const linha = estilos.slice(0, n).join(' · ') + (n < estilos.length ? ` +${estilos.length - n}` : '');
    if (medir(linha, 'DM Sans', 30) <= TEXTO_LARGURA) return linha;
  }
  return caber(estilos[0] ?? '', 'DM Sans', 30, TEXTO_LARGURA, 1)[0] ?? '';
}

const texto = (x: number, y: number, conteudo: string, atributos: string) =>
  `<text x="${x}" y="${y}" ${atributos}>${escaparXml(conteudo)}</text>`;

// Disco saindo da capa, como um LP na capa de papel (direção "Disco & Capa").
function discoECapa(quadrado: string): string {
  return `<circle cx="385" cy="315" r="205" fill="${DISCO}"/>` +
    `<circle cx="385" cy="315" r="150" fill="none" stroke="#45434C" stroke-width="2"/>` +
    `<circle cx="385" cy="315" r="100" fill="none" stroke="#45434C" stroke-width="2"/>` +
    `<circle cx="385" cy="315" r="42" fill="${MARCA}"/><circle cx="385" cy="315" r="7" fill="${CREME}"/>` +
    `<rect x="66" y="101" width="440" height="440" fill="${GRAFITE}" opacity="0.18"/>` +
    `<svg x="60" y="95" width="440" height="440" viewBox="0 0 100 100">${quadrado}</svg>`;
}

const rodape = () =>
  `<rect x="${TEXTO_X}" y="500" width="48" height="48" rx="6" fill="${MARCA}"/>` +
  texto(TEXTO_X + 24, 533, 'GR', `text-anchor="middle" font-family="DM Sans" font-size="22" font-weight="800" fill="${CREME}"`) +
  texto(TEXTO_X + 64, 534, 'Garage Rock', `font-family="DM Sans" font-size="30" fill="${GRAFITE}"`);

const moldura = (conteudo: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}" viewBox="0 0 ${LARGURA} ${ALTURA}">` +
  `<rect width="${LARGURA}" height="${ALTURA}" fill="${CREME}"/>${conteudo}</svg>`;

/** SVG da prévia de uma Banda: só o que já é público (nome, estilos e Região). */
export function svgDaBanda(b: { titulo: string; estilos: readonly string[]; regiao: string | null }): string {
  const { tamanho, linhas } = linhasDoNome(b.titulo);
  const entre = Math.round(tamanho * 1.05);
  let y = 205 + tamanho * 0.75;
  if (linhas.length === 1) y += 30;
  let partes = texto(TEXTO_X, 150, 'BANDA NO GARAGE ROCK', `font-family="DM Sans" font-size="22" letter-spacing="3" fill="${MARCA}"`);
  for (const linha of linhas) {
    partes += texto(TEXTO_X, Math.round(y), linha, `font-family="Fraunces" font-size="${tamanho}" fill="${GRAFITE}"`);
    y += entre;
  }
  y += 18 - entre + 40;
  partes += texto(TEXTO_X, Math.round(y), linhaDeEstilos(b.estilos), `font-family="DM Sans" font-size="30" fill="${SUAVE}"`);
  if (b.regiao) {
    y += 56;
    partes += `<g transform="translate(${TEXTO_X - 4} ${Math.round(y) - 30}) scale(1.5)" fill="none" stroke="${MARCA}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">` +
      '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></g>';
    partes += texto(TEXTO_X + 42, Math.round(y), caber(b.regiao, 'DM Sans', 32, TEXTO_LARGURA - 42, 1)[0], `font-family="DM Sans" font-size="32" fill="${GRAFITE}"`);
  }
  return moldura(discoECapa(svgDeElementos(desenhoDaCapa(b.titulo, b.estilos))) + partes + rodape());
}

/** SVG da imagem padrão do app, usada quando não há Banda para mostrar ou a geração falha. */
export function svgPadrao(): string {
  const quadrado = `<rect width="100" height="100" fill="${MARCA}"/>` +
    `<text x="50" y="64" text-anchor="middle" font-family="Fraunces" font-size="44" fill="${CREME}">GR</text>`;
  const partes = texto(TEXTO_X, 150, 'GARAGE ROCK', `font-family="DM Sans" font-size="22" letter-spacing="3" fill="${MARCA}"`) +
    texto(TEXTO_X, 262, 'Ache ou forme', `font-family="Fraunces" font-size="64" fill="${GRAFITE}"`) +
    texto(TEXTO_X, 334, 'uma banda', `font-family="Fraunces" font-size="64" fill="${GRAFITE}"`) +
    texto(TEXTO_X, 410, 'Para tocar junto, ao vivo,', `font-family="DM Sans" font-size="30" fill="${SUAVE}"`) +
    texto(TEXTO_X, 450, 'em Brasília.', `font-family="DM Sans" font-size="30" fill="${SUAVE}"`);
  return moldura(discoECapa(quadrado) + partes + rodape());
}

export function pngDeSvg(svg: string): Buffer {
  exigirFontes();
  return new Resvg(svg, { ...OPCOES, fitTo: { mode: 'original' } }).render().asPng();
}
