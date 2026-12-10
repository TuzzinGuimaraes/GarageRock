// Folha inferior para agendar ensaio ou tryout com Date/Time Picker nativo, duração, seleção opcional de candidatos/instrumentos
// e "Repetir toda semana" (ticket 16), que some quando há Candidato escolhido: Tryout não se repete.
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import type { CandidatoResumo, MeuAnuncio } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Folha } from './Folha.tsx';
import { chaveDoDia, formatarRepeticao, instanteDe } from '@shared/tempo';

const DURACOES = [
  { min: 60, rotulo: '1h' },
  { min: 90, rotulo: '1h30' },
  { min: 120, rotulo: '2h' },
  { min: 180, rotulo: '3h' }
];

export function FolhaAgendarEnsaio({
  aberto,
  aoFechar,
  bandaIdInicial,
  candidatoPreSelecionado
}: {
  aberto: boolean;
  aoFechar: () => void;
  bandaIdInicial?: number;
  candidatoPreSelecionado?: { contatoId: number; instrumentos: string[] };
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();

  const bandasQuery = useQuery({
    queryKey: qk.meusAnuncios,
    queryFn: () => api.get<MeuAnuncio[]>('/api/meus-anuncios'),
    enabled: aberto
  });

  const bandas = (bandasQuery.data || []).filter(b => !b.removido);
  const [bandaId, setBandaId] = useState<number>(bandaIdInicial || 0);
  const [titulo, setTitulo] = useState('Ensaio semanal');
  const [data, setData] = useState(() => chaveDoDia(Date.now() + 2 * 86_400_000));
  const [hora, setHora] = useState('20:00');
  const [duracaoMin, setDuracaoMin] = useState(120);
  const [localTexto, setLocalTexto] = useState('');
  const [pautaInicial, setPautaInicial] = useState('');
  const [tryouts, setTryouts] = useState<Record<number, string[]>>({});
  const [repetir, setRepetir] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    const alvo = bandaIdInicial || bandas[0]?.id || 0;
    setBandaId(alvo);
    setTitulo(candidatoPreSelecionado ? 'Ensaio + Tryout' : 'Ensaio semanal');
    setData(chaveDoDia(Date.now() + 2 * 86_400_000));
    setHora('20:00');
    setDuracaoMin(120);
    setLocalTexto('');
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
    enabled: aberto && bandaId > 0 && souLider
  });

  const aprovados = (candsQuery.data || []).filter(c => c.decisao === 'aprovado');
  const comCandidato = Object.keys(tryouts).length > 0;
  const seRepete = repetir && !comCandidato;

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

  const criarMut = useMutation({
    mutationFn: () => {
      const dataInicio = instanteDe(data, hora || '20:00');
      const candidatos = Object.entries(tryouts).map(([cid, instrumentos]) => ({
        contatoId: Number(cid),
        instrumentos
      }));
      return api.post('/api/ensaios', {
        anuncioId: bandaId,
        titulo,
        dataInicio,
        duracaoMin,
        localTexto,
        pautaInicial,
        candidatos,
        repetir: seRepete
      });
    },
    onSuccess: () => {
      avisar(seRepete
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
    <Folha aoFechar={aoFechar} titulo="Agendar ensaio">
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
          {bandas.length > 1 && (
            <label className="grid gap-1">
              <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Banda</span>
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
            <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Título do ensaio</span>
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

          <div className="grid grid-cols-[1.3fr_1fr] gap-2.5">
            <label className="grid gap-1">
              <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Data</span>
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
              <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Horário</span>
              <input
                type="time"
                required
                value={hora}
                onChange={e => setHora(e.target.value)}
                className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.88rem] text-forte"
              />
            </label>
          </div>

          <div className="grid gap-1.5">
            <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Duração</span>
            <div className="flex flex-wrap gap-1.5">
              {DURACOES.map(d => (
                <button
                  key={d.min}
                  type="button"
                  onClick={() => setDuracaoMin(d.min)}
                  className={`btn-tactil rounded-full border px-3 py-1.5 text-[0.8rem] font-bold ${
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

          {!comCandidato && (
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

          <label className="grid gap-1">
            <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Local (opcional)</span>
            <input
              type="text"
              maxLength={160}
              value={localTexto}
              onChange={e => setLocalTexto(e.target.value)}
              placeholder="Ex.: Estúdio 44 · Sala B"
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] text-forte"
            />
          </label>

          {aprovados.length > 0 && (
            <div className="grid gap-2">
              <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">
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
                      className="flex items-center justify-between gap-2 text-left"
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
                            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[0.75rem] font-semibold ${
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

          <label className="grid gap-1">
            <span className="text-[0.74rem] font-bold uppercase tracking-wider text-suave">Primeira anotação / pauta (opcional)</span>
            <input
              type="text"
              maxLength={200}
              value={pautaInicial}
              onChange={e => setPautaInicial(e.target.value)}
              placeholder="Ex.: Passar 2 autorais, levar cabo P10"
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.88rem] text-forte"
            />
          </label>

          <button
            type="submit"
            disabled={criarMut.isPending || !bandaId}
            className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 text-[0.92rem] font-bold text-sobre-marca disabled:opacity-50"
          >
            {criarMut.isPending ? 'Agendando...' : 'Confirmar agendamento'}
          </button>
        </form>
      )}
    </Folha>
  );
}
