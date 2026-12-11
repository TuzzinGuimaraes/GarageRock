// Mural público em lista única ordenada: compatíveis com seu perfil no topo + Filtros em folha + "+ Nova banda" discreto no topo.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, MapPin, Plus, SlidersHorizontal, Sparkles } from 'lucide-react';
import { ESTILOS, INSTRUMENTOS, NIVEL_QUALQUER, REGIOES, type Regiao, type TurnoDisponibilidade } from '@shared/catalogo';
import type { AnuncioResumo } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useQueryClient } from '@tanstack/react-query';
import { guardarRegiaoDoVisitante, regiaoDoVisitante } from '../lib/regiao.ts';
import { salvarLocalizacao } from '../lib/localizacao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ehAppInstalado } from '../lib/formato.ts';
import { tempoRelativo } from '@shared/tempo';
import { Folha } from '../components/Folha.tsx';
import { Capa } from '../components/Capa.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { IconeInstrumento } from '../components/IconeInstrumento.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { SeletorRegiao } from '../components/SeletorRegiao.tsx';
import { ChipsDisponibilidade } from '../components/SeletorDisponibilidade.tsx';
import { useEstouDisponivel } from '../components/CartaoEstouDisponivel.tsx';

export function MuralPage() {
  const { usuario, carregando } = useSessao();
  const ofertaQuery = useEstouDisponivel(Boolean(usuario));
  const [instrumento, setInstrumento] = useState('');
  const [estilo, setEstilo] = useState('');
  const [filtrosAberto, setFiltrosAberto] = useState(false);
  const [regiaoAberta, setRegiaoAberta] = useState(false);
  const [regiaoVisitante, setRegiaoVisitante] = useState<Regiao | ''>(regiaoDoVisitante);
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [params, setParams] = useSearchParams();
  const regiaoDoLink = params.get('regiao');

  // Link da Escola parceira (/mural?regiao=...): o visitante passa a ver primeiro aquela Região, guardada neste aparelho.
  // Quem tem conta segue com a Região do perfil. O parâmetro sai da URL para a escolha seguinte valer.
  useEffect(() => {
    if (carregando || regiaoDoLink === null) return;
    const valida = REGIOES.find(r => r === regiaoDoLink);
    if (valida && !usuario) {
      guardarRegiaoDoVisitante(valida);
      setRegiaoVisitante(valida);
    }
    setParams(p => { p.delete('regiao'); return p; }, { replace: true });
  }, [carregando, regiaoDoLink, usuario, setParams]);
  // A Região só ordena o Mural: quem tem conta usa a do perfil; o visitante, a que escolheu e ficou neste aparelho.
  const regiaoDeReferencia: Regiao | '' = usuario ? (usuario.regiao ?? '') : regiaoVisitante;

  const escolherRegiao = async (r: Regiao | '') => {
    if (!usuario) {
      guardarRegiaoDoVisitante(r);
      setRegiaoVisitante(r);
      return;
    }
    try { await salvarLocalizacao(qc, { regiao: r || null }); } catch (ex) { avisar(erroDe(ex), true); }
  };

  const { data: anuncios, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: qk.anuncios(instrumento, estilo, regiaoDeReferencia),
    queryFn: () => {
      const q = new URLSearchParams();
      if (instrumento) q.set('instrumento', instrumento);
      if (estilo) q.set('estilo', estilo);
      // Quem tem conta manda a Região pelo perfil (o servidor já sabe); o visitante manda a que escolheu.
      if (!usuario && regiaoDeReferencia) q.set('regiao', regiaoDeReferencia);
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

  // A ordem vem do servidor (mesma Região primeiro, depois recência). Aqui só se conta o que combina com o perfil.
  const ordenados = useMemo(() => anuncios ?? [], [anuncios]);
  const qtdCompativeis = ordenados.filter(ehCompativel).length;

  return (
    <div className="grid gap-3 pt-3.5 pb-4">
      <h1 className="sr-only" tabIndex={-1} data-foco="">Mural</h1>

      {!usuario && (
        <section aria-label="Sobre o Garage Rock" className="cartaz grid gap-1 rounded-lg p-4">
          <p className="font-display text-[1.15rem] font-semibold leading-snug text-forte">Ache ou forme uma banda para tocar junto, ao vivo.</p>
          <p className="text-[0.86rem] text-suave">O Mural abaixo é aberto a todos. Com uma conta você se candidata, conversa com a banda e marca ensaios.</p>
        </section>
      )}

      {/* Barra superior enxuta: contagem/contexto + "+ Nova banda" secundário (só logados) + Região e Filtros */}
      <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-2 sm:contents">
          <div className="min-w-0 text-[0.82rem] text-suave sm:flex-1">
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

          {usuario && (
            <Link
              to="/publicar"
              className="btn-tactil inline-flex min-h-[44px] flex-none items-center gap-1 rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-semibold text-forte no-underline sm:order-3"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nova banda</span>
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:order-2 sm:flex-none">
          <button
            type="button"
            onClick={() => setRegiaoAberta(true)}
            className={`btn-tactil inline-flex min-h-[44px] max-w-[11rem] items-center gap-1.5 rounded-lg border px-3 text-[0.82rem] font-semibold ${
              regiaoDeReferencia ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-superficie text-texto'
            }`}
          >
            <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
            <span className="truncate">{regiaoDeReferencia || 'Sua Região'}</span>
          </button>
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
          {qtdFiltros > 0 && (
            <button
              type="button"
              onClick={() => { setInstrumento(''); setEstilo(''); }}
              className="inline-flex min-h-[44px] items-center px-2 text-[0.82rem] font-bold text-marca-texto"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Lista única do mural */}
      {isLoading ? (
        <SkeletonLista n={4} />
      ) : error ? (
        <EstadoErro mensagem={erroDe(error)} aoTentar={() => { void refetch(); }} />
      ) : ordenados.length > 0 ? (
        <ul className="grid gap-2.5">
          {ordenados.map(a => {
            const comp = ehCompativel(a);
            return (
              <li key={a.id} className="grid gap-2.5">
                <CartaoAnuncio
                  anuncio={a}
                  meuId={usuario?.id}
                  compativel={comp}
                  meusInsts={meusInsts}
                  regiaoDeReferencia={regiaoDeReferencia}
                  minhaDisponibilidade={usuario?.disponibilidade}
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

      {/* Atalho para quem não achou uma Vaga: Estou disponível (só aparece para quem ainda não publicou). */}
      {!isLoading && !error && (!usuario || (ofertaQuery.isSuccess && !ofertaQuery.data)) && (
        <Link
          to={usuario ? '/estou-disponivel' : '/cadastro?volta=%2Festou-disponivel'}
          className="cartaz btn-tactil flex min-h-[44px] items-center justify-between gap-3 rounded-lg p-3.5 text-inherit no-underline"
        >
          <span className="grid gap-0.5">
            <span className="font-display text-[1.05rem] font-semibold leading-snug text-forte">Não achou? Diga que está disponível</span>
            <span className="text-[0.84rem] text-suave">Bandas com Vaga no seu instrumento veem seu Nível e Região e podem convidar você.</span>
          </span>
          <ChevronRight className="h-5 w-5 flex-none text-marca-texto" aria-hidden="true" />
        </Link>
      )}

      {!ehAppInstalado() && (
        <p className="pt-1 text-center text-[0.84rem] text-suave">
          <Link to="/instalar" className="font-semibold text-marca-texto underline">Instalar no celular</Link>
        </p>
      )}

      {/* Folha da Região: só ordena o Mural, nenhuma banda some */}
      {regiaoAberta && (
        <Folha titulo="Ordenar pela sua Região" compacta aoFechar={() => setRegiaoAberta(false)}>
          <div className="grid gap-3">
            <p className="text-[0.86rem] text-suave">
              As bandas da Região escolhida aparecem primeiro. As outras continuam no Mural.
              {!usuario && ' A escolha fica guardada só neste aparelho.'}
            </p>
            <SeletorRegiao valor={regiaoDeReferencia} aoMudar={r => { void escolherRegiao(r); }} vazio="Sem preferência" />
            <button
              type="button"
              onClick={() => setRegiaoAberta(false)}
              className="btn-tactil min-h-[44px] rounded-xl bg-marca font-bold text-sobre-marca"
            >
              Pronto
            </button>
          </div>
        </Folha>
      )}

      {/* Folha única de Filtros (Instrumento + Estilo) */}
      {filtrosAberto && (
        <Folha titulo="Filtrar mural" compacta aoFechar={() => setFiltrosAberto(false)}>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Instrumento</span>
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
              <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Estilo</span>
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
  anuncio: a, meuId, compativel, meusInsts, regiaoDeReferencia, minhaDisponibilidade
}: {
  anuncio: AnuncioResumo;
  meuId?: number;
  compativel: boolean;
  meusInsts: string[];
  regiaoDeReferencia: Regiao | '';
  minhaDisponibilidade?: readonly TurnoDisponibilidade[];
}) {
  const vagas = a.formacaoAberta
    ? [{ instrumento: 'Qualquer instrumento', nivel: NIVEL_QUALQUER }]
    : a.vagasAbertas.map(v => ({ instrumento: v.instrumento, nivel: v.nivel }));
  const daMinhaRegiao = Boolean(a.regiao) && a.regiao === regiaoDeReferencia;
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
            <span className="inline-flex items-center gap-1 rounded-full bg-marca-tint px-2 py-0.5 text-[0.75rem] font-bold text-marca-texto">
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
              <span className="flex-none rounded bg-alta px-1.5 py-0.5 text-[0.75rem] font-bold text-suave">Seu</span>
            )}
          </span>
          {!compativel && (
            <span className="flex-none text-[0.78rem] text-suave">{tempoRelativo(a.publicadoEm, Date.now())}</span>
          )}
        </span>

        {a.regiao && (
          <span className={`flex items-center gap-1 text-[0.82rem] font-semibold ${daMinhaRegiao ? 'text-marca-texto' : 'text-texto'}`}>
            <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
            <span className="truncate">{a.regiao}{daMinhaRegiao ? ' · sua Região' : ''}</span>
          </span>
        )}

        <span className="truncate text-[0.84rem] text-suave">{resumoMeta}</span>

        {a.disponibilidade.length > 0 && (
          <ChipsDisponibilidade turnos={a.disponibilidade} emComumCom={minhaDisponibilidade} rotuloComum="bate com você" />
        )}

        <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {vagas.map(({ instrumento: inst, nivel }, i) => {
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
                <span className="font-medium opacity-80">· {nivel}</span>
              </span>
            );
          })}
        </span>

        {!meu && (
          <span
            className={`mt-1 flex items-center justify-between gap-2 border-t border-borda/60 pt-2 text-[0.84rem] font-bold ${
              compativel ? 'text-marca-texto' : 'text-forte'
            }`}
          >
            <span>{compativel ? 'Candidatar-se' : 'Ver vagas e candidatar-se'}</span>
            <ArrowRight className={`h-4 w-4 flex-none ${compativel ? 'text-marca-texto' : 'text-suave'}`} aria-hidden="true" />
          </span>
        )}
      </span>
    </Link>
  );
}
