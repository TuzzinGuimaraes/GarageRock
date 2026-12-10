// Ícone por instrumento: lucide onde existe e SVGs próprios (traço 2, 24 px) para o resto do catálogo.
import type { ReactNode } from 'react';
import { Disc3, Drum, Guitar, Mic, Music, Piano } from 'lucide-react';

type Props = { nome: string; className?: string };

const TRACO = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Svg({ className, children }: { className?: string; children: ReactNode }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className={className} {...TRACO}>{children}</svg>;
}

export function IconeInstrumento({ nome, className = 'h-4 w-4' }: Props) {
  const l = { className, strokeWidth: 2, 'aria-hidden': true } as const;
  switch (nome) {
    case 'Voz': return <Mic {...l} />;
    case 'Guitarra': case 'Violão': case 'Baixo': case 'Ukulele': case 'Bandolim': case 'Contrabaixo acústico': return <Guitar {...l} />;
    case 'Bateria': return <Drum {...l} />;
    case 'Teclado': case 'Piano': return <Piano {...l} />;
    case 'DJ / eletrônicos': return <Disc3 {...l} />;
    case 'Pandeiro':
      return <Svg className={className}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2" /></Svg>;
    case 'Cavaquinho':
      return <Svg className={className}><ellipse cx="9" cy="15" rx="5" ry="4.5" transform="rotate(-45 9 15)" /><path d="M12.5 11.5 20 4M18 3l3 3" /><circle cx="9" cy="15" r="1" /></Svg>;
    case 'Flauta': case 'Clarinete':
      return <Svg className={className}><path d="M3 18 18 3l3 3L6 21z" /><circle cx="9" cy="15" r=".6" /><circle cx="12" cy="12" r=".6" /><circle cx="15" cy="9" r=".6" /></Svg>;
    case 'Saxofone': case 'Trompete': case 'Trombone':
      return <Svg className={className}><path d="M3 9v6l8-1.5v-3zM11 10.5l7-4v11l-7-4M18 9.5c2 .8 3 1.5 3 2.5s-1 1.7-3 2.5" /></Svg>;
    case 'Violino': case 'Violoncelo':
      return <Svg className={className}><path d="M9 4h6M12 4v3M9 9c-2 0-3 1.5-3 3 0 1 .5 1.7 1 2-1 .5-2 1.5-2 3 0 2 2 4 5 4s5-2 5-4c0-1.5-1-2.5-2-3 .5-.3 1-1 1-2 0-1.5-1-3-3-3" /><path d="M5 20 19 6" /></Svg>;
    case 'Sanfona':
      return <Svg className={className}><rect x="3" y="6" width="5" height="12" rx="1" /><rect x="16" y="6" width="5" height="12" rx="1" /><path d="M8 8v8M10 7v10M12 7v10M14 7v10M16 8v8" /></Svg>;
    case 'Triângulo':
      return <Svg className={className}><path d="M12 4 3 19h18z" /><path d="M16 4h4" /></Svg>;
    case 'Percussão': case 'Zabumba': case 'Alfaia':
      return <Svg className={className}><ellipse cx="12" cy="8" rx="8" ry="3" /><path d="M4 8v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8M7 11l3 6M17 11l-3 6" /></Svg>;
    default: return <Music {...l} />;
  }
}
