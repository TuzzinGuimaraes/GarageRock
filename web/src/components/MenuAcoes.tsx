// Menu "···" de uma linha: guarda as ações secundárias para a principal ser a única de cor cheia (triagem, ticket 10).
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';

export type ItemMenu = { rotulo: string; aoEscolher?: () => void; para?: string; perigo?: boolean };

export function MenuAcoes({ rotulo, itens }: { rotulo: string; itens: ItemMenu[] }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (raiz.current && !raiz.current.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);

  const estilo = (perigo?: boolean) => `btn-tactil flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-[0.88rem] font-bold no-underline ${
    perigo ? 'text-erro hover:bg-erro-tint' : 'text-forte hover:bg-alta'
  }`;

  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        aria-label={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={id}
        onClick={() => setAberto(v => !v)}
        className="btn-tactil grid h-12 w-12 place-items-center rounded-lg border-2 border-forte bg-transparent text-forte"
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>
      {aberto && (
        <ul id={id} role="menu" className="absolute right-0 top-[calc(100%+4px)] z-30 grid w-[min(270px,78vw)] gap-0.5 rounded-lg border-2 border-forte bg-superficie p-1 shadow-lg">
          {itens.map(item => (
            <li key={item.rotulo} role="none">
              {item.para ? (
                <Link role="menuitem" to={item.para} onClick={() => setAberto(false)} className={estilo(item.perigo)}>{item.rotulo}</Link>
              ) : (
                <button type="button" role="menuitem" onClick={() => { setAberto(false); item.aoEscolher?.(); }} className={estilo(item.perigo)}>{item.rotulo}</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
