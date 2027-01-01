// Seção Bandas do Painel da Escola: acompanha bandas com alunos e monta novas Bandas fechadas (inclusive -18).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, CalendarDays, Lock, Plus, Users } from 'lucide-react';
import { ESTILOS, INSTRUMENTOS, type Estilo, type Instrumento } from '@shared/catalogo';
import type { AlunoEscola, BandaEscola, EscolaResumo, RespostaTransferirLideranca } from '@shared/tipos';
import { formatarDataHoraCurta, FUSO_BRASILIA } from '@shared/tempo';
import { api, erroDe } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { ModalEscola } from './ModalEscola.tsx';
import { SeletorEscolaDestino, type ComEscola } from './FiltroMultiEscolas.tsx';

export function SecaoBandasEscola({ escolas }: { escolas: EscolaResumo[] }) {
  const multi = escolas.length > 1;
  const escolaPrincipal = escolas[0];
  const idsKey = escolas.map(e => e.id).join(',');
  const [modalMontar, setModalMontar] = useState(false);
  const [bandaTrocarLider, setBandaTrocarLider] = useState<ComEscola<BandaEscola> | null>(null);
  const [busca, setBusca] = useState('');

  const bandasQuery = useQuery({
    queryKey: ['escola', 'multi', idsKey, 'bandas'],
    queryFn: async () => {
      const listas = await Promise.all(
        escolas.map(async e => {
          const itens = await api.get<BandaEscola[]>(`/api/escola/${e.id}/bandas`);
          return itens.map(b => ({ ...b, _escolaId: e.id, _escolaNome: e.nome }));
        })
      );
      return listas.flat();
    },
    enabled: escolas.length > 0
  });

  const bandas: ComEscola<BandaEscola>[] = bandasQuery.data || [];
  const q = busca.trim().toLowerCase();
  const filtradas = bandas.filter(b => {
    if (!q) return true;
    return b.titulo.toLowerCase().includes(q)
      || b.integrantesEscola.some(i => i.nome.toLowerCase().includes(q) || i.instrumento.toLowerCase().includes(q));
  });

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[1.65rem] font-bold leading-tight text-forte">Bandas</h1>
          <p className="mt-1 text-[0.9rem] text-suave">
            Monte bandas fechadas com alunos da escola (inclusive -18, fora do Mural público) e acompanhe a agenda de ensaios.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalMontar(true)}
          className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Montar banda
        </button>
      </div>

      {bandas.length > 0 && (
        <label className="block max-w-[380px]">
          <span className="sr-only">Buscar banda ou aluno</span>
          <input
            type="search"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar banda ou integrante..."
            className="min-h-[44px] w-full rounded-lg border border-borda bg-superficie px-3 text-[0.9rem] text-forte"
          />
        </label>
      )}

      {bandasQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2].map(i => <div key={i} className="h-40 animate-pulse rounded-xl border border-borda bg-superficie" />)}
        </div>
      ) : bandasQuery.isError ? (
        <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie p-8 text-center">
          <strong className="text-forte">Não foi possível carregar as bandas</strong>
          <button type="button" onClick={() => void bandasQuery.refetch()} className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca">
            Tentar novamente
          </button>
        </div>
      ) : filtradas.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-xl border-2 border-dashed border-borda bg-superficie px-6 py-12 text-center">
          <strong className="font-display text-[1.2rem] text-forte">
            {bandas.length === 0 ? 'Nenhuma banda formada com alunos ainda' : 'Nenhuma banda encontrada'}
          </strong>
          <p className="m-0 max-w-[440px] text-[0.88rem] text-suave">
            {bandas.length === 0
              ? 'Junte alunos de uma turma em uma Banda fechada para que eles possam reservar salas e organizar ensaios no app.'
              : 'Tente outro termo de busca.'}
          </p>
          {bandas.length === 0 && (
            <button
              type="button"
              onClick={() => setModalMontar(true)}
              className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Montar primeira banda
            </button>
          )}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {filtradas.map(b => (
            <li key={`${b._escolaId}-${b.id}`} className="grid content-start gap-3 rounded-xl border border-borda bg-superficie p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="grid gap-1">
                  {multi && (
                    <span className="w-fit rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-suave">
                      {b._escolaNome}
                    </span>
                  )}
                  <h2 className="font-display text-[1.12rem] font-bold leading-snug text-forte">{b.titulo}</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {b.fechada && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-suave">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Banda fechada
                      </span>
                    )}
                    {b.contemMenores && (
                      <span className="rounded-full bg-azul-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-azul">
                        Contém -18
                      </span>
                    )}
                    {b.repertorio.total > 0 && (
                      <span className="rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-ok">
                        {b.repertorio.total} música(s) · {b.repertorio.prontas} pronta(s)
                      </span>
                    )}
                    {b.faltasRecentes90d > 0 && (
                      <span className="rounded-full bg-aviso-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-aviso">
                        {b.faltasRecentes90d} {b.faltasRecentes90d === 1 ? 'falta' : 'faltas'} (90d)
                      </span>
                    )}
                    {b.estilos.map(est => (
                      <span key={est} className="rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">
                        {est}
                      </span>
                    ))}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-alta px-2.5 py-1 text-[0.75rem] font-bold text-forte">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {b.totalIntegrantes}
                </span>
              </div>

              <div className="grid gap-1.5">
                <p className="m-0 text-[0.75rem] font-bold uppercase tracking-wider text-suave">
                  Alunos da escola na formação · Líder: {b.lider.nome}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {b.integrantesEscola.map(i => (
                    <span
                      key={i.usuarioId}
                      className="inline-flex items-center gap-1 rounded-lg border border-borda bg-fundo px-2.5 py-1 text-[0.8rem] text-forte"
                    >
                      <strong>{i.nome}</strong>
                      <span className="text-suave">· {i.instrumento}</span>
                      {i.papel === 'lider' && <span className="rounded bg-marca-tint px-1.5 text-[0.75rem] font-bold text-marca-texto">Líder</span>}
                      {i.faixaEtaria === 'menor' && <span className="rounded bg-azul-tint px-1.5 text-[0.75rem] font-bold text-azul">-18</span>}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borda pt-2.5 text-[0.82rem] text-suave">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {b.proximoEnsaio ? (
                    <span>
                      Próximo ensaio: <strong className="text-forte">{formatarDataHoraCurta(b.proximoEnsaio.dataInicio, { fuso: FUSO_BRASILIA })}</strong>
                      {b.proximoEnsaio.salaNome ? ` · ${b.proximoEnsaio.salaNome}` : ''}
                    </span>
                  ) : (
                    <span>Nenhum ensaio agendado ainda.</span>
                  )}
                </div>
                {b.integrantesEscola.some(i => i.papel === 'integrante') && (
                  <button
                    type="button"
                    onClick={() => setBandaTrocarLider(b)}
                    className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte hover:bg-alta"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                    Trocar líder
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {modalMontar && (
        <ModalMontarBanda
          escolaId={escolaPrincipal.id}
          escolas={escolas}
          aoFechar={() => setModalMontar(false)}
        />
      )}

      {bandaTrocarLider && (
        <ModalTrocarLiderBanda
          banda={bandaTrocarLider}
          aoFechar={() => setBandaTrocarLider(null)}
        />
      )}
    </div>
  );
}

function ModalTrocarLiderBanda({
  banda,
  aoFechar
}: {
  banda: ComEscola<BandaEscola>;
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const integrantesElegiveis = banda.integrantesEscola.filter(i => i.papel === 'integrante');
  const primeiroElegivel = integrantesElegiveis.find(i => banda.fechada || i.faixaEtaria !== 'menor');
  const [novoLiderId, setNovoLiderId] = useState<number | null>(primeiroElegivel?.usuarioId ?? null);

  const trocarMut = useMutation({
    mutationFn: (idDestino: number) =>
      api.post<RespostaTransferirLideranca>(
        `/api/escola/${banda._escolaId}/bandas/${banda.id}/transferir-lideranca`,
        { novoLiderId: idDestino }
      ),
    onSuccess: res => {
      avisar(`Liderança de "${banda.titulo}" transferida para ${res.novoLider.nome}.`);
      qc.invalidateQueries({ queryKey: ['escola'] });
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  return (
    <ModalEscola
      titulo="Trocar líder da banda"
      aoFechar={aoFechar}
      onSubmit={e => {
        e.preventDefault();
        if (novoLiderId && !trocarMut.isPending) trocarMut.mutate(novoLiderId);
      }}
      rodape={(
        <>
          <button
            type="button"
            onClick={aoFechar}
            className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-transparent px-4 text-[0.86rem] font-bold text-forte"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!novoLiderId || trocarMut.isPending}
            className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50"
          >
            {trocarMut.isPending ? 'Transferindo...' : 'Confirmar troca de líder'}
          </button>
        </>
      )}
    >
      <div className="grid gap-4">
        <p className="m-0 text-[0.88rem] text-suave">
          Líder atual de <strong className="text-forte">{banda.titulo}</strong>: <strong className="text-forte">{banda.lider.nome}</strong>.
          Escolha o integrante da escola que assumirá a liderança. O líder atual continuará na banda como integrante e todos serão avisados.
        </p>

        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-1 text-[0.8rem] font-bold uppercase tracking-wider text-suave">Novo líder</legend>
          {integrantesElegiveis.map(c => {
            const bloqueadoMenor = !banda.fechada && c.faixaEtaria === 'menor';
            const selecionado = novoLiderId === c.usuarioId;
            return (
              <label
                key={c.usuarioId}
                className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                  bloqueadoMenor
                    ? 'cursor-not-allowed border-borda bg-alta opacity-60'
                    : selecionado
                      ? 'border-marca bg-marca-tint'
                      : 'border-borda bg-fundo hover:bg-alta'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <input
                    type="radio"
                    name="novoLiderId"
                    value={c.usuarioId}
                    disabled={bloqueadoMenor}
                    checked={selecionado}
                    onChange={() => setNovoLiderId(c.usuarioId)}
                    className="h-4 w-4 accent-marca"
                  />
                  <span className="grid min-w-0">
                    <span className="truncate font-bold text-forte">{c.nome}</span>
                    <span className="text-[0.78rem] text-suave">
                      {c.instrumento}
                      {bloqueadoMenor ? ' · Banda no Mural público (-18 só lidera banda fechada)' : ''}
                    </span>
                  </span>
                </span>
                {c.faixaEtaria === 'menor' && (
                  <span className="rounded bg-azul-tint px-1.5 py-0.5 text-[0.75rem] font-bold text-azul">-18</span>
                )}
              </label>
            );
          })}
        </fieldset>
      </div>
    </ModalEscola>
  );
}

function ModalMontarBanda({
  escolaId,
  escolas,
  aoFechar
}: {
  escolaId: number;
  escolas: EscolaResumo[];
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const multi = escolas.length > 1;
  const [escolaDestino, setEscolaDestino] = useState<number | ''>(multi ? '' : escolaId);
  const [titulo, setTitulo] = useState('');
  const [estilos, setEstilos] = useState<Estilo[]>(['Rock']);
  const [selecionados, setSelecionados] = useState<Record<number, Instrumento>>({});
  const [liderId, setLiderId] = useState<number | null>(null);

  const destinoId = typeof escolaDestino === 'number' ? escolaDestino : (multi ? null : escolaId);

  const alunosQuery = useQuery({
    queryKey: ['escola', destinoId, 'alunos'],
    queryFn: () => api.get<AlunoEscola[]>(`/api/escola/${destinoId}/alunos`),
    enabled: Boolean(destinoId)
  });

  const alunos = alunosQuery.data || [];
  const idsSelecionados = Object.keys(selecionados).map(Number);

  const mudarEscola = (novoId: number | '') => {
    setEscolaDestino(novoId);
    setSelecionados({});
    setLiderId(null);
  };

  const toggleEstilo = (est: Estilo) => {
    setEstilos(prev => {
      if (prev.includes(est)) return prev.length > 1 ? prev.filter(x => x !== est) : prev;
      return prev.length < 5 ? [...prev, est] : prev;
    });
  };

  const toggleAluno = (a: AlunoEscola) => {
    setSelecionados(prev => {
      const next = { ...prev };
      if (next[a.usuarioId]) {
        delete next[a.usuarioId];
        if (liderId === a.usuarioId) {
          const restante = Object.keys(next).map(Number);
          setLiderId(restante[0] ?? null);
        }
      } else if (Object.keys(next).length < 12) {
        const instPadrao = INSTRUMENTOS.find(i => i === a.instrumentos[0]) ?? 'Voz';
        next[a.usuarioId] = instPadrao;
        if (liderId === null) setLiderId(a.usuarioId);
      }
      return next;
    });
  };

  const criarMut = useMutation({
    mutationFn: () => api.post<BandaEscola>(`/api/escola/${destinoId}/bandas`, {
      titulo,
      estilos,
      liderId,
      integrantes: idsSelecionados.map(id => ({ usuarioId: id, instrumento: selecionados[id] }))
    }),
    onSuccess: b => {
      avisar(`Banda "${b.titulo}" montada! Aviso enviado aos alunos.`);
      qc.invalidateQueries({ queryKey: ['escola'] });
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const podeEnviar = Boolean(
    !criarMut.isPending
    && destinoId
    && titulo.trim().length >= 3
    && estilos.length >= 1
    && idsSelecionados.length >= 2
    && liderId !== null
    && selecionados[liderId]
  );

  return (
    <ModalEscola
      titulo="Montar banda da escola"
      aoFechar={aoFechar}
      onSubmit={e => {
        e.preventDefault();
        if (podeEnviar) criarMut.mutate();
      }}
      rodape={
        <>
          <button
            type="button"
            onClick={aoFechar}
            className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!podeEnviar}
            className="btn-tactil min-h-[44px] rounded-lg bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte disabled:opacity-50"
          >
            {criarMut.isPending ? 'Criando...' : 'Criar banda fechada'}
          </button>
        </>
      }
    >
      {multi && (
        <SeletorEscolaDestino escolas={escolas} valor={escolaDestino} aoMudar={mudarEscola} />
      )}

      <p className="m-0 rounded-lg bg-alta px-3.5 py-2.5 text-[0.82rem] text-texto">
        A banda nasce sempre como <strong>Banda fechada</strong> (fora do Mural público) e os alunos entram já vinculados, prontos para reservar salas da escola.
      </p>

      <label className="grid gap-1 text-[0.82rem] font-bold text-forte">
        <span>Nome da banda</span>
        <input
          type="text"
          required
          minLength={3}
          maxLength={80}
          value={titulo}
          onChange={e => setTitulo(e.target.value)}
          placeholder="Ex.: Turma Quinta 19h · Os Acordes"
          className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
        />
      </label>

      <div className="grid gap-1.5">
        <span className="text-[0.82rem] font-bold text-forte">Estilos ({estilos.length}/5)</span>
        <div className="flex max-h-[144px] flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-borda bg-fundo p-2">
          {ESTILOS.map(est => {
            const ativo = estilos.includes(est);
            return (
              <button
                key={est}
                type="button"
                aria-pressed={ativo}
                onClick={() => toggleEstilo(est)}
                className={`min-h-[44px] rounded-lg border px-2.5 text-[0.8rem] font-bold ${
                  ativo ? 'border-marca bg-marca-tint text-marca-texto' : 'border-borda bg-superficie text-suave hover:bg-alta'
                }`}
              >
                {est}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[0.82rem] font-bold text-forte">
            Alunos da banda ({idsSelecionados.length} selecionado(s) · mínimo 2)
          </span>
        </div>

        {!destinoId ? (
          <p className="m-0 text-[0.84rem] text-suave">Escolha a escola destino acima para listar os alunos.</p>
        ) : alunosQuery.isLoading ? (
          <p className="m-0 text-[0.84rem] text-suave">Carregando alunos da escola...</p>
        ) : alunos.length < 2 ? (
          <p className="m-0 rounded-lg border border-aviso/40 bg-aviso-tint px-3 py-2.5 text-[0.84rem] text-forte">
            Cadastre ou vincule pelo menos 2 alunos nesta escola antes de montar uma banda.
          </p>
        ) : (
          <ul className="grid max-h-[240px] gap-2 overflow-y-auto pr-1">
            {alunos.map(a => {
              const marcado = Boolean(selecionados[a.usuarioId]);
              return (
                <li
                  key={a.usuarioId}
                  className={`grid gap-2 rounded-lg border p-2.5 ${marcado ? 'border-marca bg-marca-card' : 'border-borda bg-fundo'}`}
                >
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[0.88rem]">
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => toggleAluno(a)}
                      className="h-5 w-5 accent-marca"
                    />
                    <span className="min-w-0 flex-1">
                      <strong className="text-forte">{a.nome}</strong>{' '}
                      {a.faixaEtaria === 'menor' && (
                        <span className="rounded-full bg-azul-tint px-2 py-0.5 text-[0.75rem] font-bold text-azul">-18</span>
                      )}
                      <span className="block text-[0.78rem] text-suave">{a.instrumentos.join(', ')}</span>
                    </span>
                  </label>

                  {marcado && (
                    <div className="flex flex-wrap items-center gap-2 pl-7">
                      {liderId === a.usuarioId ? (
                        <span className="inline-flex min-h-[44px] items-center rounded-lg border border-borda bg-alta px-3 text-[0.8rem] font-semibold text-suave">
                          Instrumento (perfil): {a.instrumentos[0] || selecionados[a.usuarioId]}
                        </span>
                      ) : (
                        <select
                          aria-label={`Instrumento de ${a.nome}`}
                          value={selecionados[a.usuarioId]}
                          onChange={e => setSelecionados(prev => ({ ...prev, [a.usuarioId]: e.target.value as Instrumento }))}
                          className="min-h-[44px] rounded-lg border border-borda bg-superficie px-2.5 text-[0.82rem] font-semibold text-forte"
                        >
                          {INSTRUMENTOS.map(inst => <option key={inst} value={inst}>{inst}</option>)}
                        </select>
                      )}
                      <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.8rem] font-bold text-forte">
                        <input
                          type="radio"
                          name="lider-banda"
                          checked={liderId === a.usuarioId}
                          onChange={() => setLiderId(a.usuarioId)}
                          className="h-4 w-4 accent-marca"
                        />
                        Líder da banda
                      </label>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </ModalEscola>
  );
}
