// Central de Ensaios: marcar, editar e cancelar ensaios avulsos ou toda semana (banda e tryouts), confirmar presença,
// trazer as pendências do último Ensaio para a Pauta e consultar o Histórico com feedbacks pós-ensaio.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, MapPin, Plus } from 'lucide-react';
import type { Ensaio, MeuAnuncio, StatusPresenca } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { FolhaAgendarEnsaio } from '../components/FolhaAgendarEnsaio.tsx';
import { FolhaCancelarEnsaio, FolhaEditarEnsaio } from '../components/FolhaEditarEnsaio.tsx';
import { PendenciasDaPauta } from '../components/PendenciasDaPauta.tsx';
import { SeloSerie } from '../components/SeloSerie.tsx';
import { CalendarioMensal } from '../components/CalendarioMensal.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { useDesktop } from '../lib/desktop.ts';
import { chaveDoDia, formatarDataHora, formatarDuracao } from '@shared/tempo';

function SeloPresenca({ status }: { status: StatusPresenca }) {
  if (status === 'confirmado') {
    return <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.72rem] font-bold text-ok">✓ Vou</span>;
  }
  if (status === 'recusado') {
    return <span className="rounded-full bg-erro-tint px-2.5 py-0.5 text-[0.72rem] font-bold text-erro">✕ Não vou</span>;
  }
  return <span className="rounded-full bg-aviso-tint px-2.5 py-0.5 text-[0.72rem] font-bold text-aviso">● Aguardando</span>;
}

export function EnsaiosPage() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const desktop = useDesktop();
  const idUrl = Number(params.get('ensaio')) || 0;

  const [abrirNovo, setAbrirNovo] = useState(false);
  const [cancelarAlvo, setCancelarAlvo] = useState<Ensaio | null>(null);
  const [editarAlvo, setEditarAlvo] = useState<Ensaio | null>(null);
  const [textoNota, setTextoNota] = useState<Record<number, string>>({});

  const ensaiosQuery = useQuery({
    queryKey: qk.ensaios,
    queryFn: () => api.get<Ensaio[]>('/api/ensaios'),
    staleTime: 10_000
  });

  const bandasQuery = useQuery({
    queryKey: qk.meusAnuncios,
    queryFn: () => api.get<MeuAnuncio[]>('/api/meus-anuncios'),
    staleTime: 15_000
  });

  const presencaMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: StatusPresenca }) =>
      api.post(`/api/ensaios/${id}/presenca`, { status }),
    onSuccess: (_d, { status }) => {
      avisar(status === 'confirmado' ? 'Presença confirmada!' : 'Você avisou que não poderá ir.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      qc.invalidateQueries({ queryKey: qk.avisos });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const notaPosMut = useMutation({
    mutationFn: ({ id, texto }: { id: number; texto: string }) =>
      api.post(`/api/ensaios/${id}/notas`, { momento: 'pos_ensaio', texto }),
    onSuccess: (_d, { id }) => {
      setTextoNota(prev => ({ ...prev, [id]: '' }));
      avisar('Anotação salva no histórico do ensaio.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const agoraMs = Date.now();
  const todos = ensaiosQuery.data || [];
  const proximos = todos.filter(e => e.dataInicio + e.duracaoMin * 60_000 >= agoraMs).sort((a, b) => a.dataInicio - b.dataInicio);
  const historico = todos.filter(e => e.dataInicio + e.duracaoMin * 60_000 < agoraMs).sort((a, b) => b.dataInicio - a.dataInicio);
  const ensaioUrl = todos.find(e => e.id === idUrl) || null;
  const terminou = (e: Ensaio) => e.dataInicio + e.duracaoMin * 60_000 < agoraMs;
  // Sem `aba` na URL, um Ensaio já realizado escolhido por link abre no Histórico.
  const aba = params.get('aba') === 'historico' || (!params.get('aba') && ensaioUrl && terminou(ensaioUrl)) ? 'historico' : 'proximos';
  const exibidos = aba === 'historico' ? historico : proximos;
  const selecionado = ensaioUrl || (desktop ? exibidos[0] || null : null);
  const urlDoEnsaio = (e: Ensaio | null, historicoAba: boolean) =>
    `/ensaios?${new URLSearchParams({ ...(historicoAba ? { aba: 'historico' } : {}), ...(e ? { ensaio: String(e.id) } : {}) })}`;
  const voltarParaLista = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate(urlDoEnsaio(null, aba === 'historico'), { replace: true });
  };
  const escolherDia = (chave: string) => {
    const doDia = todos.filter(e => chaveDoDia(e.dataInicio) === chave).sort((a, b) => a.dataInicio - b.dataInicio)[0];
    if (doDia) navigate(urlDoEnsaio(doDia, terminou(doDia)));
  };
  const temBanda = (bandasQuery.data || []).some(b => !b.removido);

  const cartao = (e: Ensaio, linkNoTitulo: boolean) => {
    const passado = terminou(e);
    const notasPos = e.notas.filter(n => n.momento === 'pos_ensaio');
    const pauta = e.notas.filter(n => n.momento === 'pauta');
    return (
      <article
        className={`grid gap-3 rounded-2xl border bg-superficie p-3.5 ${
          !passado && e.meuStatus === 'pendente' ? 'card-compativel' : 'border-borda'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <span className={`rounded-full px-2.5 py-0.5 text-[0.72rem] font-bold ${
            e.podeGerir ? 'bg-marca-tint text-marca-texto' : 'bg-alta text-suave'
          }`}>
            {e.podeGerir ? 'Minha banda' : 'Convite'} · {e.banda.titulo}
          </span>
          {passado
            ? <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.72rem] font-bold text-ok">Realizado</span>
            : <SeloPresenca status={e.meuStatus} />
          }
        </div>

        <div>
          <h2 className="text-[1.02rem] font-bold text-forte">
            {linkNoTitulo
              ? <Link to={`/ensaios?${new URLSearchParams({ ...(passado ? { aba: 'historico' } : {}), ensaio: String(e.id) })}`} className="text-inherit no-underline">{e.titulo}</Link>
              : e.titulo}
          </h2>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem] text-suave">
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {formatarDataHora(e.dataInicio)} ({formatarDuracao(e.duracaoMin)})
            </span>
            {e.localTexto && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {e.localTexto}
              </span>
            )}
            {e.repete && <SeloSerie />}
          </div>
        </div>

        {!passado ? (
          <>
            {pauta.length > 0 && (
              <div className="grid gap-1 rounded-xl border border-borda bg-fundo px-3 py-2 text-[0.8rem] text-texto">
                <span className="text-[0.68rem] font-bold uppercase tracking-wider text-suave">Pauta ({pauta.length})</span>
                {pauta.map(n => (
                  <span key={n.id} className={n.concluido ? 'text-suave line-through' : ''}>
                    • {n.texto}
                  </span>
                ))}
              </div>
            )}
            <PendenciasDaPauta ensaio={e} />

            <div className="grid gap-2 border-t border-borda pt-2.5">
              {e.participantes.map(p => (
                <div key={p.usuarioId} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar pessoa={{ id: p.usuarioId, nome: p.nome, temFoto: p.temFoto, fotoVersao: p.fotoVersao }} tamanho="pequeno" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[0.84rem] font-bold text-forte">
                        <span className="truncate">{p.nome}</span>
                        {p.tipo === 'candidato' && (
                          <span className="rounded-full bg-marca-tint px-1.5 py-0.5 text-[0.64rem] font-bold text-marca-texto">Tryout</span>
                        )}
                      </p>
                      {p.instrumentos.length > 0 && (
                        <p className="truncate text-[0.74rem] text-suave">{p.instrumentos.join(' · ')}</p>
                      )}
                    </div>
                  </div>
                  <SeloPresenca status={p.status} />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => presencaMut.mutate({ id: e.id, status: 'confirmado' })}
                className={`btn-tactil min-h-[44px] rounded-xl border px-3 text-[0.8rem] font-bold ${
                  e.meuStatus === 'confirmado' ? 'border-ok bg-ok-tint text-ok' : 'border-borda bg-fundo text-forte'
                }`}
              >
                ✓ Vou
              </button>
              <button
                type="button"
                onClick={() => presencaMut.mutate({ id: e.id, status: 'recusado' })}
                className={`btn-tactil min-h-[44px] rounded-xl border px-3 text-[0.8rem] font-bold ${
                  e.meuStatus === 'recusado' ? 'border-erro bg-erro-tint text-erro' : 'border-borda bg-fundo text-suave'
                }`}
              >
                ✕ Não vou
              </button>
              {e.podeGerir && (
                <button
                  type="button"
                  onClick={() => setEditarAlvo(e)}
                  className="btn-tactil ml-auto min-h-[44px] rounded-xl border border-borda px-3 text-[0.8rem] font-bold text-forte"
                >
                  Editar
                </button>
              )}
              {e.podeCancelar && (
                <button
                  type="button"
                  onClick={() => setCancelarAlvo(e)}
                  className={`btn-tactil min-h-[44px] rounded-xl border border-borda px-3 text-[0.8rem] font-bold text-erro ${e.podeGerir ? '' : 'ml-auto'}`}
                >
                  Cancelar
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="grid gap-2 border-t border-borda pt-2.5">
            <span className="text-[0.7rem] font-bold uppercase tracking-wider text-suave">
              Anotações pós-ensaio ({notasPos.length})
            </span>
            {notasPos.length > 0 ? (
              <div className="grid gap-1.5">
                {notasPos.map(n => (
                  <div key={n.id} className="rounded-xl border border-borda bg-fundo px-3 py-2 text-[0.82rem]">
                    <p className="text-[0.72rem] font-bold text-marca-texto">{n.autorNome}</p>
                    <p className="text-texto">{n.texto}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[0.8rem] text-suave">Nenhum feedback registrado ainda.</p>
            )}

            {e.podeGerir && (
              <form
                className="flex gap-2 pt-1"
                onSubmit={ev => {
                  ev.preventDefault();
                  const txt = (textoNota[e.id] || '').trim();
                  if (!txt) return;
                  notaPosMut.mutate({ id: e.id, texto: txt });
                }}
              >
                <input
                  type="text"
                  maxLength={300}
                  value={textoNota[e.id] || ''}
                  onChange={ev => setTextoNota(prev => ({ ...prev, [e.id]: ev.target.value }))}
                  placeholder="+ Adicionar feedback prático deste ensaio..."
                  className="min-h-[44px] flex-1 rounded-xl border border-borda bg-fundo px-3 text-[0.82rem] text-forte"
                />
                <button
                  type="submit"
                  disabled={notaPosMut.isPending || !(textoNota[e.id] || '').trim()}
                  className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-alta px-3 text-[0.78rem] font-bold text-forte disabled:opacity-50"
                >
                  Salvar
                </button>
              </form>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="grid gap-3.5 pt-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-extrabold leading-tight text-forte">Ensaios</h1>
          <p className="text-[0.8rem] text-suave">Agende, confirme presença e acompanhe feedbacks</p>
        </div>
        {temBanda && (
          <button
            type="button"
            onClick={() => setAbrirNovo(true)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Novo</span>
          </button>
        )}
      </div>

      <div className={`grid-cols-2 gap-1 rounded-xl border border-borda bg-alta p-1 ${!desktop && ensaioUrl ? 'hidden' : 'grid'}`}>
        <button
          type="button"
          onClick={() => setParams({})}
          className={`min-h-[44px] rounded-lg text-[0.82rem] font-bold transition-colors ${
            aba === 'proximos' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'
          }`}
        >
          Próximos ({proximos.length})
        </button>
        <button
          type="button"
          onClick={() => setParams({ aba: 'historico' })}
          className={`min-h-[44px] rounded-lg text-[0.82rem] font-bold transition-colors ${
            aba === 'historico' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'
          }`}
        >
          Histórico ({historico.length})
        </button>
      </div>

      {ensaiosQuery.isLoading ? (
        <SkeletonLista n={2} />
      ) : ensaiosQuery.error ? (
        <EstadoErro mensagem={erroDe(ensaiosQuery.error)} aoTentar={() => { void ensaiosQuery.refetch(); }} />
      ) : exibidos.length > 0 || ensaioUrl ? (
        desktop ? (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)]">
            <div className="grid gap-3">
              <CalendarioMensal
                ensaios={todos}
                diaSelecionado={selecionado ? chaveDoDia(selecionado.dataInicio) : ''}
                aoEscolherDia={escolherDia}
                agoraMs={agoraMs}
                grande
              />
              <ul className="grid gap-2" aria-label={aba === 'historico' ? 'Ensaios realizados' : 'Próximos ensaios'}>
                {exibidos.map(e => (
                  <li key={e.id}>
                    <Link
                      to={urlDoEnsaio(e, aba === 'historico')}
                      aria-current={selecionado?.id === e.id ? 'true' : undefined}
                      className={`btn-tactil grid gap-0.5 rounded-xl border px-3.5 py-2.5 no-underline ${
                        selecionado?.id === e.id ? 'border-marca bg-marca-tint' : 'border-borda bg-superficie hover:bg-alta'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <strong className="truncate text-[0.92rem] text-forte">{e.titulo}</strong>
                        <span className="flex flex-none items-center gap-1.5">
                          {e.repete && <SeloSerie />}
                          {aba === 'historico' ? null : <SeloPresenca status={e.meuStatus} />}
                        </span>
                      </span>
                      <span className="truncate text-[0.78rem] text-suave">{e.banda.titulo} · {formatarDataHora(e.dataInicio)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="sticky top-4">{selecionado ? cartao(selecionado, false) : null}</div>
          </div>
        ) : ensaioUrl ? (
          <div className="grid gap-3">
            <button
              type="button"
              onClick={voltarParaLista}
              className="btn-tactil inline-flex min-h-[44px] items-center gap-1 justify-self-start text-[0.9rem] font-semibold text-forte"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Ensaios</span>
            </button>
            {cartao(ensaioUrl, false)}
          </div>
        ) : (
          <ul className="grid gap-3">
            {exibidos.map(e => <li key={e.id}>{cartao(e, true)}</li>)}
          </ul>
        )
      ) : (
        <EstadoVazio
          titulo={aba === 'historico' ? 'Nenhum ensaio realizado ainda' : 'Nenhum ensaio programado'}
          texto={aba === 'historico'
            ? 'Depois que um ensaio acontecer, ele aparece aqui com as anotações da banda.'
            : 'Agende um ensaio da sua banda ou aguarde um convite de tryout.'}
        >
          {aba === 'proximos' && temBanda && (
            <button
              type="button"
              onClick={() => setAbrirNovo(true)}
              className="btn-tactil mt-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca"
            >
              <Plus className="h-4 w-4" />
              <span>Agendar ensaio</span>
            </button>
          )}
        </EstadoVazio>
      )}

      <FolhaAgendarEnsaio aberto={abrirNovo} aoFechar={() => setAbrirNovo(false)} />

      {cancelarAlvo && <FolhaCancelarEnsaio ensaio={cancelarAlvo} aoFechar={() => setCancelarAlvo(null)} />}
      {editarAlvo && <FolhaEditarEnsaio ensaio={editarAlvo} aoFechar={() => setEditarAlvo(null)} />}
    </div>
  );
}
