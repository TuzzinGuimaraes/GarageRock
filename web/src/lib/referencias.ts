// Detecção de plataforma e rótulo legível para links de referências musicais e gravações.
export type PlataformaReferencia =
  | 'YouTube'
  | 'Cifra Club'
  | 'Spotify'
  | 'Instagram'
  | 'SoundCloud'
  | 'TikTok'
  | 'Bandcamp'
  | 'Link';

const REGRAS: { plataforma: Exclude<PlataformaReferencia, 'Link'>; dominios: string[] }[] = [
  { plataforma: 'YouTube', dominios: ['youtube.com', 'youtu.be'] },
  { plataforma: 'Cifra Club', dominios: ['cifraclub.com.br', 'cifraclub.com'] },
  { plataforma: 'Spotify', dominios: ['spotify.com'] },
  { plataforma: 'Instagram', dominios: ['instagram.com', 'instagr.am'] },
  { plataforma: 'SoundCloud', dominios: ['soundcloud.com'] },
  { plataforma: 'TikTok', dominios: ['tiktok.com'] },
  { plataforma: 'Bandcamp', dominios: ['bandcamp.com'] }
];

const CAMINHOS_GENERICOS = new Set(['', '/', '/watch', '/embed', '/shorts', '/share']);

function casaDominio(host: string, dominio: string): boolean {
  return host === dominio || host.endsWith(`.${dominio}`);
}

export function detectarPlataforma(url: string): PlataformaReferencia {
  try {
    const host = new URL(url).hostname.toLowerCase();
    for (const regra of REGRAS) {
      if (regra.dominios.some(d => casaDominio(host, d))) return regra.plataforma;
    }
  } catch {
    return 'Link';
  }
  return 'Link';
}

export function rotuloReferencia(url: string, titulo: string): string {
  const limpo = titulo.trim();
  if (limpo) return limpo;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, '');
    const caminho = u.pathname.replace(/\/+$/, '');
    if (!CAMINHOS_GENERICOS.has(caminho) && caminho.length <= 32) {
      return `${host}${caminho}`;
    }
    return host;
  } catch {
    return url;
  }
}
