// Mural público com filtros em folha inferior (sem localStorage) e cache instantâneo TanStack Query.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { ESTILOS, INSTRUMENTOS } from '@shared/catalogo';
import type { AnuncioResumo } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { ehAppInstalado, tempo } from '../lib/formato.ts';
import { Folha } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

type FiltroAberto = 'instrumento' | 'estilo' | null;

export function MuralPage() {
  const { usuario } = useSessao();
  const [instrumento, setInstrumento] = useState('');
  const [estilo, setEstilo] = useState('');
  const [picker, setPicker] = useState<FiltroAberto>(null);

  const { data: anuncios, isLoading, isFetching, error } = useQuery({
    queryKey: qk.anuncios(instrumento, estilo),
    queryFn: () => {
      const q = new URLSearchParams();
      if (instrumento) q.set('instrumento', instrumento);
      if (estilo) q.set('estilo', estilo);
      return api.get<AnuncioResumo[]>('/api/anuncios' + (q.size ? '?' + q : ''));
    },
    staleTime: 20_000,
    placeholderData: keepPreviousData
  });

  const temFiltro = Boolean(instrumento || estilo);

  return (
    <div className="grid gap-2.5 pt-3.5">
      <h1 className="sr-only" tabIndex={-1} data-foco="">Mural</h1>

      <div role="search" aria-label="Filtrar anúncios" className="grid gap-2">
        <div className="grid grid-cols-2 gap-2">
          <BotaoFiltro
            rotulo="Instrumento"
            valor={instrumento || 'Qualquer'}
            ativo={Boolean(instrumento)}
            onClick={() => setPicker('instrumento')}
          />
          <BotaoFiltro
            rotulo="Estilo"
            valor={estilo || 'Todos'}
            ativo={Boolean(estilo)}
            onClick={() => setPicker('estilo')}
          />
        </div>
        {temFiltro && (
          <button
            type="button"
            onClick={() => { setInstrumento(''); setEstilo(''); }}
            className="inline-flex min-h-11 w-fit items-center font-bold text-acento underline"
          >
            Limpar filtros
          </button>
        )}
      </div>

      {usuario ? (
        <Link
          to="/publicar"
          className="btn-tactil flex min-h-11 w-full items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline"
        >
          + Publicar anúncio
        </Link>
      ) : (
        <p className="text-[0.92rem] text-suave">
          Quer publicar ou se candidatar?{' '}
          <Link to="/cadastro" className="font-bold text-acento underline">Crie sua conta</Link>.
        </p>
      )}

      {anuncios && (
        <p className="text-[0.9rem] text-suave">
          {anuncios.length} anúncio{anuncios.length === 1 ? '' : 's'} · mais recentes primeiro
          {isFetching && !isLoading ? ' · atualizando…' : ''}
        </p>
      )}

      {isLoading ? (
        <SkeletonLista n={3} />
      ) : error ? (
        <p className="my-4 text-suave">{erroDe(error)}</p>
      ) : anuncios && anuncios.length > 0 ? (
        <ul className="grid gap-2.5">
          {anuncios.map(a => (
            <li key={a.id}>
              <CartaoAnuncio anuncio={a} meuId={usuario?.id} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="my-4 text-suave">
          {temFiltro
            ? 'Nenhum anúncio com esses filtros. Tente limpar os filtros.'
            : 'Nenhum anúncio publicado ainda. Seja o primeiro a começar uma banda!'}
        </p>
      )}

      {!ehAppInstalado() && (
        <p className="mt-1 text-[0.92rem] text-suave">
          <Link to="/instalar" className="font-bold text-acento underline">Instalar no celular</Link>
        </p>
      )}

      {picker && (
        <Folha
          titulo={`Filtrar por ${picker === 'instrumento' ? 'instrumento' : 'estilo'}`}
          compacta
          aoFechar={() => setPicker(null)}
        >
          <div className="grid gap-1.5">
            {(picker === 'instrumento'
              ? [['', 'Qualquer'], ...INSTRUMENTOS.map(x => [x, x])]
              : [['', 'Todos'], ...ESTILOS.map(x => [x, x])]
            ).map(([val, texto]) => {
              const ativo = (picker === 'instrumento' ? instrumento : estilo) === val;
              return (
                <button
                  key={val || '_all'}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => {
                    if (picker === 'instrumento') setInstrumento(val);
                    else setEstilo(val);
                    setPicker(null);
                  }}
                  className={`btn-tactil flex min-h-[46px] w-full items-center justify-between rounded-[10px] border px-3.5 py-2 text-left font-semibold ${
                    ativo ? 'border-tinta bg-tinta font-extrabold text-papel' : 'border-borda bg-cartao text-tinta'
                  }`}
                >
                  <span>{texto}</span>
                  {ativo && <span aria-hidden="true">✓</span>}
                </button>
              );
            })}
          </div>
        </Folha>
      )}
    </div>
  );
}

function BotaoFiltro({ rotulo, valor, ativo, onClick }: { rotulo: string; valor: string; ativo: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`${rotulo}: ${valor}`}
      onClick={onClick}
      className={`btn-tactil grid min-h-[54px] gap-0.5 rounded-[10px] px-3 py-2 text-left ${
        ativo ? 'border-2 border-tinta bg-[#fff9e8]' : 'border-[1.5px] border-[#8b8170] bg-cartao'
      }`}
    >
      <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">{rotulo}</span>
      <span className="flex items-center justify-between gap-1 font-bold">
        <span className="truncate">{valor}</span>
        <ChevronDown className="h-4 w-4 flex-none text-suave" aria-hidden="true" />
      </span>
    </button>
  );
}

function CartaoAnuncio({ anuncio: a, meuId }: { anuncio: AnuncioResumo; meuId?: number }) {
  const procura = a.formacaoAberta ? ['Qualquer instrumento'] : a.vagasAbertas.map(v => v.instrumento);
  return (
    <Link
      to={`/anuncio/${a.id}`}
      className="btn-tactil grid gap-1.5 rounded-[10px] border border-borda border-l-[6px] border-l-tinta bg-cartao px-3.5 py-3 text-inherit no-underline"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-condensada text-[1.4rem] font-extrabold leading-[1.1]">{a.titulo}</span>
        <span className="flex-none text-[0.88rem] text-suave">{tempo(a.publicadoEm)}</span>
      </span>
      <span className="text-[0.93rem] text-suave">{a.estilos.join(', ')}</span>
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="min-w-[62px] text-[0.72rem] font-extrabold uppercase tracking-wider text-suave">Procura</span>
        {procura.map((inst, i) => (
          <span key={i} className="rounded-md border-2 border-dashed border-acento bg-white px-2 py-0.5 text-[0.9rem] font-extrabold text-acento">
            + {inst}
          </span>
        ))}
      </span>
      {a.jaTem.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5 text-[0.9rem] text-suave">
          <span className="min-w-[62px] text-[0.72rem] font-extrabold uppercase tracking-wider">Já tem</span>
          <span>{a.jaTem.join(' · ')}</span>
        </span>
      )}
      {meuId === a.autor.id && <span className="text-[0.85rem] font-extrabold text-acento">Seu anúncio</span>}
    </Link>
  );
}
