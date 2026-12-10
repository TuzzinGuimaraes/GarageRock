// Central de Ensaios: criar/cancelar ensaios pontuais (banda e tryouts), confirmar presença e consultar Histórico com feedbacks pós-ensaio.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, MapPin, Plus } from 'lucide-react';
import type { Ensaio, MeuAnuncio, StatusPresenca } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { FolhaAgendarEnsaio } from '../components/FolhaAgendarEnsaio.tsx';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

function formatarDataHora(ms: number): string {
  const d = new Date(ms);
  const dow = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()];
  const mes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][d.getMonth()];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dow}, ${d.getDate()} ${mes} · ${hh}:${mm}`;
}

function formatarDuracao(min: number): string {
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
}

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
  const aba = params.get('aba') === 'historico' ? 'historico' : 'proximos';

  const [abrirNovo, setAbrirNovo] = useState(false);
  const [cancelarAlvo, setCancelarAlvo] = useState<Ensaio | null>(null);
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

  const cancelarMut = useMutation({
    mutationFn: (id: number) => api.del(`/api/ensaios/${id}`),
    onSuccess: () => {
      setCancelarAlvo(null);
      avisar('Ensaio cancelado. Participantes notificados.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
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
  const exibidos = aba === 'historico' ? historico : proximos;
  const temBanda = (bandasQuery.data || []).some(b => !b.removido);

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
            className="btn-tactil inline-flex min-h-9 items-center gap-1 rounded-xl bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Novo</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-borda bg-alta p-1">
        <button
          type="button"
          onClick={() => setParams({})}
          className={`min-h-9 rounded-lg text-[0.82rem] font-bold transition-colors ${
            aba === 'proximos' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'
          }`}
        >
          Próximos ({proximos.length})
        </button>
        <button
          type="button"
          onClick={() => setParams({ aba: 'historico' })}
          className={`min-h-9 rounded-lg text-[0.82rem] font-bold transition-colors ${
            aba === 'historico' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'
          }`}
        >
          Histórico ({historico.length})
        </button>
      </div>

      {ensaiosQuery.isLoading ? (
        <SkeletonLista n={2} />
      ) : exibidos.length > 0 ? (
        <ul className="grid gap-3">
          {exibidos.map(e => {
            const notasPos = e.notas.filter(n => n.momento === 'pos_ensaio');
            const pauta = e.notas.filter(n => n.momento === 'pauta');
            return (
              <li
                key={e.id}
                className={`grid gap-3 rounded-2xl border bg-superficie p-3.5 ${
                  aba === 'proximos' && e.meuStatus === 'pendente' ? 'card-compativel' : 'border-borda'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[0.72rem] font-bold ${
                    e.podeGerir ? 'bg-marca-tint text-marca-texto' : 'bg-alta text-suave'
                  }`}>
                    {e.podeGerir ? 'Minha banda' : 'Convite'} · {e.banda.titulo}
                  </span>
                  {aba === 'historico'
                    ? <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.72rem] font-bold text-ok">Realizado</span>
                    : <SeloPresenca status={e.meuStatus} />
                  }
                </div>

                <div>
                  <h2 className="text-[1.02rem] font-bold text-forte">{e.titulo}</h2>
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
                  </div>
                </div>

                {aba === 'proximos' ? (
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
                        className={`btn-tactil min-h-9 rounded-xl border px-3 text-[0.8rem] font-bold ${
                          e.meuStatus === 'confirmado' ? 'border-ok bg-ok-tint text-ok' : 'border-borda bg-fundo text-forte'
                        }`}
                      >
                        ✓ Vou
                      </button>
                      <button
                        type="button"
                        onClick={() => presencaMut.mutate({ id: e.id, status: 'recusado' })}
                        className={`btn-tactil min-h-9 rounded-xl border px-3 text-[0.8rem] font-bold ${
                          e.meuStatus === 'recusado' ? 'border-erro bg-erro-tint text-erro' : 'border-borda bg-fundo text-suave'
                        }`}
                      >
                        ✕ Não vou
                      </button>
                      {e.podeCancelar && (
                        <button
                          type="button"
                          onClick={() => setCancelarAlvo(e)}
                          className="btn-tactil ml-auto min-h-9 rounded-xl border border-borda px-3 text-[0.8rem] font-bold text-erro"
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
                          className="min-h-9 flex-1 rounded-xl border border-borda bg-fundo px-3 text-[0.82rem] text-forte"
                        />
                        <button
                          type="submit"
                          disabled={notaPosMut.isPending || !(textoNota[e.id] || '').trim()}
                          className="btn-tactil min-h-9 rounded-xl border border-borda bg-alta px-3 text-[0.78rem] font-bold text-forte disabled:opacity-50"
                        >
                          Salvar
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-borda bg-superficie p-6 text-center">
          <p className="font-bold text-forte">
            {aba === 'historico' ? 'Nenhum ensaio realizado ainda' : 'Nenhum ensaio programado'}
          </p>
          <p className="text-[0.84rem] text-suave">
            {aba === 'historico'
              ? 'Depois que um ensaio acontecer, ele aparece aqui com as anotações da banda.'
              : 'Agende um ensaio da sua banda ou aguarde um convite de tryout.'}
          </p>
          {aba === 'proximos' && temBanda && (
            <button
              type="button"
              onClick={() => setAbrirNovo(true)}
              className="btn-tactil mt-1 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca"
            >
              <Plus className="h-4 w-4" />
              <span>Agendar ensaio</span>
            </button>
          )}
        </div>
      )}

      <FolhaAgendarEnsaio aberto={abrirNovo} aoFechar={() => setAbrirNovo(false)} />

      {cancelarAlvo && (
        <FolhaConfirmar
          titulo="Cancelar este ensaio?"
          mensagem={`"${cancelarAlvo.titulo}" será removido do calendário e todos os participantes serão avisados.`}
          textoConfirmar="Cancelar ensaio"
          perigo
          carregando={cancelarMut.isPending}
          aoCancelar={() => setCancelarAlvo(null)}
          aoConfirmar={() => cancelarMut.mutate(cancelarAlvo.id)}
        />
      )}
    </div>
  );
}
