// Tela Início (V2.2): Pós-ensaio compacto (janela de 4 dias) → Calendário mensal navegável → Próximo ensaio com Checklist/Pauta.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Compass, MapPin, Plus } from 'lucide-react';
import type { Ensaio, MeuAnuncio, StatusPresenca } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { FolhaAgendarEnsaio } from '../components/FolhaAgendarEnsaio.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';
import { MuralPage } from './MuralPage.tsx';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const DIAS_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const JANELA_POS_MS = 4 * 86_400_000;

function chaveDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatarDataHora(ms: number): { diaTexto: string; horaTexto: string } {
  const d = new Date(ms);
  const dow = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][d.getDay()];
  const mes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][d.getMonth()];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return { diaTexto: `${dow}, ${d.getDate()} ${mes}`, horaTexto: `${hh}:${mm}` };
}

function formatarDuracao(min: number): string {
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
}

function dispensadosSalvos(): number[] {
  try { return JSON.parse(localStorage.getItem('gr_pos_dispensados') || '[]') as number[]; } catch { return []; }
}

export function InicioPage() {
  const { usuario, carregando } = useSessao();
  if (carregando) return <SkeletonPagina />;
  if (!usuario) return <MuralPage />;
  return <InicioAutenticado />;
}

function InicioAutenticado() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const hoje = useMemo(() => new Date(), []);
  const [mesVisao, setMesVisao] = useState({ ano: hoje.getFullYear(), mes: hoje.getMonth() });
  const [diaSel, setDiaSel] = useState(() => chaveDia(hoje));
  const [abrirAgendar, setAbrirAgendar] = useState(false);
  const [dispensados, setDispensados] = useState<number[]>(dispensadosSalvos);
  const [textoPos, setTextoPos] = useState('');
  const [textoPauta, setTextoPauta] = useState('');

  const ensaiosQuery = useQuery({
    queryKey: qk.ensaios,
    queryFn: () => api.get<Ensaio[]>('/api/ensaios'),
    staleTime: 15_000
  });

  const bandasQuery = useQuery({
    queryKey: qk.meusAnuncios,
    queryFn: () => api.get<MeuAnuncio[]>('/api/meus-anuncios'),
    staleTime: 15_000
  });

  const agoraMs = Date.now();
  const dadosEnsaios = ensaiosQuery.data;
  const lista = useMemo(() => dadosEnsaios || [], [dadosEnsaios]);
  const bandas = (bandasQuery.data || []).filter(b => !b.removido);

  // 1. Último ensaio passado da minha banda dentro da janela de 4 dias
  const ultimoPassado = useMemo(() => {
    return lista
      .filter(e => {
        const fim = e.dataInicio + e.duracaoMin * 60_000;
        return e.podeGerir && fim < agoraMs && (agoraMs - fim) <= JANELA_POS_MS && !dispensados.includes(e.id);
      })
      .sort((a, b) => b.dataInicio - a.dataInicio)[0] || null;
  }, [lista, agoraMs, dispensados]);

  // 2. Próximo ensaio futuro (prioriza ensaio das minhas bandas; senão qualquer futuro confirmado)
  const proximoEnsaio = useMemo(() => {
    const futuros = lista.filter(e => e.dataInicio + e.duracaoMin * 60_000 >= agoraMs);
    return futuros.find(e => e.podeGerir) || futuros.find(e => e.meuStatus !== 'recusado') || null;
  }, [lista, agoraMs]);

  const dispensarPos = (id: number) => {
    const novos = [...new Set([...dispensados, id])];
    setDispensados(novos);
    try { localStorage.setItem('gr_pos_dispensados', JSON.stringify(novos)); } catch { /* noop */ }
  };

  const notaMut = useMutation({
    mutationFn: ({ ensaioId, momento, texto }: { ensaioId: number; momento: 'pauta' | 'pos_ensaio'; texto: string }) =>
      api.post(`/api/ensaios/${ensaioId}/notas`, { momento, texto }),
    onSuccess: (_d, vars) => {
      if (vars.momento === 'pos_ensaio') {
        setTextoPos('');
        avisar('Feedback salvo em Ensaios → Histórico!');
      } else {
        setTextoPauta('');
        avisar('Item adicionado à pauta.');
      }
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const toggleNotaMut = useMutation({
    mutationFn: ({ ensaioId, notaId, concluido }: { ensaioId: number; notaId: number; concluido: boolean }) =>
      api.patch(`/api/ensaios/${ensaioId}/notas/${notaId}`, { concluido }),
    onMutate: async ({ ensaioId, notaId, concluido }) => {
      await qc.cancelQueries({ queryKey: qk.ensaios });
      const prev = qc.getQueryData<Ensaio[]>(qk.ensaios);
      qc.setQueryData<Ensaio[]>(qk.ensaios, old => old?.map(e =>
        e.id === ensaioId ? { ...e, notas: e.notas.map(n => n.id === notaId ? { ...n, concluido } : n) } : e
      ));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.ensaios, ctx.prev);
      avisar(erroDe(e), true);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.ensaios })
  });

  const presencaMut = useMutation({
    mutationFn: ({ ensaioId, status }: { ensaioId: number; status: StatusPresenca }) =>
      api.post(`/api/ensaios/${ensaioId}/presenca`, { status }),
    onSuccess: (_d, { status }) => {
      avisar(status === 'confirmado' ? 'Presença confirmada!' : 'Marcado como "Não vou".');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
    },
    onError: e => avisar(erroDe(e), true)
  });

  // Grade do calendário mensal
  const eventosPorDia = useMemo(() => {
    const mapa = new Map<string, Ensaio[]>();
    for (const e of lista) {
      const k = chaveDia(new Date(e.dataInicio));
      const arr = mapa.get(k) || [];
      arr.push(e);
      mapa.set(k, arr);
    }
    return mapa;
  }, [lista]);

  const primeiroDia = new Date(mesVisao.ano, mesVisao.mes, 1);
  const offsetInicio = primeiroDia.getDay();
  const totalDias = new Date(mesVisao.ano, mesVisao.mes + 1, 0).getDate();
  const chaveHoje = chaveDia(hoje);
  const eventosDiaSel = eventosPorDia.get(diaSel) || [];

  const mudarMes = (delta: number) => {
    const d = new Date(mesVisao.ano, mesVisao.mes + delta, 1);
    setMesVisao({ ano: d.getFullYear(), mes: d.getMonth() });
  };

  const pautaProximo = proximoEnsaio ? proximoEnsaio.notas.filter(n => n.momento === 'pauta') : [];

  return (
    <div className="grid gap-3.5 pt-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-extrabold leading-tight text-forte">Início</h1>
          <p className="text-[0.8rem] text-suave">
            {bandas.length > 0 ? bandas.map(b => b.titulo).slice(0, 2).join(' · ') : 'Sua agenda e rotina musical'}
          </p>
        </div>
        {bandas.length > 0 && (
          <button
            type="button"
            onClick={() => setAbrirAgendar(true)}
            className="btn-tactil inline-flex min-h-9 items-center gap-1 rounded-xl bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Ensaio</span>
          </button>
        )}
      </div>

      {/* 1. CARTÃO COMPACTO PÓS-ENSAIO (acima do calendário, só para escrever e salvar) */}
      {ultimoPassado && (
        <article className="grid gap-2 rounded-2xl border border-ok bg-ok-tint/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.72rem] font-bold text-ok">
              Como foi em {formatarDataHora(ultimoPassado.dataInicio).diaTexto}?
            </span>
            <button
              type="button"
              onClick={() => dispensarPos(ultimoPassado.id)}
              className="text-[0.75rem] font-semibold text-suave hover:text-forte"
            >
              Dispensar
            </button>
          </div>
          <p className="text-[0.78rem] text-suave">
            Anote um feedback prático de <strong className="text-forte">{ultimoPassado.banda.titulo}</strong> (salvo em Ensaios → Histórico).
          </p>
          <form
            className="flex gap-2"
            onSubmit={e => {
              e.preventDefault();
              if (!textoPos.trim()) return;
              notaMut.mutate({ ensaioId: ultimoPassado.id, momento: 'pos_ensaio', texto: textoPos.trim() });
            }}
          >
            <input
              type="text"
              maxLength={300}
              value={textoPos}
              onChange={e => setTextoPos(e.target.value)}
              placeholder="Ex.: Ajustar virada na faixa 2..."
              className="min-h-9 flex-1 rounded-xl border border-borda bg-superficie px-3 text-[0.84rem] text-forte"
            />
            <button
              type="submit"
              disabled={notaMut.isPending || !textoPos.trim()}
              className="btn-tactil min-h-9 rounded-xl border border-ok bg-ok-tint px-3 text-[0.8rem] font-bold text-ok disabled:opacity-50"
            >
              Salvar
            </button>
          </form>
        </article>
      )}

      {/* 2. CALENDÁRIO MENSAL DOS ENSAIOS */}
      <section className="grid gap-2.5 rounded-2xl border border-borda bg-superficie p-3.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => mudarMes(-1)}
            className="btn-tactil grid h-8 w-8 place-items-center rounded-lg border border-borda bg-fundo text-forte"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <h2 className="text-[0.94rem] font-bold text-forte">
            {MESES[mesVisao.mes]} {mesVisao.ano}
          </h2>
          <button
            type="button"
            aria-label="Próximo mês"
            onClick={() => mudarMes(1)}
            className="btn-tactil grid h-8 w-8 place-items-center rounded-lg border border-borda bg-fundo text-forte"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {DIAS_SEMANA.map((d, i) => (
            <span key={i} className="pb-1 text-[0.68rem] font-bold text-suave">{d}</span>
          ))}
          {Array.from({ length: offsetInicio }).map((_, i) => (
            <span key={`v-${i}`} />
          ))}
          {Array.from({ length: totalDias }).map((_, idx) => {
            const dia = idx + 1;
            const k = `${mesVisao.ano}-${String(mesVisao.mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
            const evs = eventosPorDia.get(k) || [];
            const ehHoje = k === chaveHoje;
            const sel = k === diaSel;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setDiaSel(k)}
                className={`flex h-9 flex-col items-center justify-center gap-0.5 rounded-lg border text-[0.78rem] font-semibold transition-colors ${
                  sel
                    ? 'border-marca bg-marca text-sobre-marca'
                    : ehHoje
                    ? 'border-borda bg-alta text-forte'
                    : 'border-transparent text-texto hover:bg-alta/60'
                }`}
              >
                <span>{dia}</span>
                <span className="flex h-1.5 gap-0.5">
                  {evs.slice(0, 3).map(ev => {
                    const passado = ev.dataInicio + ev.duracaoMin * 60_000 < agoraMs;
                    const cor = sel
                      ? 'bg-sobre-marca'
                      : passado
                      ? 'bg-ok'
                      : ev.meuStatus === 'pendente'
                      ? 'bg-aviso'
                      : 'bg-marca-texto';
                    return <span key={ev.id} className={`h-1.5 w-1.5 rounded-full ${cor}`} />;
                  })}
                </span>
              </button>
            );
          })}
        </div>

        <div className="border-t border-borda pt-2.5">
          {eventosDiaSel.length > 0 ? (
            <div className="grid gap-2">
              {eventosDiaSel.map(ev => {
                const { horaTexto } = formatarDataHora(ev.dataInicio);
                const passado = ev.dataInicio + ev.duracaoMin * 60_000 < agoraMs;
                return (
                  <div key={ev.id} className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[0.86rem] font-bold text-forte">{ev.banda.titulo} · {ev.titulo}</p>
                      <p className="truncate text-[0.76rem] text-suave">
                        {horaTexto} ({formatarDuracao(ev.duracaoMin)}){ev.localTexto ? ` · ${ev.localTexto}` : ''}{passado ? ' · Realizado' : ''}
                      </p>
                    </div>
                    <Link
                      to={passado ? '/ensaios?aba=historico' : '/ensaios'}
                      className="btn-tactil flex-none rounded-lg border border-borda bg-fundo px-2.5 py-1.5 text-[0.76rem] font-bold text-forte no-underline"
                    >
                      Abrir
                    </Link>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-center text-[0.78rem] text-suave">Nenhum ensaio marcado neste dia.</p>
          )}
        </div>
      </section>

      {/* 3. CHECKLIST / PAUTA DO PRÓXIMO ENSAIO */}
      {proximoEnsaio ? (
        <article className="card-compativel grid gap-3 rounded-2xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.72rem] font-bold text-marca-texto">
              Próximo ensaio · {proximoEnsaio.banda.titulo}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-[0.72rem] font-bold ${
              proximoEnsaio.meuStatus === 'confirmado' ? 'bg-ok-tint text-ok'
                : proximoEnsaio.meuStatus === 'recusado' ? 'bg-erro-tint text-erro'
                : 'bg-aviso-tint text-aviso'
            }`}>
              {proximoEnsaio.meuStatus === 'confirmado' ? '✓ Vou' : proximoEnsaio.meuStatus === 'recusado' ? '✕ Não vou' : '● Aguardando'}
            </span>
          </div>

          <div>
            <h2 className="text-[1.02rem] font-bold text-forte">{proximoEnsaio.titulo}</h2>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem] text-suave">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {formatarDataHora(proximoEnsaio.dataInicio).diaTexto} · {formatarDataHora(proximoEnsaio.dataInicio).horaTexto} ({formatarDuracao(proximoEnsaio.duracaoMin)})
              </span>
              {proximoEnsaio.localTexto && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {proximoEnsaio.localTexto}
                </span>
              )}
            </div>
          </div>

          <div className="grid gap-2 rounded-xl border border-borda bg-fundo p-2.5">
            <div className="flex items-center justify-between text-[0.7rem] font-bold uppercase tracking-wider text-suave">
              <span>Checklist / Pauta do ensaio</span>
              <span>{pautaProximo.filter(n => n.concluido).length}/{pautaProximo.length}</span>
            </div>
            {pautaProximo.length > 0 ? (
              <ul className="grid gap-1.5">
                {pautaProximo.map(item => (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!proximoEnsaio.podeGerir}
                      onClick={() => toggleNotaMut.mutate({ ensaioId: proximoEnsaio.id, notaId: item.id, concluido: !item.concluido })}
                      className="flex w-full items-start gap-2 text-left text-[0.82rem] disabled:cursor-default"
                    >
                      <span className={`mt-0.5 grid h-4 w-4 flex-none place-items-center rounded border ${
                        item.concluido ? 'border-ok bg-ok text-sobre-marca' : 'border-borda bg-superficie'
                      }`}>
                        {item.concluido && <Check className="h-3 w-3" />}
                      </span>
                      <span className={item.concluido ? 'text-suave line-through' : 'text-texto'}>{item.texto}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.78rem] text-suave">Nenhum item na pauta ainda.</p>
            )}

            {proximoEnsaio.podeGerir && (
              <form
                className="flex gap-1.5 pt-1"
                onSubmit={e => {
                  e.preventDefault();
                  if (!textoPauta.trim()) return;
                  notaMut.mutate({ ensaioId: proximoEnsaio.id, momento: 'pauta', texto: textoPauta.trim() });
                }}
              >
                <input
                  type="text"
                  maxLength={200}
                  value={textoPauta}
                  onChange={e => setTextoPauta(e.target.value)}
                  placeholder="+ Adicionar item na pauta..."
                  className="min-h-8 flex-1 rounded-lg border border-borda bg-superficie px-2.5 text-[0.8rem] text-forte"
                />
                <button
                  type="submit"
                  disabled={notaMut.isPending || !textoPauta.trim()}
                  className="btn-tactil min-h-8 rounded-lg border border-borda bg-alta px-2.5 text-[0.76rem] font-bold text-forte disabled:opacity-50"
                >
                  Add
                </button>
              </form>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => presencaMut.mutate({ ensaioId: proximoEnsaio.id, status: 'confirmado' })}
              className={`btn-tactil min-h-8 rounded-lg border px-3 text-[0.78rem] font-bold ${
                proximoEnsaio.meuStatus === 'confirmado'
                  ? 'border-ok bg-ok-tint text-ok'
                  : 'border-borda bg-fundo text-forte'
              }`}
            >
              ✓ Vou
            </button>
            <button
              type="button"
              onClick={() => presencaMut.mutate({ ensaioId: proximoEnsaio.id, status: 'recusado' })}
              className={`btn-tactil min-h-8 rounded-lg border px-3 text-[0.78rem] font-bold ${
                proximoEnsaio.meuStatus === 'recusado'
                  ? 'border-erro bg-erro-tint text-erro'
                  : 'border-borda bg-fundo text-suave'
              }`}
            >
              ✕ Não vou
            </button>
            <Link
              to="/ensaios"
              className="btn-tactil ml-auto rounded-lg border border-borda bg-fundo px-3 py-1.5 text-[0.78rem] font-bold text-forte no-underline"
            >
              Gerenciar →
            </Link>
          </div>
        </article>
      ) : (
        <div className="grid justify-items-center gap-2.5 rounded-2xl border border-borda bg-superficie p-5 text-center">
          <p className="font-bold text-forte">
            {bandas.length > 0 ? 'Nenhum ensaio marcado ainda' : 'Comece criando sua banda ou explorando o Mural'}
          </p>
          <p className="text-[0.84rem] text-suave">
            {bandas.length > 0
              ? 'Agende o próximo ensaio para aparecer no calendário de todos os integrantes.'
              : 'Monte uma banda fechada para organizar ensaios ou abra vagas para encontrar músicos.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {bandas.length > 0 ? (
              <button
                type="button"
                onClick={() => setAbrirAgendar(true)}
                className="btn-tactil inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca"
              >
                <Plus className="h-4 w-4" />
                <span>Agendar primeiro ensaio</span>
              </button>
            ) : (
              <>
                <Link
                  to="/publicar"
                  className="btn-tactil inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca no-underline"
                >
                  <Plus className="h-4 w-4" />
                  <span>Nova banda</span>
                </Link>
                <Link
                  to="/mural"
                  className="btn-tactil inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-borda bg-fundo px-4 text-[0.86rem] font-bold text-forte no-underline"
                >
                  <Compass className="h-4 w-4" />
                  <span>Ver Mural</span>
                </Link>
              </>
            )}
          </div>
        </div>
      )}

      <FolhaAgendarEnsaio aberto={abrirAgendar} aoFechar={() => setAbrirAgendar(false)} />
    </div>
  );
}
