// Capa gerada por Banda: determinística a partir do nome e dos estilos, sem imagem (direção "Disco & Capa", ticket 09).
export const FORMAS_DE_CAPA = 8;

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
