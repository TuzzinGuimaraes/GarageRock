// Mural público em lista única ordenada: compatíveis com seu perfil no topo + Filtros em folha + FAB "+ Nova banda".
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus, SlidersHorizontal, Sparkles } from 'lucide-react';
import { ESTILOS, INSTRUMENTOS } from '@shared/catalogo';
import type { AnuncioResumo } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { ehAppInstalado } from '../lib/formato.ts';
import { tempoRelativo } from '@shared/tempo';
import { Folha } from '../components/Folha.tsx';
import { Capa } from '../components/Capa.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { IconeInstrumento } from '../components/IconeInstrumento.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export function MuralPage() {
  const { usuario } = useSessao();
  const [instrumento, setInstrumento] = useState('');
  const [estilo, setEstilo] = useState('');
  const [filtrosAberto, setFiltrosAberto] = useState(false);

  const { data: anuncios, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: qk.anuncios(instrumento, estilo),
    queryFn: () => {
      const q = new URLSearchParams();
      if (instrumento) q.set('instrumento', instrumento);
      if (estilo) q.set('estilo', estilo);
      return api.get<AnuncioResumo[]>('/api/anuncios' + (q.size ? '?' + q.toString() : ''));
    },
    staleTime: 20_000,
    placeholderData: keepPreviousData
  });

  const qtdFiltros = (instrumento ? 1 : 0) + (estilo ? 1 : 0);
  const instrumentosDoUsuario = usuario?.instrumentos;
  const meusInsts = useMemo(() => instrumentosDoUsuario || [], [instrumentosDoUsuario]);

  const ehCompativel = (a: AnuncioResumo) => {
    if (!usuario || a.autor.id === usuario.id) return false;
    return a.formacaoAberta || a.vagasAbertas.some(v => meusInsts.includes(v.instrumento));
  };

  // Ordenação estável: compatíveis com o perfil no topo, mantendo mais recentes primeiro em cada grupo.
  const { ordenados, qtdCompativeis } = useMemo(() => {
    if (!anuncios) return { ordenados: [] as AnuncioResumo[], qtdCompativeis: 0 };
    if (!usuario) return { ordenados: anuncios, qtdCompativeis: 0 };
    const comp: AnuncioResumo[] = [];
    const outros: AnuncioResumo[] = [];
    for (const a of anuncios) {
      if (a.autor.id !== usuario.id && (a.formacaoAberta || a.vagasAbertas.some(v => meusInsts.includes(v.instrumento)))) {
        comp.push(a);
      } else {
        outros.push(a);
      }
    }
    return { ordenados: [...comp, ...outros], qtdCompativeis: comp.length };
  }, [anuncios, usuario, meusInsts]);

  return (
    <div className="grid gap-3 pt-3.5 pb-14">
      <h1 className="sr-only" tabIndex={-1} data-foco="">Mural</h1>

      {!usuario && (
        <section aria-label="Sobre o Garage Rock" className="cartaz grid gap-1 rounded-lg p-4">
          <p className="font-display text-[1.15rem] font-semibold leading-snug text-forte">Ache ou forme uma banda para tocar junto, ao vivo.</p>
          <p className="text-[0.86rem] text-suave">O Mural abaixo é aberto a todos. Com uma conta você se candidata, conversa com a banda e marca ensaios.</p>
        </section>
      )}

      {/* Barra superior enxuta: contagem/contexto + botão único Filtros */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 text-[0.82rem] text-suave">
          {anuncios ? (
            qtdFiltros > 0 ? (
              <span className="truncate">
                {[instrumento, estilo].filter(Boolean).join(' · ')} ({ordenados.length})
              </span>
            ) : (
              <span className="flex flex-wrap items-center gap-x-1.5">
                <span>{ordenados.length} anúncio{ordenados.length === 1 ? '' : 's'}</span>
                {qtdCompativeis > 0 && (
                  <span className="font-semibold text-marca-texto">
                    · {qtdCompativeis} para seu perfil
                  </span>
                )}
                {isFetching && !isLoading && <span>· atualizando…</span>}
              </span>
            )
          ) : (
            <span>Carregando mural…</span>
          )}
        </div>

        <div className="flex flex-none items-center gap-2">
          {qtdFiltros > 0 && (
            <button
              type="button"
              onClick={() => { setInstrumento(''); setEstilo(''); }}
              className="text-[0.82rem] font-bold text-marca-texto"
            >
              Limpar
            </button>
          )}
          <button
            type="button"
            aria-label={qtdFiltros ? `Filtros (${qtdFiltros} ativos)` : 'Filtros'}
            onClick={() => setFiltrosAberto(true)}
            className={`btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-[0.82rem] font-semibold ${
              qtdFiltros
                ? 'border-marca bg-marca-tint text-marca-texto'
                : 'border-borda bg-superficie text-texto'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Filtros{qtdFiltros ? ` (${qtdFiltros})` : ''}</span>
          </button>
        </div>
      </div>

      {/* Lista única do mural */}
      {isLoading ? (
        <SkeletonLista n={4} />
      ) : error ? (
        <EstadoErro mensagem={erroDe(error)} aoTentar={() => { void refetch(); }} />
      ) : ordenados.length > 0 ? (
        <ul className="grid gap-2.5">
          {ordenados.map((a, idx) => {
            const comp = ehCompativel(a);
            const divisorOutros = qtdCompativeis > 0 && idx === qtdCompativeis;
            return (
              <li key={a.id} className="grid gap-2.5">
                {divisorOutros && (
                  <div className="flex items-center gap-2.5 pt-2">
                    <span className="text-[0.72rem] font-bold uppercase tracking-wider text-suave">Outras bandas</span>
                    <span className="h-px flex-1 bg-borda" aria-hidden="true" />
                  </div>
                )}
                <CartaoAnuncio
                  anuncio={a}
                  meuId={usuario?.id}
                  compativel={comp}
                  meusInsts={meusInsts}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <EstadoVazio
          titulo={qtdFiltros ? 'Nenhuma banda com esses filtros' : 'Nenhum anúncio publicado ainda'}
          texto={qtdFiltros
            ? 'Tente remover algum filtro para ver mais bandas.'
            : 'Seja o primeiro a montar ou completar uma banda por aqui.'}
        >
          {qtdFiltros > 0 && (
            <button
              type="button"
              onClick={() => { setInstrumento(''); setEstilo(''); }}
              className="btn-tactil mt-1 min-h-[44px] rounded-lg bg-marca-tint px-4 text-[0.88rem] font-bold text-marca-texto"
            >
              Ver todas as bandas
            </button>
          )}
        </EstadoVazio>
      )}

      {!ehAppInstalado() && (
        <p className="pt-1 text-center text-[0.84rem] text-suave">
          <Link to="/instalar" className="font-semibold text-marca-texto underline">Instalar no celular</Link>
        </p>
      )}

      {/* Botão flutuante "+ Nova banda": só com conta (o visitante tem "Criar conta" na navegação). */}
      {usuario && (
        <div className="pointer-events-none fixed bottom-[calc(var(--abas)+14px+env(safe-area-inset-bottom))] left-0 right-0 z-10">
          <div className="mx-auto flex max-w-[520px] justify-end px-4">
            <Link
              to="/publicar"
              className="btn-tactil pointer-events-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca no-underline shadow-lg"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nova banda</span>
            </Link>
          </div>
        </div>
      )}

      {/* Folha única de Filtros (Instrumento + Estilo) */}
      {filtrosAberto && (
        <Folha titulo="Filtrar mural" compacta aoFechar={() => setFiltrosAberto(false)}>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Instrumento</span>
              <div className="flex flex-wrap gap-1.5">
                {['', ...INSTRUMENTOS].map(inst => {
                  const ativo = instrumento === inst;
                  return (
                    <button
                      key={inst || '_all'}
                      type="button"
                      aria-pressed={ativo}
                      onClick={() => setInstrumento(inst)}
                      className={`btn-tactil min-h-[44px] rounded-lg border px-3 text-[0.85rem] font-semibold ${
                        ativo
                          ? 'border-marca bg-marca text-sobre-marca'
                          : 'border-borda bg-alta text-forte'
                      }`}
                    >
                      {inst || 'Qualquer'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-2">
              <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Estilo</span>
              <div className="flex flex-wrap gap-1.5">
                {['', ...ESTILOS].map(est => {
                  const ativo = estilo === est;
                  return (
                    <button
                      key={est || '_all'}
                      type="button"
                      aria-pressed={ativo}
                      onClick={() => setEstilo(est)}
                      className={`btn-tactil min-h-[44px] rounded-lg border px-3 text-[0.85rem] font-semibold ${
                        ativo
                          ? 'border-marca bg-marca text-sobre-marca'
                          : 'border-borda bg-alta text-forte'
                      }`}
                    >
                      {est || 'Todos'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => { setInstrumento(''); setEstilo(''); setFiltrosAberto(false); }}
                className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent font-semibold text-forte"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={() => setFiltrosAberto(false)}
                className="btn-tactil min-h-[44px] rounded-xl bg-marca font-bold text-sobre-marca"
              >
                Ver resultados
              </button>
            </div>
          </div>
        </Folha>
      )}
    </div>
  );
}

function CartaoAnuncio({
  anuncio: a, meuId, compativel, meusInsts
}: {
  anuncio: AnuncioResumo;
  meuId?: number;
  compativel: boolean;
  meusInsts: string[];
}) {
  const vagas = a.formacaoAberta ? ['Qualquer instrumento'] : a.vagasAbertas.map(v => v.instrumento);
  const meu = meuId === a.autor.id;
  const resumoMeta = [a.estilos.join(', '), a.frequencia, a.objetivo].filter(Boolean).join(' · ');

  return (
    <Link
      to={`/anuncio/${a.id}`}
      className={`btn-tactil flex items-start gap-3.5 rounded-xl px-3.5 py-3 text-inherit no-underline ${
        compativel ? 'card-compativel' : 'border border-borda bg-superficie'
      }`}
    >
      <Capa nome={a.titulo} estilos={a.estilos} tamanho="media" />
      <span className="grid min-w-0 flex-1 gap-1.5">
        {compativel && (
          <span className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-marca-tint px-2 py-0.5 text-[0.72rem] font-bold text-marca-texto">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Para seu perfil
            </span>
            <span className="text-[0.78rem] text-suave">{tempoRelativo(a.publicadoEm, Date.now())}</span>
          </span>
        )}

        <span className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-display text-[1.12rem] font-semibold leading-snug text-forte">{a.titulo}</span>
            {meu && (
              <span className="flex-none rounded bg-alta px-1.5 py-0.5 text-[0.68rem] font-bold text-suave">Seu</span>
            )}
          </span>
          {!compativel && (
            <span className="flex-none text-[0.78rem] text-suave">{tempoRelativo(a.publicadoEm, Date.now())}</span>
          )}
        </span>

        <span className="truncate text-[0.84rem] text-suave">{resumoMeta}</span>

        <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {vagas.map((inst, i) => {
            const match = compativel && (a.formacaoAberta || meusInsts.includes(inst));
            return (
              <span
                key={i}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[0.82rem] font-semibold ${
                  match ? 'bg-marca text-sobre-marca' : 'bg-alta text-forte'
                }`}
              >
                <IconeInstrumento nome={inst} className="h-3.5 w-3.5" />
                {inst}
              </span>
            );
          })}
        </span>
      </span>
    </Link>
  );
}
