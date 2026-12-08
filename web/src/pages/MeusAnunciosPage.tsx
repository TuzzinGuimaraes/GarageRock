// Lista de Meus Anúncios e vínculos de formação em que a pessoa aparece.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MeuAnuncio, SituacaoAnuncio, Vinculo } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { dataCurta } from '../lib/formato.ts';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export const SITUACAO_INFO: Record<SituacaoAnuncio, [string, string, string, string]> = {
  'no-mural': ['●', 'No mural', 'visível para quem busca no mural', 'text-ok'],
  'pausado': ['‖', 'Pausado', 'ninguém vê no mural; vagas e conversas mantidas', 'text-suave'],
  'sem-vagas': ['○', 'Fora do mural', 'sem vagas abertas; reabra uma para voltar', 'text-acento'],
  'expirado': ['○', 'Fora do mural', 'faltou confirmar que ainda procura', 'text-acento'],
  'removido': ['✕', 'Removido', 'retirado pela moderação', 'text-acento'],
  'suspenso': ['✕', 'Fora do mural', 'conta suspensa', 'text-acento']
};

export function LinhaSituacao({ estado }: { estado: SituacaoAnuncio }) {
  const [simbolo, rotulo, explica, cor] = SITUACAO_INFO[estado];
  return (
    <p className={`situacao font-extrabold ${cor}`}>
      <span aria-hidden="true">{simbolo} </span>
      {rotulo}
      <span className="font-normal text-suave"> · {explica}</span>
    </p>
  );
}

export function MeusAnunciosPage() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [retirarAlvo, setRetirarAlvo] = useState<Vinculo | null>(null);

  const meusQuery = useQuery({
    queryKey: qk.meusAnuncios,
    queryFn: () => api.get<MeuAnuncio[]>('/api/meus-anuncios'),
    staleTime: 15_000
  });

  const vinculosQuery = useQuery({
    queryKey: qk.vinculos,
    queryFn: () => api.get<Vinculo[]>('/api/vinculos'),
    staleTime: 15_000
  });

  const aparecerMut = useMutation({
    mutationFn: ({ id, aparecer }: { id: number; aparecer: boolean }) => api.patch(`/api/vinculos/${id}`, { aparecer }),
    onMutate: async ({ id, aparecer }) => {
      await qc.cancelQueries({ queryKey: qk.vinculos });
      const prev = qc.getQueryData<Vinculo[]>(qk.vinculos);
      qc.setQueryData<Vinculo[]>(qk.vinculos, old => old?.map(v => v.id === id ? { ...v, aparecer } : v));
      return { prev };
    },
    onSuccess: (_d, { aparecer }) => avisar(aparecer ? 'Seu perfil aparece no anúncio.' : 'Seu perfil não aparece mais no anúncio.'),
    onError: (e, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.vinculos, ctx.prev);
      avisar(erroDe(e), true);
    }
  });

  const retirarMut = useMutation({
    mutationFn: (id: number) => api.del(`/api/vinculos/${id}`),
    onSuccess: () => {
      setRetirarAlvo(null);
      avisar('Vínculo retirado.');
      qc.invalidateQueries({ queryKey: qk.vinculos });
    },
    onError: e => avisar(erroDe(e), true)
  });

  return (
    <div className="grid gap-3">
      <div className="grid justify-items-start gap-1.5 pb-1 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Meus anúncios</h1>
      </div>

      <Link
        to="/publicar"
        className="btn-tactil flex min-h-12 w-full items-center justify-center rounded-[10px] bg-acento px-4 font-extrabold text-white no-underline"
      >
        + Novo anúncio
      </Link>

      {meusQuery.isLoading ? (
        <SkeletonLista n={2} />
      ) : meusQuery.data && meusQuery.data.length > 0 ? (
        <ul className="grid gap-2.5">
          {meusQuery.data.map(a => (
            <li key={a.id}>
              <Link
                to={`/meus-anuncios/${a.id}`}
                className="btn-tactil grid justify-items-start gap-1 rounded-[10px] border border-borda border-l-[6px] border-l-tinta bg-cartao px-3.5 py-3 text-inherit no-underline"
              >
                <span className="font-condensada text-[1.4rem] font-extrabold leading-[1.1]">{a.titulo}</span>
                <span className="text-[0.93rem] text-suave">{a.estilos.join(', ')}</span>
                <LinhaSituacao estado={a.estado} />
                {a.confirmar && !a.removido && (
                  <span className="text-[0.85rem] font-extrabold text-acento">
                    {a.estado === 'expirado' ? 'Reative para voltar ao mural' : `Confirme até ${dataCurta(a.confirmarAte)} que ainda procura`}
                  </span>
                )}
                <span className="text-[0.9rem] font-extrabold text-acento">Gerenciar ›</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="my-2 text-suave">Você ainda não publicou. Publique um anúncio para montar ou completar sua banda.</p>
      )}

      {vinculosQuery.data && vinculosQuery.data.length > 0 && (
        <>
          <h2 className="mt-3 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Formações em que você aparece</h2>
          <ul className="grid gap-2.5">
            {vinculosQuery.data.map(v => (
              <li key={v.id} className="grid gap-2.5 rounded-[10px] border border-borda bg-cartao p-3.5">
                <p><strong>{v.titulo}</strong> · {v.instrumento}</p>
                <p className="text-[0.93rem] text-suave">
                  {v.estado === 'aceito' ? 'Aguardando confirmação de quem publicou' : 'Vínculo confirmado'}
                </p>
                <label className="flex min-h-12 items-center gap-3 rounded-[10px] border border-borda bg-cartao px-3 py-1.5">
                  <input
                    type="checkbox"
                    checked={v.aparecer}
                    onChange={e => aparecerMut.mutate({ id: v.id, aparecer: e.target.checked })}
                    className="h-[22px] w-[22px] flex-none accent-acento"
                  />
                  <span>Mostrar meu perfil neste anúncio</span>
                </label>
                <button
                  type="button"
                  onClick={() => setRetirarAlvo(v)}
                  className="btn-tactil min-h-11 rounded-[10px] border-2 border-acento bg-cartao px-4 font-extrabold text-acento"
                >
                  Retirar meu vínculo
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {retirarAlvo && (
        <FolhaConfirmar
          titulo="Retirar vínculo?"
          mensagem={`Seu perfil deixará de aparecer na formação de ${retirarAlvo.titulo}.`}
          textoConfirmar="Retirar vínculo"
          perigo
          carregando={retirarMut.isPending}
          aoConfirmar={() => retirarMut.mutate(retirarAlvo.id)}
          aoCancelar={() => setRetirarAlvo(null)}
        />
      )}
    </div>
  );
}
