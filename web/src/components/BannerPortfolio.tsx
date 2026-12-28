// Cartão compacto de autoria e link do portfólio para as telas sem sessão (Entrar, Criar conta).
import { ExternalLink } from 'lucide-react';
import { AUTORIA, URL_PORTFOLIO } from '@shared/autoria';

export function BannerPortfolio() {
  return (
    <aside
      aria-label="Sobre o autor"
      className="mt-1 rounded-xl border border-borda bg-superficie px-4 py-3.5"
    >
      <div className="flex flex-col gap-2">
        <span className="inline-flex items-center gap-2 text-[0.92rem] font-bold text-forte">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-marca" />
          {AUTORIA.convite}
        </span>
        <p className="text-[0.82rem] leading-relaxed text-suave">{AUTORIA.descricao}</p>
        <a
          href={URL_PORTFOLIO}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-tactil inline-flex min-h-[44px] w-fit items-center gap-2 rounded-lg bg-marca px-4 py-2 text-[0.86rem] font-bold text-sobre-marca no-underline transition-colors hover:bg-marca-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-texto focus-visible:ring-offset-2 focus-visible:ring-offset-superficie"
        >
          <span>{AUTORIA.cta}</span>
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
