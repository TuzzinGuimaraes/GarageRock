// Minha banda: lista de anúncios publicados e vínculos de formação.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';
import type { MeuAnuncio, SituacaoAnuncio, Vinculo } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { formatarDataCurta } from '@shared/tempo';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { Capa } from '../components/Capa.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export const SITUACAO_INFO: Record<SituacaoAnuncio, { rotulo: string; explica: string; pill: string; ponto: string }> = {
  'no-mural': { rotulo: 'No mural', explica: 'visível no mural', pill: 'bg-ok-tint text-ok', ponto: 'bg-ok' },
  'pausado': { rotulo: 'Pausado', explica: 'oculto; vagas e conversas mantidas', pill: 'bg-aviso-tint text-aviso', ponto: 'bg-aviso' },
  'sem-vagas': { rotulo: 'Fora do mural', explica: 'sem vagas abertas', pill: 'bg-alta text-suave', ponto: 'bg-suave' },
  'expirado': { rotulo: 'Fora do mural', explica: 'confirme que ainda procura', pill: 'bg-erro-tint text-erro', ponto: 'bg-erro' },
  'removido': { rotulo: 'Removido', explica: 'retirado pela moderação', pill: 'bg-erro-tint text-erro', ponto: 'bg-erro' },
  'suspenso': { rotulo: 'Fora do mural', explica: 'conta suspensa', pill: 'bg-erro-tint text-erro', ponto: 'bg-erro' }
};

export function LinhaSituacao({ estado, compacto = false }: { estado: SituacaoAnuncio; compacto?: boolean }) {
  const info = SITUACAO_INFO[estado];
  return (
    <span className="situacao inline-flex flex-wrap items-center gap-1.5">
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${info.pill}`}>
        <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${info.ponto}`} />
        {info.rotulo}
      </span>
      {!compacto && <span className="text-[0.8rem] text-suave">{info.explica}</span>}
    </span>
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
    <div className="grid gap-4 pt-4">
      <div className="flex items-center justify-between gap-2">
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Bandas</h1>
        <Link
          to="/publicar"
          className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca no-underline"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nova banda</span>
        </Link>
      </div>

      {meusQuery.isLoading ? (
        <SkeletonLista n={2} />
      ) : meusQuery.error ? (
        <EstadoErro mensagem={erroDe(meusQuery.error)} aoTentar={() => { void meusQuery.refetch(); }} />
      ) : meusQuery.data && meusQuery.data.length > 0 ? (
        <ul className="grid gap-2.5">
          {meusQuery.data.map(a => {
            const abertas = a.vagas.filter(v => v.aberta).length;
            return (
              <li key={a.id}>
                <Link
                  to={`/meus-anuncios/${a.id}`}
                  className="cartaz btn-tactil flex items-center justify-between gap-3 rounded-lg p-3.5 text-inherit no-underline"
                >
                  <Capa nome={a.titulo} estilos={a.estilos} tamanho="pequena" />
                  <div className="grid min-w-0 flex-1 gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-[1.1rem] font-semibold text-forte">{a.titulo}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[0.75rem] font-bold ${
                        a.meuPapel === 'integrante' ? 'bg-alta text-suave' : 'bg-marca-tint text-marca-texto'
                      }`}>
                        {a.meuPapel === 'integrante' ? 'Integrante' : 'Líder'}
                      </span>
                    </div>
                    <span className="truncate text-[0.82rem] text-suave">
                      {a.estilos.join(', ')}
                      {!a.formacaoAberta ? ` · ${abertas} vaga${abertas === 1 ? '' : 's'} aberta${abertas === 1 ? '' : 's'}` : ' · Formação aberta'}
                    </span>
                    <LinhaSituacao estado={a.estado} compacto />
                    {a.confirmar && !a.removido && (
                      <span className="text-[0.8rem] font-semibold text-aviso">
                        {a.estado === 'expirado' ? 'Reative para voltar ao mural' : `Confirme até ${formatarDataCurta(a.confirmarAte)}`}
                      </span>
                    )}
                  </div>
                  <ChevronRight className="h-5 w-5 flex-none text-suave" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EstadoVazio titulo="Você ainda não publicou nenhuma banda" texto="Crie um anúncio em 3 passos simples para encontrar músicos.">
          <Link
            to="/publicar"
            className="btn-tactil mt-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca no-underline"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Criar meu primeiro anúncio</span>
          </Link>
        </EstadoVazio>
      )}

      {vinculosQuery.data && vinculosQuery.data.length > 0 && (
        <section className="grid gap-2.5 pt-2">
          <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Formações em que você aparece</h2>
          <ul className="grid gap-2.5">
            {vinculosQuery.data.map(v => (
              <li key={v.id} className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-3.5">
                <div>
                  <p className="font-bold text-forte">{v.titulo} · {v.instrumento}</p>
                  <p className="text-[0.82rem] text-suave">
                    {v.estado === 'aceito' ? 'Aguardando confirmação de quem publicou' : 'Vínculo confirmado'}
                  </p>
                </div>
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-borda bg-fundo px-3 py-1.5 text-[0.88rem]">
                  <input
                    type="checkbox"
                    checked={v.aparecer}
                    onChange={e => aparecerMut.mutate({ id: v.id, aparecer: e.target.checked })}
                    className="h-5 w-5 flex-none accent-marca"
                  />
                  <span>Mostrar meu perfil neste anúncio</span>
                </label>
                <button
                  type="button"
                  onClick={() => setRetirarAlvo(v)}
                  className="btn-tactil min-h-[44px] rounded-xl border border-erro/40 bg-erro-tint px-4 text-[0.86rem] font-bold text-erro"
                >
                  Retirar meu vínculo
                </button>
              </li>
            ))}
          </ul>
        </section>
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
