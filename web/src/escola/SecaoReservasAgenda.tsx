// Seções Reservas e Agenda semanal (Dom–Sáb, 08h–22h sem buracos) + modal de recusa com sugestões e detalhe.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Lock, MessageSquare, Plus, RotateCcw, UserCheck, UserX, X } from 'lucide-react';
import { JANELA_COMPARECIMENTO_ANTES_MIN } from '@shared/schemas';
import type { AgendaSemanaEscola, ComparecimentoReserva, EscolaResumo, ExpedienteDia, ReservaEscola, RespostaComparecimentoReserva, SalaEscola } from '@shared/tipos';
import { formatarMinutosHora, intervalosSobrepoem } from '@shared/escola-agenda';
import {
  chaveDoDia,
  DIAS_SEMANA,
  formatarDataCurta,
  formatarDataHora,
  formatarDiaDaSemana,
  formatarHora,
  FUSO_BRASILIA,
  instanteDe,
  partesDoInstante
} from '@shared/tempo';
import { api, erroDe } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ModalEscola } from './ModalEscola.tsx';
import { ModalBloqueioSala, type PrePreenchimentoBloqueio } from './SecaoSalas.tsx';
import type { ComEscola } from './FiltroMultiEscolas.tsx';

const MINUTO = 60_000;
const DIA = 86_400_000;

function formatarIsoCurto(iso: string): string {
  return formatarDataCurta(instanteDe(iso, '12:00', { fuso: FUSO_BRASILIA }), { fuso: FUSO_BRASILIA });
}

function proximaDataExpediente(baseMs: number, expediente?: ExpedienteDia[]): { data: string; hora: string } {
  const inicioBase = Math.max(baseMs, Date.now());
  for (let delta = 1; delta <= 7; delta++) {
    const ms = inicioBase + delta * DIA;
    const p = partesDoInstante(ms, { fuso: FUSO_BRASILIA });
    const regra = expediente?.find(d => d.dia === p.diaSemana && d.ativo);
    if (!expediente || regra) {
      return {
        data: chaveDoDia(ms, { fuso: FUSO_BRASILIA }),
        hora: regra ? formatarMinutosHora(regra.inicioMin) : formatarHora(baseMs, { fuso: FUSO_BRASILIA })
      };
    }
  }
  return {
    data: chaveDoDia(inicioBase + DIA, { fuso: FUSO_BRASILIA }),
    hora: formatarHora(baseMs, { fuso: FUSO_BRASILIA })
  };
}

const MOTIVOS_RAPIDOS = [
  { rotulo: 'Aula fixa no horário', texto: 'Horário reservado para aula fixa da escola.' },
  { rotulo: 'Conflito com outra banda', texto: 'Conflito com outra banda já confirmada na sala.' },
  { rotulo: 'Manutenção da sala', texto: 'Sala passará por manutenção técnica neste horário.' }
];

interface SugestaoRascunho {
  salaId: number;
  data: string;
  hora: string;
}

export function ModalRecusarReserva({
  escolaId,
  reserva,
  salasAtivas,
  aoFechar
}: {
  escolaId: number;
  reserva: ReservaEscola;
  salasAtivas: { id: number; nome: string; expediente?: ExpedienteDia[] }[];
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [justificativa, setJustificativa] = useState('');
  const [sugestoes, setSugestoes] = useState<SugestaoRascunho[]>(() => {
    const salaInicial = salasAtivas.find(s => s.id === reserva.salaId) ?? salasAtivas[0];
    const padrao = proximaDataExpediente(reserva.dataInicio, salaInicial?.expediente);
    return [{
      salaId: salaInicial?.id ?? reserva.salaId,
      data: padrao.data,
      hora: padrao.hora
    }];
  });

  const recusarMut = useMutation({
    mutationFn: () => api.post(`/api/escola/${escolaId}/reservas/${reserva.id}/recusar`, {
      justificativa,
      sugestoes: sugestoes.map(s => ({
        salaId: s.salaId,
        dataInicio: instanteDe(s.data, s.hora, { fuso: FUSO_BRASILIA }),
        duracaoMin: reserva.duracaoMin
      }))
    }),
    onSuccess: () => {
      avisar(sugestoes.length
        ? `Reserva recusada com ${sugestoes.length} sugestão(ões) enviada(s) à banda.`
        : 'Reserva recusada e banda avisada.');
      qc.invalidateQueries({ queryKey: ['escola'] });
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const atualizarSug = (idx: number, patch: Partial<SugestaoRascunho>) => {
    setSugestoes(prev => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  return (
    <ModalEscola
      titulo={`Recusar reserva · ${reserva.bandaTitulo}`}
      aoFechar={aoFechar}
      onSubmit={e => { e.preventDefault(); recusarMut.mutate(); }}
      rodape={
        <>
          <button type="button" onClick={aoFechar} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={recusarMut.isPending || justificativa.trim().length < 8}
            className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50"
          >
            {recusarMut.isPending ? 'Enviando...' : 'Confirmar recusa e avisar banda'}
          </button>
        </>
      }
    >
      <div className="rounded-lg bg-alta px-3.5 py-2.5 text-[0.84rem] text-texto">
        <strong className="text-forte">Pedido:</strong> {reserva.salaNome} · {formatarDataHora(reserva.dataInicio, { fuso: FUSO_BRASILIA })} até {formatarHora(reserva.dataInicio + reserva.duracaoMin * MINUTO, { fuso: FUSO_BRASILIA })}
      </div>

      <div className="grid gap-2">
        <label htmlFor="justificativa-recusa" className="text-[0.84rem] font-bold text-forte">
          Justificativa obrigatória (visível para a banda)
        </label>
        <div className="flex flex-wrap gap-2" aria-label="Motivos frequentes">
          {MOTIVOS_RAPIDOS.map(m => (
            <button
              key={m.rotulo}
              type="button"
              onClick={() => setJustificativa(m.texto)}
              className="btn-tactil min-h-[44px] rounded-full border border-borda bg-fundo px-3 text-[0.82rem] font-semibold text-texto hover:border-marca hover:text-marca-texto"
            >
              {m.rotulo}
            </button>
          ))}
        </div>
        <textarea
          id="justificativa-recusa"
          rows={3}
          required
          minLength={8}
          maxLength={500}
          value={justificativa}
          onChange={e => setJustificativa(e.target.value)}
          placeholder="Explique brevemente o motivo da recusa..."
          className="w-full rounded-lg border border-borda bg-fundo px-3 py-2 text-[0.9rem] text-forte"
        />
      </div>

      <div className="grid gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-[0.86rem] text-forte">Recomendar horários alternativos (opcional, até 3)</strong>
          {sugestoes.length < 3 && salasAtivas.length > 0 && (
            <button
              type="button"
              onClick={() => setSugestoes(prev => [...prev, {
                salaId: salasAtivas[0].id,
                data: chaveDoDia(reserva.dataInicio + (prev.length + 1) * DIA, { fuso: FUSO_BRASILIA }),
                hora: formatarHora(reserva.dataInicio, { fuso: FUSO_BRASILIA })
              }])}
              className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte hover:bg-alta"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Sugerir horário
            </button>
          )}
        </div>
        <p className="m-0 text-[0.8rem] text-suave">
          Se a banda aceitar uma sugestão no app, o ensaio é remarcado e aprovado automaticamente.
        </p>

        {sugestoes.map((s, idx) => (
          <div key={idx} className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] items-center gap-2">
            <select
              aria-label={`Sala da sugestão ${idx + 1}`}
              value={s.salaId}
              onChange={e => atualizarSug(idx, { salaId: Number(e.target.value) })}
              className="min-h-[44px] w-full min-w-0 rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte"
            >
              {salasAtivas.map(sa => <option key={sa.id} value={sa.id}>{sa.nome}</option>)}
            </select>
            <input
              type="date"
              required
              aria-label={`Data da sugestão ${idx + 1}`}
              value={s.data}
              onChange={e => atualizarSug(idx, { data: e.target.value })}
              className="min-h-[44px] w-full min-w-0 rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte"
            />
            <input
              type="time"
              required
              aria-label={`Hora da sugestão ${idx + 1}`}
              value={s.hora}
              onChange={e => atualizarSug(idx, { hora: e.target.value })}
              className="min-h-[44px] w-full min-w-0 rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte"
            />
            <button
              type="button"
              onClick={() => setSugestoes(prev => prev.filter((_, i) => i !== idx))}
              aria-label={`Remover sugestão ${idx + 1}`}
              className="btn-tactil grid h-[44px] w-[44px] flex-none place-items-center rounded-lg border border-erro/35 bg-erro-tint text-erro"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ModalEscola>
  );
}

function AlertaFaltasRecentes({ faltas }: { faltas: number }) {
  if (faltas <= 0) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-aviso/35 bg-aviso-tint px-3 py-2 text-[0.82rem] font-semibold text-aviso">
      <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
      <span>
        Histórico da escola: esta banda teve {faltas} {faltas === 1 ? 'falta' : 'faltas'} nos últimos 90 dias.
      </span>
    </div>
  );
}

export function ControlesComparecimento({
  escolaId,
  reserva,
  aoAtualizar
}: {
  escolaId: number;
  reserva: ReservaEscola;
  aoAtualizar?: (res: RespostaComparecimentoReserva) => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [editandoObs, setEditandoObs] = useState(false);
  const [obsRascunho, setObsRascunho] = useState(reserva.comparecimentoObs ?? '');

  const agoraMs = Date.now();
  const podeCompareceu = agoraMs >= reserva.dataInicio - JANELA_COMPARECIMENTO_ANTES_MIN * MINUTO;
  const podeFalta = agoraMs >= reserva.dataInicio;

  const mut = useMutation({
    mutationFn: (dados: { comparecimento: ComparecimentoReserva | null; observacao?: string }) =>
      api.patch<RespostaComparecimentoReserva>(`/api/escola/${escolaId}/reservas/${reserva.id}/comparecimento`, dados),
    onSuccess: res => {
      if (res.comparecimento === 'compareceu') avisar('Comparecimento registrado: banda compareceu.');
      else if (res.comparecimento === 'nao_compareceu') avisar('Falta registrada no histórico interno da escola.');
      else avisar('Registro de comparecimento limpo.');
      setEditandoObs(false);
      setObsRascunho(res.comparecimentoObs ?? '');
      aoAtualizar?.(res);
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (reserva.status !== 'aprovada') return null;

  if (!podeCompareceu && reserva.comparecimento === null) {
    return (
      <p className="m-0 text-[0.8rem] text-suave">
        Comparecimento libera {JANELA_COMPARECIMENTO_ANTES_MIN} min antes do início da reserva.
      </p>
    );
  }

  return (
    <div className="grid gap-2 border-t border-borda pt-2.5">
      {reserva.comparecimentoObs && !editandoObs && (
        <div className="rounded-lg bg-alta px-3 py-2 text-[0.82rem] text-texto">
          <strong className="text-forte">Observação do comparecimento:</strong> {reserva.comparecimentoObs}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={mut.isPending || !podeCompareceu}
          aria-pressed={reserva.comparecimento === 'compareceu'}
          onClick={() => mut.mutate({ comparecimento: 'compareceu', observacao: reserva.comparecimentoObs ?? '' })}
          className={`btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-[0.82rem] font-bold disabled:opacity-50 ${
            reserva.comparecimento === 'compareceu'
              ? 'border-ok bg-ok-tint text-ok'
              : 'border-borda bg-fundo text-forte hover:border-ok/50 hover:bg-ok-tint hover:text-ok'
          }`}
        >
          <UserCheck className="h-4 w-4" aria-hidden="true" />
          Compareceu
        </button>

        <button
          type="button"
          disabled={mut.isPending || !podeFalta}
          title={!podeFalta ? 'A falta só pode ser registrada a partir do horário de início.' : undefined}
          aria-pressed={reserva.comparecimento === 'nao_compareceu'}
          onClick={() => mut.mutate({ comparecimento: 'nao_compareceu', observacao: reserva.comparecimentoObs ?? '' })}
          className={`btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-[0.82rem] font-bold disabled:opacity-50 ${
            reserva.comparecimento === 'nao_compareceu'
              ? 'border-erro bg-erro-tint text-erro'
              : 'border-borda bg-fundo text-forte hover:border-erro/50 hover:bg-erro-tint hover:text-erro'
          }`}
        >
          <UserX className="h-4 w-4" aria-hidden="true" />
          Não compareceu
        </button>

        {reserva.comparecimento !== null && (
          <>
            <button
              type="button"
              disabled={mut.isPending}
              onClick={() => {
                setObsRascunho(reserva.comparecimentoObs ?? '');
                setEditandoObs(v => !v);
              }}
              className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte hover:bg-alta"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              {reserva.comparecimentoObs ? 'Editar obs.' : 'Observação'}
            </button>

            <button
              type="button"
              disabled={mut.isPending}
              onClick={() => mut.mutate({ comparecimento: null, observacao: '' })}
              className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-semibold text-suave hover:bg-alta hover:text-forte"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Limpar registro
            </button>
          </>
        )}
      </div>

      {editandoObs && reserva.comparecimento !== null && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={e => {
            e.preventDefault();
            mut.mutate({ comparecimento: reserva.comparecimento, observacao: obsRascunho });
          }}
        >
          <label className="sr-only" htmlFor={`obs-comp-${reserva.id}`}>Observação do comparecimento</label>
          <input
            id={`obs-comp-${reserva.id}`}
            type="text"
            maxLength={200}
            value={obsRascunho}
            onChange={e => setObsRascunho(e.target.value)}
            placeholder="Ex.: chegaram 20 min atrasados ou avisaram no WhatsApp..."
            className="min-h-[44px] min-w-[220px] flex-1 rounded-lg border border-borda bg-fundo px-3 text-[0.86rem] text-forte"
          />
          <button
            type="submit"
            disabled={mut.isPending}
            className="btn-tactil min-h-[44px] rounded-lg bg-marca px-3.5 text-[0.82rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50"
          >
            Salvar obs.
          </button>
          <button
            type="button"
            onClick={() => setEditandoObs(false)}
            className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte hover:bg-alta"
          >
            Cancelar
          </button>
        </form>
      )}
    </div>
  );
}

export function CartaoReservaEscola({
  r,
  escolaId,
  escolaNome,
  aprovando,
  aoAprovar,
  aoRecusar
}: {
  r: ReservaEscola;
  escolaId?: number;
  escolaNome?: string;
  aprovando?: boolean;
  aoAprovar: (id: number) => void;
  aoRecusar: (r: ReservaEscola) => void;
}) {
  const temConflito = r.status === 'pendente' && r.conflitos.length > 0;
  const fimMs = r.dataInicio + r.duracaoMin * MINUTO;
  const encerradaSemRegistro = r.status === 'aprovada' && r.comparecimento === null && fimMs <= Date.now();
  return (
    <article className={`grid gap-2.5 rounded-xl border p-4 ${
      temConflito ? 'border-erro bg-erro-tint' : 'border-borda bg-superficie'
    }`}>
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[0.94rem]">
          {escolaNome && (
            <span className="rounded-full bg-azul-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-azul">
              {escolaNome}
            </span>
          )}
          <strong className="text-forte">{r.bandaTitulo}</strong>
          <span className="text-texto">· {r.titulo}</span>
          {r.contemMenores && (
            <span className="rounded-full bg-azul-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-azul">Turma -18</span>
          )}
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-1.5">
          {r.status === 'aprovada' && r.comparecimento === 'compareceu' && (
            <span className="whitespace-nowrap rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-ok">
              Compareceu
            </span>
          )}
          {r.status === 'aprovada' && r.comparecimento === 'nao_compareceu' && (
            <span className="whitespace-nowrap rounded-full bg-erro-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-erro">
              Não compareceu
            </span>
          )}
          {encerradaSemRegistro && (
            <span className="whitespace-nowrap rounded-full bg-aviso-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-aviso">
              Sem registro
            </span>
          )}
          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${
            r.status === 'aprovada'
              ? 'bg-ok-tint text-ok'
              : r.status === 'recusada'
                ? 'bg-erro-tint text-erro'
                : 'bg-aviso-tint text-aviso'
          }`}>
            {r.status === 'aprovada' ? 'Aprovada' : r.status === 'recusada' ? 'Recusada' : 'Aguardando aprovação'}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[0.84rem] text-suave">
        <span><strong className="text-forte">Sala:</strong> {r.salaNome}</span>
        <span>
          <strong className="text-forte">Quando:</strong> {formatarDiaDaSemana(r.dataInicio, { fuso: FUSO_BRASILIA })} · {formatarHora(r.dataInicio, { fuso: FUSO_BRASILIA })}–{formatarHora(fimMs, { fuso: FUSO_BRASILIA })}
        </span>
        <span><strong className="text-forte">Pedido por:</strong> {r.solicitanteNome}</span>
        <span>
          <strong className="text-forte">Participantes:</strong> {r.alunosEscola} aluno(s) da escola{r.externos > 0 ? ` + ${r.externos} externo(s)` : ' (100% escola)'}
        </span>
      </div>

      {r.status === 'pendente' && <AlertaFaltasRecentes faltas={r.faltasRecentesBanda} />}

      {r.conflitos.map((c, idx) => (
        <div key={idx} className="flex items-start gap-2 rounded-lg border border-erro/35 bg-erro-tint px-3 py-2 text-[0.82rem] font-semibold text-erro">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          <span>{c}</span>
        </div>
      ))}

      {r.justificativa && (
        <div className="rounded-lg bg-alta px-3 py-2 text-[0.84rem] text-texto">
          <strong className="text-forte">Justificativa:</strong> {r.justificativa}
          {r.sugestoes.length > 0 && (
            <div className="mt-1 text-[0.8rem] text-suave">
              <strong className="text-forte">Sugestões enviadas:</strong>{' '}
              {r.sugestoes.map(s => `${s.salaNome} (${formatarDataHora(s.dataInicio, { fuso: FUSO_BRASILIA })})`).join(' · ')}
            </div>
          )}
        </div>
      )}

      {r.status === 'pendente' && (
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={aprovando}
            onClick={() => aoAprovar(r.id)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-ok/35 bg-ok-tint px-3.5 text-[0.84rem] font-bold text-ok hover:bg-ok/20 disabled:opacity-50"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            Aprovar reserva
          </button>
          <button
            type="button"
            onClick={() => aoRecusar(r)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-erro/35 bg-erro-tint px-3.5 text-[0.84rem] font-bold text-erro hover:bg-erro/20"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Recusar / sugerir data
          </button>
        </div>
      )}

      {r.status === 'aprovada' && escolaId !== undefined && (
        <ControlesComparecimento escolaId={escolaId} reserva={r} />
      )}
    </article>
  );
}

export function SecaoReservas({ escolas }: { escolas: EscolaResumo[] }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const multi = escolas.length > 1;
  const idsKey = escolas.map(e => e.id).join(',');
  const [params, setParams] = useSearchParams();
  const statusUrl = params.get('status');
  const pedindoSemRegistro = params.get('comparecimento') === 'sem-registro';
  const filtroStatus: 'pendente' | 'aprovada' | 'recusada' | 'todas' =
    statusUrl === 'aprovada' || statusUrl === 'recusada' || statusUrl === 'todas'
      ? statusUrl
      : statusUrl === 'pendente'
        ? 'pendente'
        : pedindoSemRegistro
          ? 'aprovada'
          : 'pendente';
  const somenteSemRegistro = filtroStatus === 'aprovada' && pedindoSemRegistro;
  const mudarFiltroStatus = (novo: 'pendente' | 'aprovada' | 'recusada' | 'todas') => {
    const next = new URLSearchParams(params);
    next.set('status', novo);
    if (novo !== 'aprovada') next.delete('comparecimento');
    setParams(next);
  };
  const alternarSemRegistro = () => {
    const next = new URLSearchParams(params);
    next.set('status', 'aprovada');
    if (somenteSemRegistro) next.delete('comparecimento');
    else next.set('comparecimento', 'sem-registro');
    setParams(next);
  };
  const [filtroSala, setFiltroSala] = useState<string>('todas');
  const [recusarAlvo, setRecusarAlvo] = useState<ComEscola<ReservaEscola> | null>(null);

  const reservasQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'reservas'],
    queryFn: async () => {
      const listas = await Promise.all(
        escolas.map(async e => {
          const itens = await api.get<ReservaEscola[]>(`/api/escola/${e.id}/reservas?status=todas`);
          return itens.map(r => ({ ...r, _escolaId: e.id, _escolaNome: e.nome }));
        })
      );
      return listas.flat().sort((a, b) => a.dataInicio - b.dataInicio);
    },
    enabled: escolas.length > 0
  });

  const salasQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'salas'],
    queryFn: async () => {
      const listas = await Promise.all(
        escolas.map(async e => {
          const itens = await api.get<SalaEscola[]>(`/api/escola/${e.id}/salas`);
          return itens.map(s => ({ ...s, _escolaId: e.id, _escolaNome: e.nome }));
        })
      );
      return listas.flat();
    },
    enabled: escolas.length > 0
  });

  const aprovarMut = useMutation({
    mutationFn: ({ escolaId, ensaioId }: { escolaId: number; ensaioId: number }) =>
      api.post(`/api/escola/${escolaId}/reservas/${ensaioId}/aprovar`),
    onSuccess: () => {
      avisar('Reserva aprovada! Aviso enviado aos integrantes da banda.');
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const todas = reservasQuery.data || [];
  const salas = salasQuery.data || [];
  const agoraMs = Date.now();
  const filtroSalaAtivo = filtroSala !== 'todas' && salas.some(s => String(s.id) === filtroSala) ? filtroSala : 'todas';
  const encerradasSemRegistro = todas.filter(r =>
    r.status === 'aprovada'
    && r.comparecimento === null
    && r.dataInicio + r.duracaoMin * MINUTO <= agoraMs
    && (filtroSalaAtivo === 'todas' || String(r.salaId) === filtroSalaAtivo)
  ).length;
  const filtradas = todas.filter(r =>
    (filtroStatus === 'todas' || r.status === filtroStatus) &&
    (filtroSalaAtivo === 'todas' || String(r.salaId) === filtroSalaAtivo) &&
    (!somenteSemRegistro || (r.comparecimento === null && r.dataInicio + r.duracaoMin * MINUTO <= agoraMs))
  );

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.65rem] font-bold leading-tight text-forte">Reservas de salas</h1>
          <p className="mt-1 text-[0.9rem] text-suave">Aprove ou recuse pedidos de ensaio com justificativa e horários alternativos.</p>
        </div>
        <select
          aria-label="Filtrar reservas por sala"
          value={filtroSalaAtivo}
          onChange={e => setFiltroSala(e.target.value)}
          className="min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.88rem] text-forte"
        >
          <option value="todas">Todas as salas</option>
          {salas.map(s => (
            <option key={s.id} value={String(s.id)}>
              {multi ? `${s.nome} · ${s._escolaNome}` : s.nome}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div role="tablist" aria-label="Filtrar reservas por situação" className="inline-flex w-fit flex-wrap gap-1 rounded-lg bg-alta p-1">
          {([
            ['pendente', `Aguardando (${todas.filter(r => r.status === 'pendente').length})`],
            ['aprovada', `Aprovadas (${todas.filter(r => r.status === 'aprovada').length})`],
            ['recusada', `Recusadas (${todas.filter(r => r.status === 'recusada').length})`],
            ['todas', `Todas (${todas.length})`]
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={filtroStatus === k}
              onClick={() => mudarFiltroStatus(k)}
              className={`min-h-[44px] rounded-md px-3.5 text-[0.84rem] font-bold ${filtroStatus === k ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {filtroStatus === 'aprovada' && (
          <button
            type="button"
            aria-pressed={somenteSemRegistro}
            onClick={alternarSemRegistro}
            className={`btn-tactil min-h-[44px] rounded-lg border px-3.5 text-[0.84rem] font-bold ${
              somenteSemRegistro
                ? 'border-aviso bg-aviso-tint text-aviso'
                : 'border-borda bg-superficie text-forte hover:bg-alta'
            }`}
          >
            Somente sem registro ({encerradasSemRegistro})
          </button>
        )}
      </div>

      {reservasQuery.isLoading ? (
        <div className="grid gap-3">
          {[1, 2].map(i => <div key={i} className="h-32 animate-pulse rounded-xl border border-borda bg-superficie" />)}
        </div>
      ) : filtradas.length > 0 ? (
        <div className="grid gap-3">
          {filtradas.map(r => (
            <CartaoReservaEscola
              key={r.id}
              r={r}
              escolaId={r._escolaId}
              escolaNome={multi ? r._escolaNome : undefined}
              aprovando={aprovarMut.isPending}
              aoAprovar={id => aprovarMut.mutate({ escolaId: r._escolaId, ensaioId: id })}
              aoRecusar={() => setRecusarAlvo(r)}
            />
          ))}
        </div>
      ) : (
        <div className="grid justify-items-center gap-1.5 rounded-xl border-2 border-dashed border-borda bg-superficie px-6 py-10 text-center">
          <strong className="text-forte">Nenhuma reserva neste filtro</strong>
          <span className="text-[0.84rem] text-suave">Quando alunos solicitarem salas pelo app, os pedidos aparecem aqui.</span>
        </div>
      )}

      {recusarAlvo && (
        <ModalRecusarReserva
          escolaId={recusarAlvo._escolaId}
          reserva={recusarAlvo}
          salasAtivas={salas.filter(s => s.ativa && s._escolaId === recusarAlvo._escolaId)}
          aoFechar={() => setRecusarAlvo(null)}
        />
      )}
    </div>
  );
}

const FAIXAS_GRADE = [
  { rotulo: 'Manhã', sub: '00h–12h', iniMin: 0, fimMin: 12 * 60, iniStr: '08:00', fimStr: '12:00' },
  { rotulo: 'Meio-dia', sub: '12h–14h', iniMin: 12 * 60, fimMin: 14 * 60, iniStr: '12:00', fimStr: '14:00' },
  { rotulo: 'Tarde', sub: '14h–18h', iniMin: 14 * 60, fimMin: 18 * 60, iniStr: '14:00', fimStr: '18:00' },
  { rotulo: 'Noite', sub: '18h–24h', iniMin: 18 * 60, fimMin: 24 * 60, iniStr: '18:00', fimStr: '22:00' }
];

export function SecaoAgenda({ escolas, semanaIso, aoMudarSemana }: { escolas: EscolaResumo[]; semanaIso: string; aoMudarSemana: (iso: string) => void }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const multi = escolas.length > 1;
  const escolaPrincipal = escolas[0];
  const idsKey = escolas.map(e => e.id).join(',');
  const [filtroSala, setFiltroSala] = useState<string>('todas');
  const [modalBloq, setModalBloq] = useState<PrePreenchimentoBloqueio | null>(null);
  const [detalheRes, setDetalheRes] = useState<ComEscola<ReservaEscola> | null>(null);
  const [recusarAlvo, setRecusarAlvo] = useState<ComEscola<ReservaEscola> | null>(null);

  const agendaQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'agenda', semanaIso],
    queryFn: async () => {
      const listas = await Promise.all(
        escolas.map(async e => {
          const ag = await api.get<AgendaSemanaEscola>(`/api/escola/${e.id}/agenda?semana=${encodeURIComponent(semanaIso)}`);
          return { escola: e, ag };
        })
      );
      const base = listas[0].ag;
      return {
        inicioSemanaIso: base.inicioSemanaIso,
        dias: base.dias,
        salas: listas.flatMap(({ escola, ag }) =>
          ag.salas.map(s => ({ ...s, _escolaId: escola.id, _escolaNome: escola.nome }))
        ),
        bloqueios: listas.flatMap(({ escola, ag }) =>
          ag.bloqueios.map(b => ({ ...b, _escolaId: escola.id, _escolaNome: escola.nome }))
        ),
        reservas: listas.flatMap(({ escola, ag }) =>
          ag.reservas.map(r => ({ ...r, _escolaId: escola.id, _escolaNome: escola.nome }))
        )
      };
    },
    enabled: escolas.length > 0
  });

  const aprovarMut = useMutation({
    mutationFn: ({ escolaId, ensaioId }: { escolaId: number; ensaioId: number }) =>
      api.post(`/api/escola/${escolaId}/reservas/${ensaioId}/aprovar`),
    onSuccess: () => {
      avisar('Reserva aprovada!');
      setDetalheRes(null);
      qc.invalidateQueries({ queryKey: ['escola'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const deslocarSemana = (diasDelta: number) => {
    const baseMs = instanteDe(agendaQuery.data?.inicioSemanaIso || semanaIso || chaveDoDia(Date.now(), { fuso: FUSO_BRASILIA }), '12:00', { fuso: FUSO_BRASILIA });
    aoMudarSemana(chaveDoDia(baseMs + diasDelta * DIA, { fuso: FUSO_BRASILIA }));
  };

  const agenda = agendaQuery.data;
  const salas = agenda?.salas || [];
  const salasAtivas = salas.filter(s => s.ativa);
  const filtroSalaAtivo = filtroSala !== 'todas' && salas.some(s => String(s.id) === filtroSala) ? filtroSala : 'todas';
  const salaOk = (id: number) => filtroSalaAtivo === 'todas' || String(id) === filtroSalaAtivo;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.65rem] font-bold leading-tight text-forte">Agenda das salas</h1>
          <p className="mt-1 text-[0.9rem] text-suave">
            {agenda
              ? `Semana de ${DIAS_SEMANA[0]} ${formatarIsoCurto(agenda.dias[0].iso)} a ${DIAS_SEMANA[6]} ${formatarIsoCurto(agenda.dias[6].iso)} · Horário de Brasília`
              : 'Horário de Brasília'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => deslocarSemana(-7)} className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-borda bg-superficie px-3 text-[0.84rem] font-bold text-forte hover:bg-alta">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Anterior
          </button>
          <button type="button" onClick={() => aoMudarSemana(chaveDoDia(Date.now(), { fuso: FUSO_BRASILIA }))} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.84rem] font-bold text-forte hover:bg-alta">
            Esta semana
          </button>
          <button type="button" onClick={() => deslocarSemana(7)} className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-borda bg-superficie px-3 text-[0.84rem] font-bold text-forte hover:bg-alta">
            Próxima
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <select aria-label="Filtrar grade por sala" value={filtroSalaAtivo} onChange={e => setFiltroSala(e.target.value)} className="min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.86rem] text-forte">
            <option value="todas">Todas as salas</option>
            {salas.map(s => (
              <option key={s.id} value={String(s.id)}>
                {multi ? `${s.nome} · ${s._escolaNome}` : s.nome}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!salas.length}
            onClick={() => setModalBloq({ salaId: salas[0]?.id })}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-3.5 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo bloqueio
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[0.8rem] text-suave">
        <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-ok">Aprovada</span>
        <span className="rounded-full bg-erro-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-erro">Não compareceu</span>
        <span className="rounded-full bg-aviso-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-aviso">Aguardando</span>
        <span className="rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-suave">Bloqueio (aula / manutenção)</span>
        <span>· Clique em uma célula livre para bloquear horário</span>
      </div>

      {agendaQuery.isLoading || !agenda ? (
        <div className="h-96 animate-pulse rounded-xl border border-borda bg-superficie" />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-borda bg-superficie">
          <table className="w-full min-w-[860px] table-fixed border-collapse text-[0.78rem]">
            <thead>
              <tr className="bg-alta text-left text-forte">
                <th className="w-[86px] border border-borda p-2 font-bold">Faixa</th>
                {agenda.dias.map(d => (
                  <th key={d.iso} className="border border-borda p-2 font-bold">
                    {DIAS_SEMANA[d.diaSemana]} {formatarIsoCurto(d.iso)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FAIXAS_GRADE.map(faixa => (
                <tr key={faixa.rotulo}>
                  <th className="border border-borda bg-alta p-2 text-left align-top font-bold text-forte">
                    {faixa.rotulo}
                    <span className="block text-[0.75rem] font-normal text-suave">{faixa.sub}</span>
                  </th>
                  {agenda.dias.map(d => {
                    const bloqsCel = agenda.bloqueios.filter(b => {
                      if (!salaOk(b.salaId)) return false;
                      if (b.tipo === 'semanal') {
                        return b.diaSemana === d.diaSemana && b.horaInicioMin !== null && b.horaFimMin !== null
                          && intervalosSobrepoem(b.horaInicioMin, b.horaFimMin, faixa.iniMin, faixa.fimMin);
                      }
                      if (!b.inicioEm || !b.fimEm) return false;
                      const inicioFaixaMs = instanteDe(d.iso, '00:00', { fuso: FUSO_BRASILIA }) + faixa.iniMin * MINUTO;
                      const fimFaixaMs = instanteDe(d.iso, '00:00', { fuso: FUSO_BRASILIA }) + faixa.fimMin * MINUTO;
                      return intervalosSobrepoem(b.inicioEm, b.fimEm, inicioFaixaMs, fimFaixaMs);
                    });
                    const resCel = agenda.reservas.filter(r => {
                      if (!salaOk(r.salaId)) return false;
                      const inicioFaixaMs = instanteDe(d.iso, '00:00', { fuso: FUSO_BRASILIA }) + faixa.iniMin * MINUTO;
                      const fimFaixaMs = instanteDe(d.iso, '00:00', { fuso: FUSO_BRASILIA }) + faixa.fimMin * MINUTO;
                      return intervalosSobrepoem(r.dataInicio, r.dataInicio + r.duracaoMin * MINUTO, inicioFaixaMs, fimFaixaMs);
                    });

                    return (
                      <td key={d.iso} className="border border-borda p-1.5 align-top">
                        <div className="grid gap-1">
                          {bloqsCel.map(b => (
                            <div key={`b-${b.id}`} className="rounded-md border-l-[3px] border-suave bg-alta px-2 py-1.5 text-[0.75rem] font-semibold text-suave">
                              <span className="flex items-center gap-1">
                                <Lock className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                                {b.tipo === 'semanal' && b.horaInicioMin !== null && b.horaFimMin !== null
                                  ? `${formatarMinutosHora(b.horaInicioMin)}–${formatarMinutosHora(b.horaFimMin)}`
                                  : b.inicioEm && b.fimEm
                                    ? `${formatarHora(b.inicioEm, { fuso: FUSO_BRASILIA })}–${formatarHora(b.fimEm, { fuso: FUSO_BRASILIA })}`
                                    : ''}
                              </span>
                              <span className="block truncate text-forte">{b.motivo}</span>
                              <span className="block truncate text-[0.75rem] font-normal">
                                {multi ? `${b.salaNome} · ${b._escolaNome}` : b.salaNome}
                              </span>
                            </div>
                          ))}

                          {resCel.map(r => (
                            <button
                              key={`r-${r.id}`}
                              type="button"
                              onClick={() => setDetalheRes(r)}
                              className={`min-h-[44px] w-full rounded-md border-l-[3px] px-2 py-1.5 text-left text-[0.75rem] font-semibold leading-snug ${
                                r.comparecimento === 'nao_compareceu'
                                  ? 'border-erro bg-erro-tint text-erro'
                                  : r.status === 'aprovada'
                                    ? 'border-ok bg-ok-tint text-ok'
                                    : 'border-aviso bg-aviso-tint text-aviso'
                              }`}
                            >
                              <span className="block">
                                {formatarHora(r.dataInicio, { fuso: FUSO_BRASILIA })}–{formatarHora(r.dataInicio + r.duracaoMin * MINUTO, { fuso: FUSO_BRASILIA })} · {r.bandaTitulo}
                              </span>
                              <span className="block truncate font-normal opacity-90">
                                {multi ? `${r.salaNome} · ${r._escolaNome}` : r.salaNome}
                                {r.comparecimento === 'compareceu' ? ' · Compareceu' : r.comparecimento === 'nao_compareceu' ? ' · Falta' : ''}
                              </span>
                            </button>
                          ))}

                          {bloqsCel.length === 0 && resCel.length === 0 && salas.length > 0 && (
                            <button
                              type="button"
                              aria-label={`Bloquear horário em ${DIAS_SEMANA[d.diaSemana]} ${formatarIsoCurto(d.iso)} (${faixa.sub})`}
                              onClick={() => setModalBloq({
                                salaId: filtroSalaAtivo === 'todas' ? salas[0].id : Number(filtroSalaAtivo),
                                tipo: 'pontual',
                                diaSemana: d.diaSemana,
                                data: d.iso,
                                inicio: faixa.iniStr,
                                fim: faixa.fimStr
                              })}
                              className="flex min-h-[44px] w-full items-center justify-between rounded-md border border-dashed border-transparent px-2 py-1.5 text-[0.75rem] font-semibold text-suave hover:border-borda hover:bg-alta hover:text-forte"
                            >
                              <span>Livre</span>
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalBloq && (
        <ModalBloqueioSala
          escolaId={escolaPrincipal.id}
          salas={salas}
          inicial={modalBloq}
          aoFechar={() => setModalBloq(null)}
        />
      )}

      {detalheRes && (
        <ModalEscola
          titulo={`${detalheRes.bandaTitulo} · ${detalheRes.titulo}`}
          aoFechar={() => setDetalheRes(null)}
          rodape={
            <>
              <button type="button" onClick={() => setDetalheRes(null)} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte">Fechar</button>
              {detalheRes.status === 'pendente' && (
                <>
                  <button
                    type="button"
                    onClick={() => { const alvo = detalheRes; setDetalheRes(null); setRecusarAlvo(alvo); }}
                    className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-erro/35 bg-erro-tint px-3.5 text-[0.86rem] font-bold text-erro"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    Recusar / sugerir data
                  </button>
                  <button
                    type="button"
                    disabled={aprovarMut.isPending}
                    onClick={() => aprovarMut.mutate({ escolaId: detalheRes._escolaId, ensaioId: detalheRes.id })}
                    className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-ok/35 bg-ok-tint px-3.5 text-[0.86rem] font-bold text-ok"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Aprovar reserva
                  </button>
                </>
              )}
            </>
          }
        >
          <div className="grid gap-1.5 text-[0.88rem] text-texto">
            {multi && <p className="m-0"><strong className="text-forte">Escola:</strong> {detalheRes._escolaNome}</p>}
            <p className="m-0"><strong className="text-forte">Sala:</strong> {detalheRes.salaNome}</p>
            <p className="m-0">
              <strong className="text-forte">Quando:</strong> {formatarDataCurta(detalheRes.dataInicio, { fuso: FUSO_BRASILIA })} · {formatarHora(detalheRes.dataInicio, { fuso: FUSO_BRASILIA })}–{formatarHora(detalheRes.dataInicio + detalheRes.duracaoMin * MINUTO, { fuso: FUSO_BRASILIA })}
            </p>
            <p className="m-0"><strong className="text-forte">Solicitante:</strong> {detalheRes.solicitanteNome}</p>
            <p className="m-0">
              <strong className="text-forte">Participantes:</strong> {detalheRes.alunosEscola} aluno(s) da escola{detalheRes.externos > 0 ? ` + ${detalheRes.externos} externo(s)` : ' (100% escola)'}
            </p>
          </div>
          {detalheRes.conflitos.map((c, i) => (
            <div key={i} className="flex items-start gap-2 rounded-lg border border-erro/35 bg-erro-tint px-3 py-2 text-[0.84rem] font-semibold text-erro">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              <span>{c}</span>
            </div>
          ))}
          {detalheRes.status === 'pendente' && <AlertaFaltasRecentes faltas={detalheRes.faltasRecentesBanda} />}
          {detalheRes.status === 'aprovada' && (
            <ControlesComparecimento
              escolaId={detalheRes._escolaId}
              reserva={detalheRes}
              aoAtualizar={res => setDetalheRes(prev => (prev ? { ...prev, ...res } : null))}
            />
          )}
        </ModalEscola>
      )}

      {recusarAlvo && (
        <ModalRecusarReserva
          escolaId={recusarAlvo._escolaId}
          reserva={recusarAlvo}
          salasAtivas={salasAtivas.filter(s => s._escolaId === recusarAlvo._escolaId)}
          aoFechar={() => setRecusarAlvo(null)}
        />
      )}
    </div>
  );
}
