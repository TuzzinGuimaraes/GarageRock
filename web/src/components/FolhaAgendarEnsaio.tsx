// Folha inferior para agendar ensaio ou tryout com data definida ou em modo "Combinar horário" (Enquete de ensaio),
// com duração, seleção opcional de candidatos/instrumentos e "Repetir toda semana" (oculto em Tryout e Enquete).
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Building2, Check, Plus, Trash2 } from 'lucide-react';
import type { CandidatoResumo, MeuAnuncio, SalaParaMusico } from '@shared/tipos';
import { criarEnqueteEnsaioSchema } from '@shared/schemas';
import { conflitaComBloqueio, intervalosSobrepoem, resumirExpediente, validarExpediente } from '@shared/escola-agenda';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Folha } from './Folha.tsx';
import { chaveDoDia, formatarRepeticao, FUSO_BRASILIA, instanteDe } from '@shared/tempo';

const DURACOES = [
  { min: 60, rotulo: '1h' },
  { min: 90, rotulo: '1h30' },
  { min: 120, rotulo: '2h' },
  { min: 180, rotulo: '3h' }
];

type ModoAgendamento = 'definida' | 'enquete';
interface OpcaoHorario { data: string; hora: string }

const DIA_MS = 86_400_000;

function opcoesIniciais(): OpcaoHorario[] {
  const agora = Date.now();
  return [
    { data: chaveDoDia(agora + 2 * DIA_MS), hora: '20:00' },
    { data: chaveDoDia(agora + 3 * DIA_MS), hora: '19:00' }
  ];
}

export function FolhaAgendarEnsaio({
  aberto,
  aoFechar,
  bandaIdInicial,
  candidatoPreSelecionado,
  aoCriarEnquete
}: {
  aberto: boolean;
  aoFechar: () => void;
  bandaIdInicial?: number;
  candidatoPreSelecionado?: { contatoId: number; instrumentos: string[] };
  aoCriarEnquete?: () => void;
}) {
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar } = useAppUi();
  const ehMenor = usuario?.faixaEtaria === 'menor';

  const bandasQuery = useQuery({
    queryKey: qk.meusAnuncios,
    queryFn: () => api.get<MeuAnuncio[]>('/api/meus-anuncios'),
    enabled: aberto
  });

  const salasQuery = useQuery({
    queryKey: qk.minhasEscolasSalas,
    queryFn: () => api.get<SalaParaMusico[]>('/api/minhas-escolas/salas'),
    enabled: aberto,
    staleTime: 30_000
  });
  const salasDisponiveis = salasQuery.data || [];

  const bandas = (bandasQuery.data || []).filter(b => !b.removido);
  const [modo, setModo] = useState<ModoAgendamento>('definida');
  const [bandaId, setBandaId] = useState<number>(bandaIdInicial || 0);
  const [titulo, setTitulo] = useState('Ensaio semanal');
  const [data, setData] = useState(() => chaveDoDia(Date.now() + 2 * DIA_MS));
  const [hora, setHora] = useState('20:00');
  const [opcoes, setOpcoes] = useState<OpcaoHorario[]>(opcoesIniciais);
  const [duracaoMin, setDuracaoMin] = useState(120);
  const [salaId, setSalaId] = useState<number | null>(null);
  const [localTexto, setLocalTexto] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [pautaInicial, setPautaInicial] = useState('');
  const [tryouts, setTryouts] = useState<Record<number, string[]>>({});
  const [repetir, setRepetir] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    const alvo = bandaIdInicial || bandas[0]?.id || 0;
    setModo('definida');
    setBandaId(alvo);
    setTitulo(candidatoPreSelecionado ? 'Ensaio + Tryout' : 'Ensaio semanal');
    setData(chaveDoDia(Date.now() + 2 * DIA_MS));
    setHora('20:00');
    setOpcoes(opcoesIniciais());
    setDuracaoMin(120);
    setSalaId(null);
    setLocalTexto('');
    setObservacoes('');
    setPautaInicial('');
    setRepetir(false);
    if (candidatoPreSelecionado) {
      setTryouts({ [candidatoPreSelecionado.contatoId]: candidatoPreSelecionado.instrumentos });
    } else {
      setTryouts({});
    }
    // Dependências escolhidas de propósito: só reinicia o formulário ao abrir ou ao trocar a banda, o número de bandas ou o candidato.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, bandaIdInicial, bandas.length, candidatoPreSelecionado?.contatoId]);

  const bandaAtual = bandas.find(b => b.id === bandaId);
  const souLider = bandaAtual?.meuPapel !== 'integrante';

  const candsQuery = useQuery({
    queryKey: qk.interessados(bandaId),
    queryFn: () => api.get<CandidatoResumo[]>(`/api/anuncios/${bandaId}/interessados`),
    enabled: aberto && bandaId > 0 && souLider && !ehMenor
  });

  const aprovados = ehMenor ? [] : (candsQuery.data || []).filter(c => c.decisao === 'aprovado');
  const comCandidato = Object.keys(tryouts).length > 0;
  const salaSelecionada = modo === 'definida' && salaId ? (salasDisponiveis.find(s => s.id === salaId) ?? null) : null;
  const seRepete = modo === 'definida' && repetir && !comCandidato && !salaSelecionada;

  const avisoSala: string | null = (() => {
    if (!salaSelecionada || !data || !hora) return null;
    const inicioMs = instanteDe(data, hora, { fuso: FUSO_BRASILIA });
    const fimMs = inicioMs + duracaoMin * 60_000;
    const exp = validarExpediente(inicioMs, duracaoMin, salaSelecionada.expediente, FUSO_BRASILIA);
    if (!exp.ok) return exp.motivo || 'Horário fora do expediente desta sala.';
    const bloqueio = salaSelecionada.bloqueios.find(b => conflitaComBloqueio(inicioMs, duracaoMin, b, FUSO_BRASILIA));
    if (bloqueio) return `Horário bloqueado pela escola: ${bloqueio.motivo}.`;
    const ocupado = salaSelecionada.ocupados.some(o => intervalosSobrepoem(inicioMs, fimMs, o.dataInicio, o.dataInicio + o.duracaoMin * 60_000));
    if (ocupado) return 'Esta sala já tem outra reserva aprovada nesse horário.';
    return null;
  })();

  const toggleCand = (c: CandidatoResumo) => {
    setTryouts(prev => {
      if (prev[c.contatoId]) {
        const copy = { ...prev };
        delete copy[c.contatoId];
        return copy;
      }
      const padrao = c.ativos.map(a => a.instrumento).filter((x): x is string => Boolean(x))[0]
        || c.instrumentosOferecidos[0]
        || c.usuario.instrumentos[0]
        || 'Outro';
      return { ...prev, [c.contatoId]: [padrao] };
    });
  };

  const toggleInstCand = (contatoId: number, inst: string) => {
    setTryouts(prev => {
      const lista = prev[contatoId] || [];
      if (lista.includes(inst)) {
        if (lista.length <= 1) return prev;
        return { ...prev, [contatoId]: lista.filter(x => x !== inst) };
      }
      return { ...prev, [contatoId]: [...lista, inst] };
    });
  };

  const adicionarOpcao = () => {
    setOpcoes(prev => {
      if (prev.length >= 4) return prev;
      const ultima = prev[prev.length - 1];
      const baseMs = ultima?.data ? instanteDe(ultima.data, ultima.hora || '20:00') : Date.now() + 2 * DIA_MS;
      return [...prev, { data: chaveDoDia(baseMs + DIA_MS), hora: ultima?.hora || '20:00' }];
    });
  };

  const removerOpcao = (idx: number) => {
    setOpcoes(prev => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const alterarOpcao = (idx: number, campo: 'data' | 'hora', valor: string) => {
    setOpcoes(prev => prev.map((op, i) => (i === idx ? { ...op, [campo]: valor } : op)));
  };

  const criarMut = useMutation({
    mutationFn: async () => {
      const candidatos = Object.entries(tryouts).map(([cid, instrumentos]) => ({
        contatoId: Number(cid),
        instrumentos
      }));

      if (modo === 'enquete') {
        const instantes = opcoes.map(op => instanteDe(op.data, op.hora || '20:00'));
        const corpo = {
          anuncioId: bandaId,
          titulo,
          duracaoMin,
          localTexto,
          observacoes,
          opcoes: instantes,
          candidatos
        };
        const valid = criarEnqueteEnsaioSchema.safeParse(corpo);
        if (!valid.success) {
          throw new Error(valid.error.issues[0]?.message || 'Confira as opções de horário.');
        }
        return api.post('/api/ensaios/enquetes', corpo);
      }

      const dataInicio = instanteDe(data, hora || '20:00', salaSelecionada ? { fuso: FUSO_BRASILIA } : {});
      return api.post('/api/ensaios', {
        anuncioId: bandaId,
        titulo,
        dataInicio,
        duracaoMin,
        localTexto: salaSelecionada ? '' : localTexto,
        salaId: salaSelecionada ? salaSelecionada.id : null,
        pautaInicial,
        candidatos,
        repetir: seRepete
      });
    },
    onSuccess: () => {
      if (modo === 'enquete') {
        avisar('Enquete aberta! Os participantes foram avisados.');
        qc.invalidateQueries({ queryKey: qk.enquetes });
        qc.invalidateQueries({ queryKey: qk.contagens });
        qc.invalidateQueries({ queryKey: qk.avisos });
        aoCriarEnquete?.();
        aoFechar();
        return;
      }

      avisar(salaSelecionada
        ? `Pedido de reserva enviado para ${salaSelecionada.escolaNome}! Aguardando aprovação.`
        : seRepete
          ? `Ensaio marcado ${formatarRepeticao(instanteDe(data, hora || '20:00'))}! A banda foi avisada.`
          : 'Ensaio agendado! Os participantes foram avisados.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      qc.invalidateQueries({ queryKey: qk.avisos });
      // A triagem decide a ação principal pelo Tryout marcado (`comTryout`).
      qc.invalidateQueries({ queryKey: qk.interessados(bandaId) });
      if (candidatoPreSelecionado) {
        qc.invalidateQueries({ queryKey: qk.conversa(candidatoPreSelecionado.contatoId) });
      }
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (!aberto) return null;

  return (
    <Folha aoFechar={aoFechar} titulo={modo === 'enquete' ? 'Combinar horário' : 'Agendar ensaio'}>
      {bandas.length === 0 ? (
        <div className="grid gap-3 py-2 text-center">
          <p className="text-[0.9rem] text-suave">Você precisa fazer parte de uma banda para agendar ensaios.</p>
          <button type="button" onClick={aoFechar} className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca">
            Entendi
          </button>
        </div>
      ) : (
        <form
          className="grid gap-3.5"
          onSubmit={e => {
            e.preventDefault();
            criarMut.mutate();
          }}
        >
          <div role="tablist" aria-label="Como marcar o ensaio" className="grid grid-cols-2 gap-1 rounded-xl border border-borda bg-alta p-1">
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'definida'}
              onClick={() => setModo('definida')}
              className={`min-h-[44px] rounded-lg px-2 text-[0.82rem] font-bold transition-colors ${
                modo === 'definida' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'
              }`}
            >
              Data definida
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={modo === 'enquete'}
              onClick={() => { setModo('enquete'); setRepetir(false); }}
              className={`min-h-[44px] rounded-lg px-2 text-[0.82rem] font-bold transition-colors ${
                modo === 'enquete' ? 'bg-superficie text-forte shadow-xs' : 'text-suave'
              }`}
            >
              Combinar horário
            </button>
          </div>

          {bandas.length > 1 && (
            <label className="grid gap-1">
              <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Banda</span>
              <select
                value={bandaId}
                onChange={e => { setBandaId(Number(e.target.value)); setTryouts({}); }}
                className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] text-forte"
              >
                {bandas.map(b => <option key={b.id} value={b.id}>{b.titulo}</option>)}
              </select>
            </label>
          )}

          <label className="grid gap-1">
            <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Título do ensaio</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={titulo}
              onChange={e => setTitulo(e.target.value)}
              placeholder="Ex.: Ensaio semanal, Tryout de baixo..."
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] text-forte"
            />
          </label>

          {modo === 'definida' ? (
            <div className="grid grid-cols-[1.3fr_1fr] gap-2.5">
              <label className="grid gap-1">
                <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Data</span>
                <input
                  type="date"
                  required
                  min={chaveDoDia(Date.now())}
                  value={data}
                  onChange={e => setData(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.88rem] text-forte"
                />
              </label>
              <label className="grid gap-1">
                <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Horário</span>
                <input
                  type="time"
                  required
                  value={hora}
                  onChange={e => setHora(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.88rem] text-forte"
                />
              </label>
            </div>
          ) : (
            <fieldset className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                  Opções de horário (2 a 4)
                </legend>
                <span className="text-[0.75rem] text-suave">{opcoes.length}/4</span>
              </div>
              <p className="text-[0.8rem] text-suave">
                A banda vota em quais horários pode. Você já começa marcado como “Posso” nas opções criadas.
              </p>
              <div className="grid gap-2">
                {opcoes.map((op, idx) => (
                  <div key={idx} className={`grid items-end gap-2 ${opcoes.length > 2 ? 'grid-cols-[1.3fr_1fr_auto]' : 'grid-cols-[1.3fr_1fr]'}`}>
                    <label className="grid gap-1">
                      <span className="text-[0.75rem] font-semibold text-suave">Opção {idx + 1} · Data</span>
                      <input
                        type="date"
                        required
                        aria-label={`Data da opção ${idx + 1}`}
                        min={chaveDoDia(Date.now())}
                        value={op.data}
                        onChange={e => alterarOpcao(idx, 'data', e.target.value)}
                        className="min-h-[44px] rounded-xl border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte"
                      />
                    </label>
                    <label className="grid gap-1">
                      <span className="text-[0.75rem] font-semibold text-suave">Horário</span>
                      <input
                        type="time"
                        required
                        aria-label={`Horário da opção ${idx + 1}`}
                        value={op.hora}
                        onChange={e => alterarOpcao(idx, 'hora', e.target.value)}
                        className="min-h-[44px] rounded-xl border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte"
                      />
                    </label>
                    {opcoes.length > 2 && (
                      <button
                        type="button"
                        aria-label={`Remover opção ${idx + 1}`}
                        onClick={() => removerOpcao(idx)}
                        className="btn-tactil grid h-[44px] w-[44px] place-items-center rounded-xl border border-borda bg-fundo text-erro"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {opcoes.length < 4 && (
                <button
                  type="button"
                  onClick={adicionarOpcao}
                  className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-borda bg-fundo px-3 text-[0.84rem] font-bold text-marca-texto"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Outra opção</span>
                </button>
              )}
            </fieldset>
          )}

          <div className="grid gap-1.5">
            <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Duração</span>
            <div className="flex flex-wrap gap-1.5">
              {DURACOES.map(d => (
                <button
                  key={d.min}
                  type="button"
                  onClick={() => setDuracaoMin(d.min)}
                  className={`btn-tactil min-h-[44px] rounded-full border px-3.5 text-[0.8rem] font-bold ${
                    duracaoMin === d.min
                      ? 'border-marca bg-marca-tint text-marca-texto'
                      : 'border-borda bg-fundo text-suave'
                  }`}
                >
                  {d.rotulo}
                </button>
              ))}
            </div>
          </div>

          {modo === 'definida' && !comCandidato && !salaSelecionada && (
            <label className="btn-tactil flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border border-borda bg-fundo px-3 py-2.5">
              <input
                type="checkbox"
                checked={repetir}
                onChange={e => setRepetir(e.target.checked)}
                className="mt-0.5 h-4 w-4 flex-none accent-marca"
              />
              <span className="grid gap-0.5">
                <span className="text-[0.88rem] font-bold text-forte">Repetir toda semana</span>
                <span className="text-[0.76rem] text-suave">
                  {data && hora ? `${formatarRepeticao(instanteDe(data, hora))}, ` : ''}já marcado para as próximas 8 semanas.
                </span>
              </span>
            </label>
          )}

          {modo === 'definida' && salasDisponiveis.length > 0 && (
            <div className="grid gap-2">
              <label className="grid gap-1">
                <span className="inline-flex items-center gap-1.5 text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Local / Sala da escola
                </span>
                <select
                  aria-label="Escolher sala da escola ou outro local"
                  value={salaId ?? ''}
                  onChange={e => {
                    const next = e.target.value ? Number(e.target.value) : null;
                    setSalaId(next);
                    if (next) setRepetir(false);
                  }}
                  className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] text-forte"
                >
                  <option value="">Outro local (digitar texto livre)</option>
                  {salasDisponiveis.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.nome} · {s.escolaNome}
                    </option>
                  ))}
                </select>
              </label>

              {salaSelecionada && (
                <div className="grid gap-1.5 rounded-xl border border-borda bg-alta px-3 py-2.5 text-[0.8rem] text-texto">
                  <div className="font-bold text-forte">
                    {salaSelecionada.nome} · {salaSelecionada.escolaNome}
                  </div>
                  {salaSelecionada.equipamentos && <p className="m-0 text-suave">{salaSelecionada.equipamentos}</p>}
                  <p className="m-0 text-suave">
                    <strong>Expediente:</strong> {resumirExpediente(salaSelecionada.expediente)}
                  </p>
                  <p className="m-0 text-suave">
                    Reservas em sala da escola valem para ensaios avulsos e ficam aguardando aprovação da secretaria.
                  </p>
                </div>
              )}

              {avisoSala && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-erro/40 bg-erro-tint px-3 py-2.5 text-[0.82rem] font-semibold text-erro">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
                  <span>{avisoSala}</span>
                </div>
              )}
            </div>
          )}

          {!salaSelecionada && (
            <label className="grid gap-1">
              <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Local (opcional)</span>
              <input
                type="text"
                maxLength={160}
                value={localTexto}
                onChange={e => setLocalTexto(e.target.value)}
                placeholder="Ex.: Estúdio 44 · Sala B"
                className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] text-forte"
              />
            </label>
          )}

          {aprovados.length > 0 && (
            <div className="grid gap-2">
              <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                Convidar candidatos para tryout (opcional)
              </span>
              {aprovados.map(c => {
                const marcado = Boolean(tryouts[c.contatoId]);
                const selecionados = tryouts[c.contatoId] || [];
                const opcoesInst = [...new Set([
                  ...c.ativos.map(a => a.instrumento).filter((x): x is string => Boolean(x)),
                  ...c.instrumentosOferecidos,
                  ...c.usuario.instrumentos
                ])];
                return (
                  <div
                    key={c.contatoId}
                    className={`grid gap-2 rounded-xl border p-3 ${
                      marcado ? 'border-marca bg-marca-card' : 'border-borda bg-fundo'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCand(c)}
                      className="flex min-h-[44px] items-center justify-between gap-2 text-left"
                    >
                      <span className="grid gap-0.5">
                        <strong className="text-[0.88rem] text-forte">{c.usuario.nome}</strong>
                        <span className="text-[0.75rem] text-suave">Candidato aprovado</span>
                      </span>
                      <span
                        className={`grid h-5 w-5 place-items-center rounded-md border ${
                          marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie'
                        }`}
                      >
                        {marcado && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                    {marcado && (
                      <div className="flex flex-wrap gap-1.5">
                        {opcoesInst.map(inst => (
                          <button
                            key={inst}
                            type="button"
                            onClick={() => toggleInstCand(c.contatoId, inst)}
                            className={`inline-flex min-h-[44px] items-center rounded-full border px-3 text-[0.78rem] font-semibold ${
                              selecionados.includes(inst)
                                ? 'border-marca bg-marca-tint text-marca-texto'
                                : 'border-borda bg-superficie text-suave'
                            }`}
                          >
                            {selecionados.includes(inst) && <Check className="mr-1 h-3.5 w-3.5 flex-none" aria-hidden="true" />}{inst}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {modo === 'definida' ? (
            <label className="grid gap-1">
              <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Primeira anotação / pauta (opcional)</span>
              <input
                type="text"
                maxLength={200}
                value={pautaInicial}
                onChange={e => setPautaInicial(e.target.value)}
                placeholder="Ex.: Passar 2 autorais, levar cabo P10"
                className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.88rem] text-forte"
              />
            </label>
          ) : (
            <label className="grid gap-1">
              <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Observações (opcional)</span>
              <textarea
                rows={2}
                maxLength={500}
                value={observacoes}
                onChange={e => setObservacoes(e.target.value)}
                placeholder="Ex.: Se fecharmos sábado, reservo a sala B."
                className="w-full rounded-xl border border-borda bg-fundo px-3 py-2.5 text-[0.88rem] text-forte"
              />
            </label>
          )}

          <button
            type="submit"
            disabled={criarMut.isPending || !bandaId}
            className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 text-[0.92rem] font-bold text-sobre-marca disabled:opacity-50"
          >
            {criarMut.isPending
              ? (modo === 'enquete' ? 'Abrindo...' : 'Agendando...')
              : (modo === 'enquete' ? 'Abrir enquete' : 'Confirmar agendamento')}
          </button>
        </form>
      )}
    </Folha>
  );
}
