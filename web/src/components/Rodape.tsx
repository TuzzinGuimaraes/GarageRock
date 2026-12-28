// Rodapé padrão full-width do Garage Rock: sobre o produto, recursos reais do app e destaque de autoria/portfólio.
import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { AUTORIA, NOTA_RODAPE, RECURSOS_APP, URL_PORTFOLIO } from '@shared/autoria';
import { useSessao } from '../lib/sessao.ts';

interface LinkRapido {
  para: string;
  nome: string;
}

export function Rodape({ comAbasMoveis = false }: { comAbasMoveis?: boolean }) {
  const { usuario } = useSessao();
  const ehMenor = usuario?.faixaEtaria === 'menor';

  const linksRapidos: LinkRapido[] = usuario
    ? ehMenor
      ? [
          { para: '/', nome: 'Início' },
          { para: '/ensaios', nome: 'Ensaios' },
          { para: '/meus-anuncios', nome: 'Bandas' }
        ]
      : [
          { para: '/', nome: 'Início' },
          { para: '/mural', nome: 'Mural' },
          { para: '/ensaios', nome: 'Ensaios' },
          { para: '/conversas', nome: 'Conversas' },
          { para: '/meus-anuncios', nome: 'Bandas' }
        ]
    : [
        { para: '/mural', nome: 'Mural' },
        { para: '/entrar', nome: 'Entrar' },
        { para: '/cadastro', nome: 'Criar conta' },
        { para: '/instalar', nome: 'Instalar' }
      ];

  const recursos = RECURSOS_APP.filter(r => !ehMenor || !r.soAdulto);

  return (
    <footer
      className={`no-print w-full border-t border-borda bg-superficie text-suave ${
        comAbasMoveis ? 'pb-[calc(var(--abas)+env(safe-area-inset-bottom))] lg:pb-0' : ''
      }`}
    >
      <div className="w-full px-4 py-6 lg:px-8">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-12 md:gap-6">
          <div className="flex flex-col gap-1.5 md:col-span-4">
            <Link
              to="/"
              className="flex min-h-[44px] w-fit items-center gap-2 rounded-md text-forte no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-texto"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-marca text-[0.78rem] font-extrabold tracking-tight text-sobre-marca">
                GR
              </span>
              <span className="font-display text-[1.05rem] font-bold tracking-tight">Garage Rock</span>
            </Link>
            <p className="max-w-md text-[0.84rem] leading-snug text-suave">{AUTORIA.sobreProjeto}</p>
            <nav aria-label="Links do rodapé" className="flex flex-wrap gap-x-4 gap-y-0 text-[0.82rem] font-semibold">
              {linksRapidos.map(item => (
                <Link
                  key={item.para}
                  to={item.para}
                  className="inline-flex min-h-[44px] items-center rounded-sm text-suave no-underline transition-colors hover:text-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-texto"
                >
                  {item.nome}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex flex-col gap-1.5 md:col-span-4">
            <h2 className="font-sans text-[0.75rem] font-bold uppercase tracking-wider text-forte">Recursos do app</h2>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 md:grid-cols-1 lg:grid-cols-2">
              {recursos.map(recurso => (
                <li key={recurso.nome}>
                  <Link
                    to={ehMenor && recurso.paraMenor ? recurso.paraMenor : recurso.para}
                    className="group flex min-h-[44px] flex-col justify-center rounded-md no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-texto"
                  >
                    <span className="text-[0.84rem] font-semibold text-texto transition-colors group-hover:text-marca-texto">
                      {recurso.nome}
                    </span>
                    <span className="text-[0.75rem] leading-tight text-suave">{recurso.uso}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-borda bg-fundo/70 p-4 md:col-span-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-[0.96rem] font-bold leading-snug text-forte">{AUTORIA.convite}</h2>
              <p className="text-[0.82rem] leading-snug text-suave">{AUTORIA.descricao}</p>
            </div>
            <a
              href={URL_PORTFOLIO}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-tactil inline-flex min-h-[44px] w-fit items-center justify-center gap-2 rounded-lg bg-marca px-4 py-2 text-[0.86rem] font-bold text-sobre-marca no-underline transition-colors hover:bg-marca-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-texto focus-visible:ring-offset-2 focus-visible:ring-offset-superficie"
            >
              <span>{AUTORIA.cta}</span>
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      <div className="w-full border-t border-borda/60 bg-nav/60 px-4 py-0.5 text-[0.75rem] lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <span className="pt-2 text-suave sm:pt-0">{NOTA_RODAPE}</span>
          <a
            href={URL_PORTFOLIO}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] w-fit items-center text-[0.75rem] font-semibold text-suave no-underline transition-colors hover:text-forte focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-texto"
          >
            Feito por {AUTORIA.autor}
          </a>
        </div>
      </div>
    </footer>
  );
}
