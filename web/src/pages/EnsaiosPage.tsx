// Central de Ensaios: marcar, editar e cancelar ensaios avulsos ou toda semana (banda e tryouts), confirmar presença,
// trazer as pendências do último Ensaio para a Pauta e consultar o Histórico com feedbacks pós-ensaio. Nos Próximos, as
// ocorrências de uma série vêm juntas: a próxima completa e "e mais N semanas", que abre as outras.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, MapPin, Music2, Plus, X } from 'lucide-react';
import type { Ensaio, MeuAnuncio, StatusPresenca } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { CartaoEnquetes } from '../components/CartaoEnquetes.tsx';
import { FolhaAgendarEnsaio } from '../components/FolhaAgendarEnsaio.tsx';
import { FolhaCancelarEnsaio, FolhaEditarEnsaio } from '../components/FolhaEditarEnsaio.tsx';
import { FolhaAgendaEnsaio, FolhaCompartilharEnsaio, tentarCompartilharNativo } from '../components/FolhasEnsaioAcoes.tsx';
import { MenuAcoes, type ItemMenu } from '../components/MenuAcoes.tsx';
import { PendenciasDaPauta } from '../components/PendenciasDaPauta.tsx';
import { FolhaEscolherMusicaRepertorio, LinksMusicaChips } from '../components/SecaoRepertorioBanda.tsx';
import { SeloPresenca } from '../components/SeloPresenca.tsx';
import { SeloSerie } from '../components/SeloSerie.tsx';
import { CalendarioMensal } from '../components/CalendarioMensal.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { useDesktop } from '../lib/desktop.ts';
import { chaveDoDia, formatarDataHora, formatarDuracao } from '@shared/tempo';

/** Um item da lista: o Ensaio e, se ele é a próxima ocorrência de uma série, as ocorrências seguintes. */
interface ItemDaLista { ensaio: Ensaio; seguintes: Ensaio[] }

/** Junta as ocorrências de cada série (em ordem de data) na primeira delas; Ensaio avulso fica sozinho. */
function agruparSeries(ensaios: Ensaio[]): ItemDaLista[] {
  const itens: ItemDaLista[] = [];
  const daSerie = new Map<number, ItemDaLista>();
  for (const e of ensaios) {
    const grupo = e.serieId === null ? undefined : daSerie.get(e.serieId);
    if (grupo) { grupo.seguintes.push(e); continue; }
    const item = { ensaio: e, seguintes: [] };
    itens.push(item);
    if (e.serieId !== null) daSerie.set(e.serieId, item);
  }
  return itens;
}

function BotaoMaisSemanas({ quantas, aberto, aoAlternar }: { quantas: number; aberto: boolean; aoAlternar: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={aberto}
      onClick={aoAlternar}
      className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 justify-self-start rounded-lg px-2 text-[0.84rem] font-bold text-marca-texto"
    >
      <span>e mais {quantas === 1 ? '1 semana' : `${quantas} semanas`}</span>
      <ChevronDown className={`h-4 w-4 transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
  );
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
  const [compartilharAlvo, setCompartilharAlvo] = useState<Ensaio | null>(null);
  const [agendaAlvo, setAgendaAlvo] = useState<Ensaio | null>(null);
  const [repertorioEnsaioAlvo, setRepertorioEnsaioAlvo] = useState<Ensaio | null>(null);
  const [calMobAberto, setCalMobAberto] = useState(false);
  const [textoNota, setTextoNota] = useState<Record<number, string>>({});
  const [textoPauta, setTextoPauta] = useState<Record<number, string>>({});
  const [seriesAbertas, setSeriesAbertas] = useState<Set<number>>(() => new Set());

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

  const notaPautaMut = useMutation({
    mutationFn: ({ id, texto }: { id: number; texto: string }) =>
      api.post(`/api/ensaios/${id}/notas`, { momento: 'pauta', texto }),
    onSuccess: (_d, { id }) => {
      setTextoPauta(prev => ({ ...prev, [id]: '' }));
      avisar('Item adicionado à pauta.');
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

  const aceitarSugestaoMut = useMutation({
    mutationFn: ({ ensaioId, sugestaoId }: { ensaioId: number; sugestaoId: number }) =>
      api.post(`/api/ensaios/${ensaioId}/sugestoes/${sugestaoId}/aceitar`),
    onSuccess: () => {
      avisar('Horário aceito! Ensaio remarcado e sala aprovada automaticamente.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      qc.invalidateQueries({ queryKey: qk.avisos });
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
  // O Histórico guarda as anotações de cada ocorrência: lá, um Ensaio por item.
  const itens = aba === 'historico' ? historico.map(e => ({ ensaio: e, seguintes: [] })) : agruparSeries(proximos);
  const selecionado = ensaioUrl || (desktop ? exibidos[0] || null : null);
  // A série abre ao tocar em "e mais N semanas", ou sozinha quando a ocorrência escolhida está entre as seguintes.
  const serieAberta = ({ ensaio: e, seguintes }: ItemDaLista) =>
    e.serieId !== null && (seriesAbertas.has(e.serieId) || seguintes.some(o => o.id === selecionado?.id));
  const alternarSerie = (serieId: number) => setSeriesAbertas(antes => {
    const depois = new Set(antes);
    if (!depois.delete(serieId)) depois.add(serieId);
    return depois;
  });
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

  // Linha enxuta da lista ao lado do detalhe (desktop).
  const linhaDaLista = (e: Ensaio) => {
    const confirmados = e.participantes.filter(p => p.status === 'confirmado').length;
    return (
      <Link
        to={urlDoEnsaio(e, aba === 'historico')}
        aria-current={selecionado?.id === e.id ? 'true' : undefined}
        className={`btn-tactil grid gap-1 rounded-xl border px-3.5 py-2.5 no-underline ${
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
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.78rem] text-suave">
          <span className="truncate">{e.banda.titulo} · {formatarDataHora(e.dataInicio)}</span>
          {aba !== 'historico' && <span>· {confirmados}/{e.participantes.length}</span>}
          {e.salaId && e.reservaStatus && (
            <span className={`rounded-full px-2 py-0.5 text-[0.75rem] font-bold ${
              e.reservaStatus === 'aprovada'
                ? 'bg-ok-tint text-ok'
                : e.reservaStatus === 'recusada'
                  ? 'bg-erro-tint text-erro'
                  : 'bg-aviso-tint text-aviso'
            }`}>
              {e.reservaStatus === 'aprovada' ? 'Sala aprovada' : e.reservaStatus === 'recusada' ? 'Sala recusada' : 'Aguardando escola'}
            </span>
          )}
        </span>
      </Link>
    );
  };

  const abrirCompartilhar = async (e: Ensaio) => {
    const compartilhado = await tentarCompartilharNativo(e);
    if (!compartilhado) setCompartilharAlvo(e);
  };

  const itensMenuEnsaio = (e: Ensaio): ItemMenu[] => {
    const listaMenu: ItemMenu[] = [];
    if (e.podeGerir) listaMenu.push({ rotulo: 'Editar', aoEscolher: () => setEditarAlvo(e) });
    listaMenu.push({ rotulo: 'Compartilhar', aoEscolher: () => { void abrirCompartilhar(e); } });
    listaMenu.push({ rotulo: 'Agenda', aoEscolher: () => setAgendaAlvo(e) });
    if (e.podeCancelar) listaMenu.push({ rotulo: 'Cancelar ensaio', aoEscolher: () => setCancelarAlvo(e), perigo: true });
    return listaMenu;
  };

  // Card enxuto da lista no celular (pauta, participantes e histórico completo abrem ao tocar).
  const cartaoEnxuto = (e: Ensaio) => {
    const passado = terminou(e);
    const confirmados = e.participantes.filter(p => p.status === 'confirmado').length;
    const pautaQtd = e.notas.filter(n => n.momento === 'pauta').length;
    const destino = urlDoEnsaio(e, passado);
    return (
      <article
        className={`grid gap-2.5 rounded-2xl border bg-superficie p-3.5 ${
          !passado && e.meuStatus === 'pendente' ? 'card-compativel' : 'border-borda'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <Link to={destino} className="grid min-w-0 flex-1 gap-1 text-inherit no-underline">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${
                e.podeGerir ? 'bg-marca-tint text-marca-texto' : 'bg-alta text-suave'
              }`}>
                {e.banda.titulo}
              </span>
              {passado
                ? <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-ok">Realizado</span>
                : <SeloPresenca status={e.meuStatus} />}
              {e.salaId && e.reservaStatus && (
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${
                  e.reservaStatus === 'aprovada'
                    ? 'bg-ok-tint text-ok'
                    : e.reservaStatus === 'recusada'
                      ? 'bg-erro-tint text-erro'
                      : 'bg-aviso-tint text-aviso'
                }`}>
                  {e.reservaStatus === 'aprovada' ? 'Sala aprovada' : e.reservaStatus === 'recusada' ? 'Sala recusada' : 'Aguardando escola'}
                </span>
              )}
            </span>
            <strong className="flex flex-wrap items-center gap-1.5 text-[1rem] font-bold text-forte">
              <span>{e.titulo}</span>
              {e.repete && <SeloSerie />}
            </strong>
            <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[0.8rem] text-suave">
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
              <span>{confirmados}/{e.participantes.length} confirmados{pautaQtd > 0 ? ` · ${pautaQtd} na pauta` : ''}</span>
            </span>
          </Link>
          {!passado && <MenuAcoes rotulo={`Mais ações de ${e.titulo}`} itens={itensMenuEnsaio(e)} />}
        </div>

        {!passado && e.salaId && e.reservaStatus === 'recusada' && (
          <div className="grid gap-2 rounded-xl border border-erro/40 bg-erro-tint p-2.5">
            <div className="flex items-start gap-2 text-[0.82rem] text-erro">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              <span className="min-w-0">{e.reservaJustificativa || 'Horário indisponível na escola.'}</span>
            </div>
            {e.podeGerir && (e.sugestoesHorario?.length ?? 0) > 0 && e.sugestoesHorario!.map(s => (
              <button
                key={s.id}
                type="button"
                disabled={aceitarSugestaoMut.isPending}
                onClick={() => aceitarSugestaoMut.mutate({ ensaioId: e.id, sugestaoId: s.id })}
                className="btn-tactil flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl bg-marca px-3 py-2 text-left text-[0.82rem] font-bold text-sobre-marca disabled:opacity-50"
              >
                <span className="min-w-0">
                  <span className="block">{formatarDataHora(s.dataInicio)} ({formatarDuracao(s.duracaoMin)})</span>
                  <span className="block text-[0.75rem] font-medium opacity-90">{s.salaNome}</span>
                </span>
                <span className="inline-flex flex-none items-center gap-1 whitespace-nowrap">
                  Aceitar
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!passado && (
            <>
              <button
                type="button"
                aria-pressed={e.meuStatus === 'confirmado'}
                onClick={() => presencaMut.mutate({ id: e.id, status: 'confirmado' })}
                className={`btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 text-[0.8rem] font-bold ${
                  e.meuStatus === 'confirmado' ? 'border-ok bg-ok-tint text-ok' : 'border-borda bg-fundo text-forte'
                }`}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Vou
              </button>
              <button
                type="button"
                aria-pressed={e.meuStatus === 'recusado'}
                onClick={() => presencaMut.mutate({ id: e.id, status: 'recusado' })}
                className={`btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 text-[0.8rem] font-bold ${
                  e.meuStatus === 'recusado' ? 'border-erro bg-erro-tint text-erro' : 'border-borda bg-fundo text-suave'
                }`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Não vou
              </button>
            </>
          )}
          <Link
            to={destino}
            className="btn-tactil ml-auto inline-flex min-h-[44px] items-center gap-1 px-2 text-[0.82rem] font-bold text-marca-texto no-underline"
          >
            <span>{passado ? 'Ver anotações' : 'Pauta e detalhes'}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </article>
    );
  };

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
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${
                e.podeGerir ? 'bg-marca-tint text-marca-texto' : 'bg-alta text-suave'
              }`}>
                {e.podeGerir ? 'Minha banda' : 'Convite'} · {e.banda.titulo}
              </span>
              {passado
                ? <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-ok">Realizado</span>
                : <SeloPresenca status={e.meuStatus} />
              }
            </div>
            <h2 className="text-[1.08rem] font-bold text-forte">
              {linkNoTitulo
                ? <Link to={`/ensaios?${new URLSearchParams({ ...(passado ? { aba: 'historico' } : {}), ensaio: String(e.id) })}`} className="text-inherit no-underline">{e.titulo}</Link>
                : e.titulo}
            </h2>
          </div>
          {!passado && <MenuAcoes rotulo={`Mais ações de ${e.titulo}`} itens={itensMenuEnsaio(e)} />}
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem] text-suave">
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
          {e.salaId && e.reservaStatus && (
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${
              e.reservaStatus === 'aprovada'
                ? 'bg-ok-tint text-ok'
                : e.reservaStatus === 'recusada'
                  ? 'bg-erro-tint text-erro'
                  : 'bg-aviso-tint text-aviso'
            }`}>
              {e.reservaStatus === 'aprovada' ? 'Sala aprovada' : e.reservaStatus === 'recusada' ? 'Sala recusada' : 'Aguardando escola'}
            </span>
          )}
        </div>

        {!passado && e.salaId && e.reservaStatus === 'recusada' && (
          <div className="grid gap-2.5 rounded-xl border border-erro/40 bg-erro-tint p-3">
            <div className="flex items-start gap-2 text-[0.84rem] text-erro">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              <div className="min-w-0">
                <strong className="block">Motivo da escola:</strong>
                <span>{e.reservaJustificativa || 'Horário indisponível na escola.'}</span>
              </div>
            </div>
            {e.podeGerir && (e.sugestoesHorario?.length ?? 0) > 0 && (
              <div className="grid gap-2">
                <span className="text-[0.8rem] font-bold text-forte">
                  Horários alternativos sugeridos pela escola (já pré-aprovados):
                </span>
                {e.sugestoesHorario!.map(s => (
                  <button
                    key={s.id}
                    type="button"
                    disabled={aceitarSugestaoMut.isPending}
                    onClick={() => aceitarSugestaoMut.mutate({ ensaioId: e.id, sugestaoId: s.id })}
                    className="btn-tactil flex min-h-[52px] w-full items-center justify-between gap-2.5 rounded-xl bg-marca px-3.5 py-2.5 text-left text-[0.84rem] font-bold text-sobre-marca disabled:opacity-50"
                  >
                    <span className="min-w-0">
                      <span className="block">{formatarDataHora(s.dataInicio)} ({formatarDuracao(s.duracaoMin)})</span>
                      <span className="block text-[0.76rem] font-medium opacity-90">{s.salaNome}</span>
                    </span>
                    <span className="inline-flex flex-none items-center gap-1 whitespace-nowrap">
                      Aceitar
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!passado ? (
          <>
            <div className="grid gap-2 rounded-xl border border-borda bg-fundo px-3 py-2.5 text-[0.82rem] text-texto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                  <span>Pauta do ensaio</span>
                  <span>{pauta.filter(n => n.concluido).length}/{pauta.length}</span>
                </div>
                {e.podeGerir && (
                  <button
                    type="button"
                    onClick={() => setRepertorioEnsaioAlvo(e)}
                    className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.8rem] font-bold text-marca-texto hover:bg-alta"
                  >
                    <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Do repertório</span>
                  </button>
                )}
              </div>
              {pauta.length > 0 ? (
                <ul className="grid gap-1.5">
                  {pauta.map(item => (
                    <li key={item.id} className="grid gap-1">
                      <button
                        type="button"
                        aria-pressed={item.concluido}
                        disabled={!e.podeGerir}
                        onClick={() => toggleNotaMut.mutate({ ensaioId: e.id, notaId: item.id, concluido: !item.concluido })}
                        className="flex min-h-[44px] w-full items-center gap-2 text-left text-[0.84rem] disabled:cursor-default"
                      >
                        <span className={`grid h-4 w-4 flex-none place-items-center rounded border ${
                          item.concluido ? 'border-ok bg-ok text-sobre-marca' : 'border-borda bg-superficie'
                        }`}>
                          {item.concluido && <Check className="h-3 w-3" aria-hidden="true" />}
                        </span>
                        <span className={item.concluido ? 'text-suave line-through' : 'text-texto'}>{item.texto}</span>
                      </button>
                      {item.musica && (item.musica.tom || item.musica.links.length > 0) && (
                        <div className="grid gap-1 pb-1 pl-6">
                          {item.musica.tom && (
                            <p className="text-[0.78rem] text-suave">{item.musica.tom}</p>
                          )}
                          <LinksMusicaChips links={item.musica.links} />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[0.8rem] text-suave">Nenhum item na pauta ainda.</p>
              )}
              <PendenciasDaPauta ensaio={e} />
              {e.podeGerir && (
                <form
                  className="flex gap-1.5 pt-1"
                  onSubmit={ev => {
                    ev.preventDefault();
                    const txt = (textoPauta[e.id] || '').trim();
                    if (!txt) return;
                    notaPautaMut.mutate({ id: e.id, texto: txt });
                  }}
                >
                  <input
                    type="text"
                    aria-label="Adicionar item na pauta"
                    maxLength={200}
                    value={textoPauta[e.id] || ''}
                    onChange={ev => setTextoPauta(prev => ({ ...prev, [e.id]: ev.target.value }))}
                    placeholder="+ Adicionar item na pauta..."
                    className="min-h-[44px] flex-1 rounded-lg border border-borda bg-superficie px-2.5 text-[0.82rem] text-forte"
                  />
                  <button
                    type="submit"
                    disabled={notaPautaMut.isPending || !(textoPauta[e.id] || '').trim()}
                    className="btn-tactil min-h-[44px] min-w-[44px] rounded-lg border border-borda bg-alta px-3 text-[0.78rem] font-bold text-forte disabled:opacity-50"
                  >
                    Adicionar
                  </button>
                </form>
              )}
            </div>

            <div className="grid gap-2 border-t border-borda pt-2.5">
              {e.participantes.map(p => (
                <div key={p.usuarioId} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar pessoa={{ id: p.usuarioId, nome: p.nome, temFoto: p.temFoto, fotoVersao: p.fotoVersao }} tamanho="pequeno" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[0.84rem] font-bold text-forte">
                        <span className="truncate">{p.nome}</span>
                        {p.tipo === 'candidato' && (
                          <span className="rounded-full bg-marca-tint px-1.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">Tryout</span>
                        )}
                      </p>
                      {p.instrumentos.length > 0 && (
                        <p className="truncate text-[0.75rem] text-suave">{p.instrumentos.join(' · ')}</p>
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
                aria-pressed={e.meuStatus === 'confirmado'}
                onClick={() => presencaMut.mutate({ id: e.id, status: 'confirmado' })}
                className={`btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 text-[0.8rem] font-bold ${
                  e.meuStatus === 'confirmado' ? 'border-ok bg-ok-tint text-ok' : 'border-borda bg-fundo text-forte'
                }`}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Vou
              </button>
              <button
                type="button"
                aria-pressed={e.meuStatus === 'recusado'}
                onClick={() => presencaMut.mutate({ id: e.id, status: 'recusado' })}
                className={`btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 text-[0.8rem] font-bold ${
                  e.meuStatus === 'recusado' ? 'border-erro bg-erro-tint text-erro' : 'border-borda bg-fundo text-suave'
                }`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Não vou
              </button>
            </div>
          </>
        ) : (
          <div className="grid gap-2 border-t border-borda pt-2.5">
            <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">
              Anotações pós-ensaio ({notasPos.length})
            </span>
            {notasPos.length > 0 ? (
              <div className="grid gap-1.5">
                {notasPos.map(n => (
                  <div key={n.id} className="rounded-xl border border-borda bg-fundo px-3 py-2 text-[0.82rem]">
                    <p className="text-[0.75rem] font-bold text-marca-texto">{n.autorNome}</p>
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

      {aba === 'proximos' && (!ensaioUrl || desktop) && <CartaoEnquetes />}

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
                {itens.map(item => (
                  <li key={item.ensaio.id} className="grid gap-2">
                    {linhaDaLista(item.ensaio)}
                    {item.seguintes.length > 0 && (
                      <>
                        <BotaoMaisSemanas quantas={item.seguintes.length} aberto={serieAberta(item)} aoAlternar={() => alternarSerie(item.ensaio.serieId!)} />
                        {serieAberta(item) && (
                          <ul className="grid gap-2 border-l-2 border-borda pl-3" aria-label={`Próximas semanas de ${item.ensaio.titulo}`}>
                            {item.seguintes.map(o => <li key={o.id}>{linhaDaLista(o)}</li>)}
                          </ul>
                        )}
                      </>
                    )}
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
          <div className="grid gap-3">
            <button
              type="button"
              aria-expanded={calMobAberto}
              onClick={() => setCalMobAberto(v => !v)}
              className="btn-tactil flex min-h-[44px] items-center justify-between rounded-xl border border-borda bg-superficie px-3.5 text-[0.88rem] font-bold text-forte"
            >
              <span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4" aria-hidden="true" />Calendário do mês</span>
              <ChevronDown className={`h-4 w-4 text-suave transition-transform ${calMobAberto ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            {calMobAberto && (
              <CalendarioMensal
                ensaios={todos}
                diaSelecionado={selecionado ? chaveDoDia(selecionado.dataInicio) : ''}
                aoEscolherDia={escolherDia}
                agoraMs={agoraMs}
              />
            )}
            <ul className="grid gap-3">
              {itens.map(item => (
                <li key={item.ensaio.id} className="grid gap-1.5">
                  {cartaoEnxuto(item.ensaio)}
                  {item.seguintes.length > 0 && (
                    <>
                      <BotaoMaisSemanas quantas={item.seguintes.length} aberto={serieAberta(item)} aoAlternar={() => alternarSerie(item.ensaio.serieId!)} />
                      {serieAberta(item) && (
                        <ul className="grid gap-2" aria-label={`Próximas semanas de ${item.ensaio.titulo}`}>
                          {item.seguintes.map(o => (
                            <li key={o.id}>
                              <Link
                                to={urlDoEnsaio(o, false)}
                                className="btn-tactil flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-borda bg-superficie px-3.5 py-2 no-underline"
                              >
                                <span className="min-w-0 truncate text-[0.86rem] text-forte">
                                  <strong>{o.titulo}</strong> · {formatarDataHora(o.dataInicio)}
                                </span>
                                <SeloPresenca status={o.meuStatus} />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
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

      <FolhaAgendarEnsaio aberto={abrirNovo} aoFechar={() => setAbrirNovo(false)} aoCriarEnquete={() => setParams({})} />

      {cancelarAlvo && <FolhaCancelarEnsaio ensaio={cancelarAlvo} aoFechar={() => setCancelarAlvo(null)} />}
      {editarAlvo && <FolhaEditarEnsaio ensaio={editarAlvo} aoFechar={() => setEditarAlvo(null)} />}
      {compartilharAlvo && <FolhaCompartilharEnsaio ensaio={compartilharAlvo} aoFechar={() => setCompartilharAlvo(null)} />}
      {agendaAlvo && <FolhaAgendaEnsaio ensaio={agendaAlvo} aoFechar={() => setAgendaAlvo(null)} />}
      {repertorioEnsaioAlvo && (
        <FolhaEscolherMusicaRepertorio
          bandaId={repertorioEnsaioAlvo.banda.id}
          ensaioId={repertorioEnsaioAlvo.id}
          jaNaPautaIds={new Set(
            (ensaiosQuery.data?.find(x => x.id === repertorioEnsaioAlvo.id) ?? repertorioEnsaioAlvo)
              .notas
              .filter(n => n.momento === 'pauta' && !n.concluido && n.musica)
              .map(n => n.musica!.id)
          )}
          aoFechar={() => setRepertorioEnsaioAlvo(null)}
        />
      )}
    </div>
  );
}
