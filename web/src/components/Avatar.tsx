import { fotoUrl } from '../lib/formato.ts';

interface Props {
  pessoa: { id: number; nome?: string; temFoto?: boolean; fotoVersao?: number };
  tamanho?: 'mini' | 'pequeno' | 'normal' | 'grande';
  srcOverride?: string | null;
}

const TAMANHOS = {
  mini: 'h-6 w-6 text-[0.75rem]',
  pequeno: 'h-7 w-7 text-[0.75rem]',
  normal: 'h-9 w-9 text-[0.84rem]',
  grande: 'h-20 w-20 text-[1.9rem]'
};

export function Avatar({ pessoa, tamanho = 'normal', srcOverride }: Props) {
  const inicial = (pessoa?.nome || '?').trim()[0]?.toUpperCase() || '?';
  const url = srcOverride !== undefined ? srcOverride : fotoUrl(pessoa);
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center overflow-hidden rounded-full bg-marca font-bold text-sobre-marca ${TAMANHOS[tamanho]}`}
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : inicial}
    </span>
  );
}
