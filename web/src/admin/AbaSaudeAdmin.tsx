// Aba Saúde do /admin: erros recentes de erros_app agrupados por assinatura, filtro por origem, pilha sob demanda e descarte.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { ORIGENS_ERRO } from '@shared/schemas';
import type { ErroAppAdmin, OrigemErro } from '@shared/tipos';
import { formatarDataHoraCurta, FUSO_BRASILIA } from '@shared/tempo';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';
import { ErroAdmin } from './ErroAdmin.tsx';

type FiltroOrigem = 'todas' | OrigemErro;

const OPCOES_ORIGEM: { id: FiltroOrigem; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  ...ORIGENS_ERRO.map(o => ({ id: o, rotulo: o }))
];

export function AbaSaudeAdmin() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [origem, setOrigem] = useState<FiltroOrigem>('todas');
  const [pilhaAberta, setPilhaAberta] = useState<Record<number, boolean>>({});
  const [descartarAlvo, setDescartarAlvo] = useState<ErroAppAdmin | null>(null);

  const query = useQuery({
    queryKey: qk.adminErros(origem),
    queryFn: () => {
      const qs = new URLSearchParams({ limite: '50' });
      if (origem !== 'todas') qs.set('origem', origem);
      return api.get<ErroAppAdmin[]>(`/api/admin/erros?${qs.toString()}`);
    }
  });

  const descartarMut = useMutation({
    mutationFn: (id: number) => api.del(`/api/admin/erros/${id}`),
    onSuccess: () => {
      avisar('Erro descartado.');
      setDescartarAlvo(null);
      qc.invalidateQueries({ queryKey: ['admin-erros'] });
      qc.invalidateQueries({ queryKey: ['admin-visao-geral'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  async function copiarRequestId(requestId: string) {
    try {
      await navigator.clipboard.writeText(requestId);
      avisar('requestId copiado.');
    } catch {
      avisar('Não foi possível copiar o requestId.', true);
    }
  }

  const erros = query.data || [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Filtrar por origem" className="flex flex-wrap gap-1.5">
          {OPCOES_ORIGEM.map(op => (
            <button
              key={op.id}
              type="button"
              aria-pressed={origem === op.id}
              onClick={() => setOrigem(op.id)}
              className={`btn-tactil min-h-[44px] rounded-xl border px-3 text-[0.82rem] font-bold transition-colors ${
                origem === op.id
                  ? 'border-marca bg-marca-tint text-marca-texto'
                  : 'border-borda bg-superficie text-suave hover:bg-alta hover:text-forte'
              }`}
            >
              {op.rotulo}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
          className="btn-tactil inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-borda bg-superficie px-3.5 text-[0.84rem] font-bold text-forte hover:bg-alta disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar
        </button>
      </div>

      {query.isLoading ? (
        <div role="status">
          <span className="sr-only">Carregando erros recentes...</span>
          <SkeletonLista n={3} />
        </div>
      ) : query.isError ? (
        <ErroAdmin erro={query.error} aoTentar={() => void query.refetch()} />
      ) : erros.length === 0 ? (
        <div className="grid gap-3 rounded-xl border border-borda bg-superficie p-4">
          <p className="text-suave">
            {origem === 'todas'
              ? 'Nenhum erro registrado. Tudo limpo por aqui.'
              : `Nenhum erro registrado para a origem "${origem}".`}
          </p>
          {origem !== 'todas' && (
            <button
              type="button"
              onClick={() => setOrigem('todas')}
              className="btn-tactil min-h-[44px] w-fit rounded-xl border border-borda bg-fundo px-4 text-[0.84rem] font-bold text-forte"
            >
              Limpar filtro
            </button>
          )}
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {erros.map(e => {
            const aberto = Boolean(pilhaAberta[e.id]);
            const pilhaId = `pilha-erro-${e.id}`;
            const alvo = [e.metodo, e.rota].filter(Boolean).join(' ') || 'Sem rota';
            return (
              <li key={e.id} className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-erro-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-erro">
                      {e.origem}
                    </span>
                    <span className="rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-forte">
                      {e.ocorrencias}x
                    </span>
                    <span className="font-mono text-[0.82rem] font-semibold text-forte">
                      {alvo}{e.status ? ` (${e.status})` : ''}
                    </span>
                  </div>
                  <span className="text-[0.8rem] text-suave">
                    {formatarDataHoraCurta(e.ultimoEm, { fuso: FUSO_BRASILIA })} (Brasília)
                  </span>
                </div>

                <p className="break-words text-[0.9rem] font-medium text-forte">{e.mensagem}</p>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {e.requestId && (
                    <button
                      type="button"
                      onClick={() => void copiarRequestId(e.requestId!)}
                      className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borda bg-fundo px-3 font-mono text-[0.78rem] font-semibold text-forte hover:bg-alta"
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>req: {e.requestId.slice(0, 12)}</span>
                    </button>
                  )}
                  {e.pilha && (
                    <button
                      type="button"
                      aria-expanded={aberto}
                      aria-controls={pilhaId}
                      onClick={() => setPilhaAberta(prev => ({ ...prev, [e.id]: !prev[e.id] }))}
                      className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte hover:bg-alta"
                    >
                      {aberto ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                      {aberto ? 'Ocultar pilha' : 'Ver pilha'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDescartarAlvo(e)}
                    className="btn-tactil ml-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-erro/40 bg-superficie px-3 text-[0.82rem] font-bold text-erro hover:bg-alta"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Descartar
                  </button>
                </div>

                {aberto && e.pilha && (
                  <pre
                    id={pilhaId}
                    className="overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-borda bg-fundo p-3 font-mono text-[0.78rem] text-texto"
                  >
                    {e.pilha}
                  </pre>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {descartarAlvo && (
        <FolhaConfirmar
          titulo="Descartar este erro?"
          mensagem="O registro será removido da lista de erros recentes. Se o mesmo problema acontecer novamente, um novo registro será criado."
          textoConfirmar={descartarMut.isPending ? 'Descartando...' : 'Descartar erro'}
          perigo
          carregando={descartarMut.isPending}
          aoConfirmar={() => descartarMut.mutate(descartarAlvo.id)}
          aoCancelar={() => setDescartarAlvo(null)}
        />
      )}
    </div>
  );
}
