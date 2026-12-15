// Folhas de editar e de cancelar um Ensaio. Na ocorrência de um Ensaio que se repete, as duas perguntam se a mudança
// vale "Só este" ou "Este e os próximos" (ticket 16); a ocorrência que já começou só muda sozinha.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { AlcanceEnsaio, Ensaio, SalaParaMusico } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Folha, FolhaConfirmar } from './Folha.tsx';
import { chaveDoDia, formatarDuracao, formatarHora, formatarRepeticao, FUSO_BRASILIA, instanteDe } from '@shared/tempo';

const DURACOES = [60, 90, 120, 180];

/** "Este e os próximos" vale só para a ocorrência de uma série que ainda não começou (o servidor confere também). */
const valeParaOsProximos = (e: Ensaio) => e.repete && e.dataInicio > Date.now();
const ROTULO = 'text-[0.75rem] font-bold uppercase tracking-wider text-suave';
const CAMPO = 'min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] text-forte';

function EscolhaAlcance({ valor, aoMudar, nome }: { valor: AlcanceEnsaio; aoMudar: (a: AlcanceEnsaio) => void; nome: string }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className={`${ROTULO} mb-1.5`}>Vale para</legend>
      {([['so-este', 'Só este'], ['este-e-proximos', 'Este e os próximos']] as const).map(([v, rotulo]) => (
        <label
          key={v}
          className={`btn-tactil flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-[0.88rem] font-semibold ${
            valor === v ? 'border-marca bg-marca-tint text-forte' : 'border-borda bg-fundo text-texto'
          }`}
        >
          <input type="radio" name={nome} value={v} checked={valor === v} onChange={() => aoMudar(v)} className="h-4 w-4 accent-marca" />
          {rotulo}
        </label>
      ))}
    </fieldset>
  );
}

export function FolhaEditarEnsaio({ ensaio, aoFechar }: { ensaio: Ensaio; aoFechar: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { avisar } = useAppUi();
  const [titulo, setTitulo] = useState(ensaio.titulo);
  const [data, setData] = useState(() => chaveDoDia(ensaio.dataInicio));
  const [hora, setHora] = useState(() => formatarHora(ensaio.dataInicio));
  const [duracaoMin, setDuracaoMin] = useState(ensaio.duracaoMin);
  const [salaId, setSalaId] = useState<number | null>(ensaio.salaId ?? null);
  const [localTexto, setLocalTexto] = useState(ensaio.localTexto);
  const [alcance, setAlcance] = useState<AlcanceEnsaio>('so-este');
  const duracoes = DURACOES.includes(ensaio.duracaoMin) ? DURACOES : [...DURACOES, ensaio.duracaoMin].sort((a, b) => a - b);

  const salasQuery = useQuery({
    queryKey: qk.minhasEscolasSalas,
    queryFn: () => api.get<SalaParaMusico[]>('/api/minhas-escolas/salas'),
    enabled: !ensaio.repete,
    staleTime: 30_000
  });
  const salasDisponiveis = salasQuery.data || [];

  const salvarMut = useMutation({
    mutationFn: () => api.patch<{ ok: boolean; id: number }>(`/api/ensaios/${ensaio.id}`, {
      titulo,
      dataInicio: instanteDe(data, hora, salaId ? { fuso: FUSO_BRASILIA } : {}),
      duracaoMin,
      localTexto: salaId ? '' : localTexto,
      salaId: ensaio.repete ? undefined : salaId,
      alcance
    }),
    onSuccess: r => {
      avisar(alcance === 'este-e-proximos' ? `Pronto: ${formatarRepeticao(instanteDe(data, hora))} a partir deste.` : 'Ensaio atualizado.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      aoFechar();
      if (r.id !== ensaio.id) navigate(`/ensaios?ensaio=${r.id}`, { replace: true });
    },
    onError: e => avisar(erroDe(e), true)
  });

  return (
    <Folha titulo="Editar ensaio" aoFechar={aoFechar}>
      <form className="grid gap-3.5" onSubmit={e => { e.preventDefault(); salvarMut.mutate(); }}>
        <label className="grid gap-1">
          <span className={ROTULO}>Título do ensaio</span>
          <input type="text" required minLength={2} maxLength={80} value={titulo} onChange={e => setTitulo(e.target.value)} className={CAMPO} />
        </label>
        <div className="grid grid-cols-[1.3fr_1fr] gap-2.5">
          <label className="grid gap-1">
            <span className={ROTULO}>Data</span>
            <input type="date" required value={data} onChange={e => setData(e.target.value)} className={CAMPO} />
          </label>
          <label className="grid gap-1">
            <span className={ROTULO}>Horário</span>
            <input type="time" required value={hora} onChange={e => setHora(e.target.value)} className={CAMPO} />
          </label>
        </div>
        <div className="grid gap-1.5">
          <span className={ROTULO}>Duração</span>
          <div className="flex flex-wrap gap-1.5">
            {duracoes.map(min => (
              <button
                key={min}
                type="button"
                aria-pressed={duracaoMin === min}
                onClick={() => setDuracaoMin(min)}
                className={`btn-tactil min-h-[44px] rounded-full border px-3 text-[0.8rem] font-bold ${
                  duracaoMin === min ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-fundo text-suave'
                }`}
              >
                {formatarDuracao(min)}
              </button>
            ))}
          </div>
        </div>
        {!ensaio.repete && (salasDisponiveis.length > 0 || ensaio.salaId) && (
          <label className="grid gap-1">
            <span className={ROTULO}>Sala da escola / local</span>
            <select
              aria-label="Escolher sala da escola ou outro local"
              value={salaId ?? ''}
              onChange={e => setSalaId(e.target.value ? Number(e.target.value) : null)}
              className={CAMPO}
            >
              <option value="">Outro local (texto livre)</option>
              {salasDisponiveis.map(s => (
                <option key={s.id} value={s.id}>{s.nome} · {s.escolaNome}</option>
              ))}
              {ensaio.salaId && !salasDisponiveis.some(s => s.id === ensaio.salaId) && (
                <option value={ensaio.salaId}>{ensaio.salaNome || 'Sala atual'}</option>
              )}
            </select>
          </label>
        )}

        {!salaId && (
          <label className="grid gap-1">
            <span className={ROTULO}>Local (opcional)</span>
            <input type="text" maxLength={160} value={localTexto} onChange={e => setLocalTexto(e.target.value)} className={CAMPO} />
          </label>
        )}

        {salaId && ensaio.reservaStatus === 'aprovada' && (
          <p role="note" className="rounded-xl border border-aviso/40 bg-aviso-tint px-3 py-2 text-[0.82rem] text-texto">
            Alterar data, duração ou sala de um ensaio aprovado devolve a reserva para <strong>Aguardando aprovação</strong> da secretaria.
          </p>
        )}

        {valeParaOsProximos(ensaio) && (
          <>
            <EscolhaAlcance valor={alcance} aoMudar={setAlcance} nome="alcance-editar" />
            {alcance === 'este-e-proximos' && (
              <p role="note" className="rounded-xl border border-aviso bg-aviso-tint px-3 py-2 text-[0.82rem] text-texto">
                Os próximos ensaios desta série são refeitos com estes dados, e quem já respondeu a Presença neles responde de novo. Os que já passaram não mudam.
              </p>
            )}
          </>
        )}

        <button
          type="submit"
          disabled={salvarMut.isPending}
          className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 text-[0.92rem] font-bold text-sobre-marca disabled:opacity-50"
        >
          {salvarMut.isPending ? 'Salvando...' : 'Salvar'}
        </button>
      </form>
    </Folha>
  );
}

export function FolhaCancelarEnsaio({ ensaio, aoFechar }: { ensaio: Ensaio; aoFechar: () => void }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const cancelarMut = useMutation({
    mutationFn: (alcance: AlcanceEnsaio) => api.del(`/api/ensaios/${ensaio.id}`, { alcance }),
    onSuccess: (_d, alcance) => {
      avisar(alcance === 'este-e-proximos' ? 'Este e os próximos ensaios foram cancelados. A banda foi avisada.' : 'Ensaio cancelado. Participantes notificados.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (!valeParaOsProximos(ensaio)) {
    return (
      <FolhaConfirmar
        titulo="Cancelar este ensaio?"
        mensagem={`"${ensaio.titulo}" será removido do calendário e todos os participantes serão avisados.`}
        textoConfirmar="Cancelar ensaio"
        perigo
        carregando={cancelarMut.isPending}
        aoCancelar={aoFechar}
        aoConfirmar={() => cancelarMut.mutate('so-este')}
      />
    );
  }
  const perigo = 'btn-tactil min-h-[44px] rounded-xl border border-erro/40 bg-erro-tint px-4 font-bold text-erro disabled:opacity-50';
  return (
    <Folha titulo="Cancelar ensaio" compacta aoFechar={aoFechar}>
      <p className="text-[0.93rem] text-suave">
        "{ensaio.titulo}" se repete {formatarRepeticao(ensaio.dataInicio)}. Cancele só este, ou este e os próximos. Os que já passaram ficam no Histórico, e a banda é avisada.
      </p>
      <div className="grid gap-2">
        <button type="button" disabled={cancelarMut.isPending} onClick={() => cancelarMut.mutate('so-este')} className={perigo}>Só este</button>
        <button type="button" disabled={cancelarMut.isPending} onClick={() => cancelarMut.mutate('este-e-proximos')} className={perigo}>Este e os próximos</button>
        <button type="button" onClick={aoFechar} className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte">
          Voltar
        </button>
      </div>
    </Folha>
  );
}
