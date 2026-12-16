// Lista de referências musicais e gravações próprias com ícone da plataforma e selo de destaque.
import { AudioLines, Disc3, ExternalLink, Music2, Play, Video, type LucideIcon } from 'lucide-react';
import type { Referencia } from '@shared/tipos';
import { detectarPlataforma, rotuloReferencia, type PlataformaReferencia } from '../lib/referencias.ts';

const TIPO_REF = { referencia: 'Referência', gravacao: 'Gravação própria' } as const;

const ICONES_PLATAFORMA: Record<PlataformaReferencia, LucideIcon> = {
  YouTube: Play,
  'Cifra Club': Music2,
  Spotify: Music2,
  Instagram: Video,
  SoundCloud: AudioLines,
  TikTok: Video,
  Bandcamp: Disc3,
  Link: ExternalLink
};

export function ListaReferencias({ lista }: { lista: Referencia[] }) {
  if (!lista?.length) return null;
  return (
    <ul className="mt-2 grid gap-2" aria-label="Links de referências e gravações">
      {lista.map((r, i) => {
        const plataforma = detectarPlataforma(r.url);
        const Icone = ICONES_PLATAFORMA[plataforma];
        const gravacao = r.tipo === 'gravacao';
        return (
          <li key={`${r.url}-${i}`}>
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className={`btn-tactil flex min-h-[44px] items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-inherit no-underline ${
                gravacao ? 'border-marca/45 bg-marca-card' : 'border-borda bg-superficie'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`grid h-8 w-8 flex-none place-items-center rounded-lg ${
                    gravacao ? 'bg-marca-tint text-marca-texto' : 'bg-alta text-texto'
                  }`}
                >
                  <Icone className="h-4 w-4" />
                </span>
                <span className="grid min-w-0">
                  <span className="truncate text-[0.88rem] font-semibold text-forte">
                    {rotuloReferencia(r.url, r.titulo)}
                  </span>
                  <span className="truncate text-[0.75rem] text-suave">{plataforma}</span>
                </span>
              </span>
              <span className="flex flex-none items-center gap-1.5">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[0.75rem] ${
                    gravacao
                      ? 'bg-marca-tint font-bold text-marca-texto'
                      : 'bg-alta font-semibold text-suave'
                  }`}
                >
                  {TIPO_REF[r.tipo]}
                </span>
                <ExternalLink className="h-3.5 w-3.5 flex-none text-suave" aria-hidden="true" />
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
