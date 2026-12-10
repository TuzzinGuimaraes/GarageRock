// Capa gerada por Banda: determinística a partir do nome e dos estilos, sem imagem (direção "Disco & Capa", ticket 09).
// O desenho fica aqui para o app (componente Capa) e o servidor (imagem da prévia, ticket 14) saírem iguais.
export const FORMAS_DE_CAPA = 8;
export const CREME = '#FAF6EF';
export const GRAFITE = '#1C1B1F';

// Cor por estilo. Os estilos fora da lista pegam uma cor da paleta pelo nome, sempre a mesma.
const COR_ESTILO: Record<string, string> = {
  Rock: '#B3382C', Indie: '#1F7F8E', Choro: '#B87A12', MPB: '#2F8A53', Samba: '#C9591B', Metal: '#44444F', Punk: '#C42A7A',
  Blues: '#2C4E8F', Jazz: '#5B3A8C', Funk: '#8A2FB0', Pop: '#D0407A', Reggae: '#3C8A2E', Forró: '#B26A00', Sertanejo: '#8C5A2B'
};
const PALETA = ['#B3382C', '#1F7F8E', '#B87A12', '#2F8A53', '#C9591B', '#44444F', '#C42A7A', '#2C4E8F', '#5B3A8C', '#3C8A2E', '#8C5A2B', '#0F6E6E'];

export function hashDeTexto(texto: string): number {
  let h = 7;
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function corDoEstilo(estilo: string): string {
  return COR_ESTILO[estilo] ?? PALETA[hashDeTexto(estilo) % PALETA.length];
}

export function iniciaisDaBanda(nome: string): string {
  const palavras = nome.trim().split(/\s+/).filter(p => /[\p{L}\p{N}]/u.test(p));
  if (palavras.length === 0) return '?';
  const ignoradas = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'os', 'as', 'o', 'a']);
  const uteis = palavras.filter(p => !ignoradas.has(p.toLowerCase()));
  const base = uteis.length > 0 ? uteis : palavras;
  const letras = base.length === 1 ? [...base[0]].filter(c => /[\p{L}\p{N}]/u.test(c)).slice(0, 2) : base.slice(0, 2).map(p => [...p].find(c => /[\p{L}\p{N}]/u.test(c)) ?? '');
  return letras.join('').toLocaleUpperCase('pt-BR');
}

export interface DescricaoCapa {
  forma: number;
  giro: 0 | 90 | 180 | 270;
  cor1: string;
  cor2: string;
  iniciais: string;
}

export function descreverCapa(nome: string, estilos: readonly string[]): DescricaoCapa {
  const h = hashDeTexto(nome.trim().toLowerCase());
  const cor1 = corDoEstilo(estilos[0] ?? nome);
  // Sem segundo estilo, a segunda cor sai do nome para que Bandas do mesmo estilo não colidam.
  const desejada = estilos[1] ? corDoEstilo(estilos[1]) : PALETA[(h >>> 5) % PALETA.length];
  const cor2 = desejada !== cor1 ? desejada : PALETA.filter(c => c !== cor1)[(h >>> 5) % (PALETA.length - 1)];
  return {
    forma: h % FORMAS_DE_CAPA,
    giro: ([0, 90, 180, 270] as const)[(h >>> 3) % 4],
    cor1,
    cor2,
    iniciais: iniciaisDaBanda(nome)
  };
}

/** Elemento de SVG descrito como dado, com os atributos no nome do SVG (`stroke-width`, não `strokeWidth`). */
export type AtributosSvg = Record<string, string | number>;
export type ElementoSvg =
  | { tipo: 'rect' | 'circle' | 'path'; atributos: AtributosSvg }
  | { tipo: 'g'; atributos: AtributosSvg; filhos: ElementoSvg[] }
  | { tipo: 'text'; atributos: AtributosSvg; texto: string };

const circulo = (atributos: AtributosSvg): ElementoSvg => ({ tipo: 'circle', atributos });
const retangulo = (atributos: AtributosSvg): ElementoSvg => ({ tipo: 'rect', atributos });
const caminho = (atributos: AtributosSvg): ElementoSvg => ({ tipo: 'path', atributos });
const de = (n: number) => Array.from({ length: n }, (_, i) => i);
const raio = (i: number) => `${50 + 70 * Math.cos((i * Math.PI) / 3)} ${50 + 70 * Math.sin((i * Math.PI) / 3)}`;

function formas(forma: number, a: string, b: string): ElementoSvg[] {
  switch (forma) {
    case 0:
      return de(3).map(i => circulo({ cx: 30 + i * 20, cy: 50, r: 28 - i * 7, fill: i % 2 ? a : b, stroke: CREME, 'stroke-width': 2 }));
    case 1:
      return de(5).map(i => retangulo({ x: i * 20, y: 0, width: 10, height: 100, fill: i % 2 ? b : CREME, opacity: 0.9 }));
    case 2:
      return [
        caminho({ d: 'M0 100A100 100 0 0 1 100 0V100z', fill: b }),
        caminho({ d: 'M0 100A60 60 0 0 1 60 40L100 40V100z', fill: CREME, opacity: 0.9 }),
        circulo({ cx: 25, cy: 25, r: 14, fill: CREME })
      ];
    case 3:
      return de(5).map(i => circulo({ cx: 50, cy: 50, r: 46 - i * 9, fill: 'none', stroke: i % 2 ? CREME : b, 'stroke-width': 5 }));
    case 4:
      return [
        caminho({ d: 'M0 0H100L0 100z', fill: b }),
        circulo({ cx: 68, cy: 68, r: 22, fill: CREME, opacity: 0.92 }),
        circulo({ cx: 68, cy: 68, r: 9, fill: a })
      ];
    case 5:
      return de(4).flatMap(l => de(4).map(c => circulo({ cx: 13 + c * 25, cy: 13 + l * 25, r: (l + c) % 2 ? 6 : 10, fill: (l + c) % 2 ? CREME : b })));
    case 6:
      return [
        ...de(3).map(i => caminho({ d: `M${i * 33} 100L${16 + i * 33} 30L${33 + i * 33} 100z`, fill: i % 2 ? CREME : b, opacity: 0.92 })),
        retangulo({ y: 84, width: 100, height: 16, fill: b })
      ];
    default:
      return [
        ...de(6).map(i => caminho({ d: `M50 50L${raio(i)}L${raio(i + 1)}z`, fill: i % 2 ? b : CREME, opacity: 0.9 })),
        circulo({ cx: 50, cy: 50, r: 16, fill: a })
      ];
  }
}

/** Desenho completo da capa num quadrado de 100 × 100: fundo, forma girada, faixa e iniciais. */
export function desenhoDaCapa(nome: string, estilos: readonly string[]): ElementoSvg[] {
  const d = descreverCapa(nome, estilos);
  return [
    retangulo({ width: 100, height: 100, fill: d.cor1 }),
    { tipo: 'g', atributos: { transform: `rotate(${d.giro} 50 50)` }, filhos: formas(d.forma, d.cor1, d.cor2) },
    retangulo({ x: 0, y: 76, width: 100, height: 24, fill: GRAFITE, opacity: 0.78 }),
    {
      tipo: 'text',
      atributos: { x: 50, y: 94, 'text-anchor': 'middle', 'font-size': 19, 'font-weight': 700, fill: CREME, 'letter-spacing': 2, 'font-family': 'Fraunces' },
      texto: d.iniciais
    }
  ];
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapa texto para HTML ou SVG, em conteúdo ou em atributo entre aspas. */
export const escaparXml = (s: string) => s.replace(/[&<>"']/g, c => ESCAPES[c]);

/** O mesmo desenho como texto SVG, para o servidor. */
export function svgDeElementos(elementos: ElementoSvg[]): string {
  return elementos.map(e => {
    const attrs = Object.entries(e.atributos).map(([k, v]) => ` ${k}="${escaparXml(String(v))}"`).join('');
    if (e.tipo === 'g') return `<g${attrs}>${svgDeElementos(e.filhos)}</g>`;
    if (e.tipo === 'text') return `<text${attrs}>${escaparXml(e.texto)}</text>`;
    return `<${e.tipo}${attrs}/>`;
  }).join('');
}
