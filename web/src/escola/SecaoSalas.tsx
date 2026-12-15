// Seção Salas de ensaio + modais de cadastro/edição de sala (expediente por dia) e bloqueios semanais/pontuais.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, X } from 'lucide-react';
import type { BloqueioSala, ExpedienteDia, SalaEscola } from '@shared/tipos';
import {
  expedientePadraoSemana,
  formatarMinutosHora,
  parsearHoraMinutos,
  resumirExpediente
} from '@shared/escola-agenda';
import { chaveDoDia, DIAS_SEMANA, formatarDataCurta, formatarHora, FUSO_BRASILIA, instanteDe } from '@shared/tempo';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ModalConfirmacaoEscola, ModalEscola } from './ModalEscola.tsx';

export interface PrePreenchimentoBloqueio {
  salaId?: number;
  tipo?: 'semanal' | 'pontual';
  diaSemana?: number;
  data?: string;
  inicio?: string;
  fim?: string;
}

export function ModalBloqueioSala({
  escolaId,
  salas,
  inicial,
  aoFechar
}: {
  escolaId: number;
  salas: SalaEscola[] | { id: number; nome: string }[];
  inicial?: PrePreenchimentoBloqueio;
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [salaId, setSalaId] = useState<number>(inicial?.salaId || salas[0]?.id || 0);
  const [tipo, setTipo] = useState<'semanal' | 'pontual'>(inicial?.tipo ?? 'semanal');
  const [motivo, setMotivo] = useState('');
  const [diaSemana, setDiaSemana] = useState<number>(inicial?.diaSemana ?? 1);
  const [data, setData] = useState<string>(inicial?.data ?? chaveDoDia(Date.now(), { fuso: FUSO_BRASILIA }));
  const [inicio, setInicio] = useState<string>(inicial?.inicio ?? '18:00');
  const [fim, setFim] = useState<string>(inicial?.fim ?? '20:00');

  const salvarMut = useMutation({
    mutationFn: () => {
      const corpo = tipo === 'semanal'
        ? {
            tipo: 'semanal',
            motivo,
            diaSemana,
            horaInicioMin: parsearHoraMinutos(inicio),
            horaFimMin: parsearHoraMinutos(fim)
          }
        : {
            tipo: 'pontual',
            motivo,
            inicioEm: instanteDe(data, inicio, { fuso: FUSO_BRASILIA }),
            fimEm: instanteDe(data, fim, { fuso: FUSO_BRASILIA })
          };
      return api.post(`/api/escola/${escolaId}/salas/${salaId}/bloqueios`, corpo);
    },
    onSuccess: () => {
      avisar('Bloqueio salvo! Novos pedidos não poderão usar este horário.');
      qc.invalidateQueries({ queryKey: qk.escolaSalas(escolaId) });
      qc.invalidateQueries({ queryKey: ['escola', escolaId, 'agenda'] });
      qc.invalidateQueries({ queryKey: qk.escolaVisaoGeral(escolaId) });
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  return (
    <ModalEscola
      titulo="Novo bloqueio de sala"
      aoFechar={aoFechar}
      onSubmit={e => { e.preventDefault(); salvarMut.mutate(); }}
      rodape={
        <>
          <button type="button" onClick={aoFechar} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta">
            Cancelar
          </button>
          <button type="submit" disabled={salvarMut.isPending || !salaId} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50">
            {salvarMut.isPending ? 'Salvando...' : 'Salvar bloqueio'}
          </button>
        </>
      }
    >
      <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
        <span>Sala</span>
        <select value={salaId} onChange={e => setSalaId(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte">
          {salas.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
      </label>

      <div role="tablist" aria-label="Tipo de bloqueio" className="grid grid-cols-2 gap-1 rounded-lg bg-alta p-1">
        <button
          type="button"
          role="tab"
          aria-selected={tipo === 'semanal'}
          onClick={() => setTipo('semanal')}
          className={`min-h-[44px] rounded-md px-3 text-[0.84rem] font-bold ${tipo === 'semanal' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
        >
          Recorrente semanal (aula fixa)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tipo === 'pontual'}
          onClick={() => setTipo('pontual')}
          className={`min-h-[44px] rounded-md px-3 text-[0.84rem] font-bold ${tipo === 'pontual' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'}`}
        >
          Pontual (data específica)
        </button>
      </div>

      <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
        <span>Motivo</span>
        <input
          type="text"
          required
          minLength={2}
          maxLength={120}
          value={motivo}
          onChange={e => setMotivo(e.target.value)}
          placeholder="Ex.: Aula de bateria (Prof. Lucas)"
          className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
        />
      </label>

      {tipo === 'semanal' ? (
        <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
          <span>Dia da semana</span>
          <select value={diaSemana} onChange={e => setDiaSemana(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte">
            {DIAS_SEMANA.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
      ) : (
        <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
          <span>Data</span>
          <input type="date" required value={data} onChange={e => setData(e.target.value)} className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
        </label>
      )}

      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
          <span>Início</span>
          <input type="time" required value={inicio} onChange={e => setInicio(e.target.value)} className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
        </label>
        <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
          <span>Fim</span>
          <input type="time" required value={fim} onChange={e => setFim(e.target.value)} className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
        </label>
      </div>
    </ModalEscola>
  );
}

export function ModalFormSala({
  escolaId,
  sala,
  aoFechar
}: {
  escolaId: number;
  sala?: SalaEscola | null;
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [nome, setNome] = useState(sala?.nome ?? '');
  const [capacidade, setCapacidade] = useState<string>(sala?.capacidade != null ? String(sala.capacidade) : '5');
  const [equipamentos, setEquipamentos] = useState(sala?.equipamentos ?? '');
  const [expediente, setExpediente] = useState<ExpedienteDia[]>(() =>
    sala?.expediente?.length === 7 ? sala.expediente.map(d => ({ ...d })) : expedientePadraoSemana()
  );

  const salvarMut = useMutation({
    mutationFn: () => {
      const corpo = {
        nome,
        capacidade: capacidade.trim() ? Number(capacidade) : null,
        equipamentos,
        expediente
      };
      return sala
        ? api.patch(`/api/escola/${escolaId}/salas/${sala.id}`, corpo)
        : api.post(`/api/escola/${escolaId}/salas`, corpo);
    },
    onSuccess: () => {
      avisar(sala ? 'Sala atualizada!' : 'Sala criada e liberada para alunos vinculados!');
      qc.invalidateQueries({ queryKey: qk.escolaSalas(escolaId) });
      qc.invalidateQueries({ queryKey: qk.escolaVisaoGeral(escolaId) });
      qc.invalidateQueries({ queryKey: ['escola', escolaId, 'agenda'] });
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const atualizarDia = (dia: number, patch: Partial<ExpedienteDia>) => {
    setExpediente(prev => prev.map(d => (d.dia === dia ? { ...d, ...patch } : d)));
  };

  return (
    <ModalEscola
      titulo={sala ? `Editar ${sala.nome}` : 'Nova sala de ensaio'}
      aoFechar={aoFechar}
      onSubmit={e => { e.preventDefault(); salvarMut.mutate(); }}
      rodape={
        <>
          <button type="button" onClick={aoFechar} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta">
            Cancelar
          </button>
          <button type="submit" disabled={salvarMut.isPending} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50">
            {salvarMut.isPending ? 'Salvando...' : sala ? 'Salvar alterações' : 'Criar sala'}
          </button>
        </>
      }
    >
      <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
        <span>Nome da sala</span>
        <input type="text" required minLength={2} maxLength={80} value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Sala 1 · Bateria & Amps" className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
      </label>

      <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
        <span>Capacidade (pessoas, opcional)</span>
        <input type="number" min={1} max={50} value={capacidade} onChange={e => setCapacidade(e.target.value)} className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte" />
      </label>

      <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
        <span>Equipamentos e regras</span>
        <textarea rows={2} maxLength={500} value={equipamentos} onChange={e => setEquipamentos(e.target.value)} placeholder="Bateria acústica, amplificadores, microfones..." className="rounded-lg border border-borda bg-fundo px-3 py-2 text-[0.9rem] font-normal text-forte" />
      </label>

      <div className="grid gap-2">
        <span className="text-[0.84rem] font-bold text-forte">Expediente permitido por dia da semana (Brasília)</span>
        {expediente.map(d => (
          <div key={d.dia} className="grid grid-cols-[96px_1fr_1fr] items-center gap-2 text-[0.84rem]">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 font-bold text-forte">
              <input
                type="checkbox"
                checked={d.ativo}
                onChange={e => atualizarDia(d.dia, { ativo: e.target.checked })}
                className="h-4 w-4 accent-marca"
              />
              {DIAS_SEMANA[d.dia]}
            </label>
            <input
              type="time"
              aria-label={`Abertura ${DIAS_SEMANA[d.dia]}`}
              disabled={!d.ativo}
              value={formatarMinutosHora(d.inicioMin)}
              onChange={e => atualizarDia(d.dia, { inicioMin: parsearHoraMinutos(e.target.value) })}
              className="min-h-[44px] rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte disabled:opacity-45"
            />
            <input
              type="time"
              aria-label={`Fechamento ${DIAS_SEMANA[d.dia]}`}
              disabled={!d.ativo}
              value={formatarMinutosHora(d.fimMin)}
              onChange={e => atualizarDia(d.dia, { fimMin: parsearHoraMinutos(e.target.value) })}
              className="min-h-[44px] rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte disabled:opacity-45"
            />
          </div>
        ))}
      </div>
    </ModalEscola>
  );
}

export function SecaoSalas({ escolaId, escolaNome }: { escolaId: number; escolaNome: string }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [modalSala, setModalSala] = useState<SalaEscola | 'nova' | null>(null);
  const [modalBloq, setModalBloq] = useState<PrePreenchimentoBloqueio | null>(null);
  const [remBloq, setRemBloq] = useState<{ salaNome: string; bloq: BloqueioSala } | null>(null);

  const salasQuery = useQuery({
    queryKey: qk.escolaSalas(escolaId),
    queryFn: () => api.get<SalaEscola[]>(`/api/escola/${escolaId}/salas`)
  });

  const toggleAtivaMut = useMutation({
    mutationFn: ({ salaId, ativa }: { salaId: number; ativa: boolean }) =>
      api.patch(`/api/escola/${escolaId}/salas/${salaId}`, { ativa }),
    onSuccess: (_d, vars) => {
      avisar(vars.ativa ? 'Sala reativada para reservas.' : 'Sala pausada para novas reservas.');
      qc.invalidateQueries({ queryKey: qk.escolaSalas(escolaId) });
      qc.invalidateQueries({ queryKey: qk.escolaVisaoGeral(escolaId) });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const remBloqMut = useMutation({
    mutationFn: (bloqueioId: number) => api.del(`/api/escola/${escolaId}/bloqueios/${bloqueioId}`),
    onSuccess: () => {
      avisar('Bloqueio removido.');
      setRemBloq(null);
      qc.invalidateQueries({ queryKey: qk.escolaSalas(escolaId) });
      qc.invalidateQueries({ queryKey: ['escola', escolaId, 'agenda'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const salas = salasQuery.data || [];

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.65rem] font-bold leading-tight text-forte">Salas de ensaio</h1>
          <p className="mt-1 text-[0.9rem] text-suave">Liberadas exclusivamente para alunos vinculados à {escolaNome}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!salas.length}
            onClick={() => setModalBloq({ salaId: salas[0]?.id })}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3.5 text-[0.86rem] font-bold text-forte hover:bg-alta disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Bloqueio de horário
          </button>
          <button
            type="button"
            onClick={() => setModalSala('nova')}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nova sala
          </button>
        </div>
      </div>

      {salasQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map(i => <div key={i} className="h-64 animate-pulse rounded-xl border border-borda bg-superficie p-4" />)}
        </div>
      ) : salas.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie px-6 py-10 text-center">
          <strong className="text-[1rem] text-forte">Nenhuma sala cadastrada ainda</strong>
          <p className="m-0 max-w-[420px] text-[0.86rem] text-suave">Crie a primeira sala de ensaio com expediente semanal para liberar reservas no app dos alunos.</p>
          <button
            type="button"
            onClick={() => setModalSala('nova')}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Cadastrar primeira sala
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {salas.map(s => (
            <article key={s.id} className="flex flex-col gap-3 rounded-xl border border-borda bg-superficie p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display text-[1.08rem] font-bold text-forte">{s.nome}</h2>
                <span className={`rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${s.ativa ? 'bg-ok-tint text-ok' : 'bg-alta text-suave'}`}>
                  {s.ativa ? 'Ativa' : 'Inativa'}
                </span>
              </div>
              <p className="m-0 text-[0.82rem] text-suave"><strong className="text-forte">Expediente:</strong> {resumirExpediente(s.expediente)}</p>
              <p className="m-0 text-[0.82rem] text-suave">
                <strong className="text-forte">Capacidade:</strong> {s.capacidade ? `até ${s.capacidade} pessoas` : 'Não informada'} · <strong className="text-forte">Uso no mês:</strong> {s.horasMes} h
              </p>
              {s.equipamentos && <p className="m-0 text-[0.86rem] text-texto">{s.equipamentos}</p>}

              <div className="grid gap-2 border-t border-borda pt-3">
                <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Bloqueios ({s.bloqueios.length})</span>
                {s.bloqueios.length > 0 ? s.bloqueios.map(b => (
                  <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-alta px-2.5 py-1.5 text-[0.8rem]">
                    <span className="min-w-0 text-texto">
                      {b.tipo === 'semanal' && b.diaSemana !== null && b.horaInicioMin !== null && b.horaFimMin !== null
                        ? `Toda ${DIAS_SEMANA[b.diaSemana]} ${formatarMinutosHora(b.horaInicioMin)}–${formatarMinutosHora(b.horaFimMin)}`
                        : b.inicioEm && b.fimEm
                          ? `${formatarDataCurta(b.inicioEm, { fuso: FUSO_BRASILIA })} ${formatarHora(b.inicioEm, { fuso: FUSO_BRASILIA })}–${formatarHora(b.fimEm, { fuso: FUSO_BRASILIA })}`
                          : 'Bloqueio'}{' '}
                      · <strong className="text-forte">{b.motivo}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setRemBloq({ salaNome: s.nome, bloq: b })}
                      aria-label={`Remover bloqueio ${b.motivo}`}
                      className="btn-tactil grid h-[44px] w-[44px] flex-none place-items-center rounded-lg border border-erro/35 bg-erro-tint text-erro"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )) : <span className="text-[0.82rem] text-suave">Nenhum bloqueio cadastrado.</span>}
              </div>

              <div className="mt-auto flex flex-wrap gap-2 border-t border-borda pt-3">
                <button
                  type="button"
                  onClick={() => setModalSala(s)}
                  className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-borda bg-superficie px-2.5 text-[0.82rem] font-bold text-forte hover:bg-alta"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => setModalBloq({ salaId: s.id })}
                  className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-borda bg-superficie px-2.5 text-[0.82rem] font-bold text-forte hover:bg-alta"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Bloqueio
                </button>
                <button
                  type="button"
                  disabled={toggleAtivaMut.isPending}
                  onClick={() => toggleAtivaMut.mutate({ salaId: s.id, ativa: !s.ativa })}
                  className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-2.5 text-[0.82rem] font-bold text-forte hover:bg-alta"
                >
                  {s.ativa ? 'Pausar' : 'Reativar'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {modalSala && (
        <ModalFormSala
          escolaId={escolaId}
          sala={modalSala === 'nova' ? null : modalSala}
          aoFechar={() => setModalSala(null)}
        />
      )}

      {modalBloq && (
        <ModalBloqueioSala
          escolaId={escolaId}
          salas={salas}
          inicial={modalBloq}
          aoFechar={() => setModalBloq(null)}
        />
      )}

      {remBloq && (
        <ModalConfirmacaoEscola
          titulo="Remover bloqueio de horário?"
          mensagem={`"${remBloq.bloq.motivo}" na ${remBloq.salaNome} será liberado novamente para pedidos de ensaio.`}
          textoConfirmar="Remover bloqueio"
          perigo
          carregando={remBloqMut.isPending}
          aoCancelar={() => setRemBloq(null)}
          aoConfirmar={() => remBloqMut.mutate(remBloq.bloq.id)}
        />
      )}
    </div>
  );
}
