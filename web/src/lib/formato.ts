// Formatação de datas, helpers de aparelho e compressão de foto no cliente.
export const juntar = (xs: string[]) => xs.length < 2 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' e ' + xs.at(-1);

export function tempo(ms: number): string {
  const d = (Date.now() - ms) / 60_000;
  if (d < 1) return 'agora';
  if (d < 60) return `há ${Math.floor(d)} min`;
  if (d < 1440) return `há ${Math.floor(d / 60)} h`;
  if (d < 2880) return 'ontem';
  if (d < 43_200) return `há ${Math.floor(d / 1440)} dias`;
  return new Date(ms).toLocaleDateString('pt-BR');
}

export const dataCurta = (ms: number) =>
  new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

export function ehAppInstalado(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith('android-app://');
}

export function fotoUrl(pessoa: { id: number; temFoto?: boolean; fotoVersao?: number }): string | null {
  if (!pessoa?.temFoto) return null;
  return `/api/perfis/${pessoa.id}/foto${pessoa.fotoVersao ? `?v=${pessoa.fotoVersao}` : ''}`;
}

export async function prepararFoto(arquivo: File): Promise<string> {
  const bitmap = await createImageBitmap(arquivo);
  try {
    const escala = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const q of [0.85, 0.7, 0.55]) {
      const url = canvas.toDataURL('image/jpeg', q);
      if (url.length * 0.75 < 290 * 1024) return url;
    }
    throw new Error('Não foi possível reduzir a foto. Tente outra imagem.');
  } finally {
    bitmap.close?.();
  }
}
