// Avisos: apenas eventos reais (candidaturas, decisões e convites), com update otimista ao marcar lidos.
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Aviso } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { pushAtivoNesteAparelho, suportePush } from '../lib/push.ts';
import { tempo } from '../lib/formato.ts';
import { Avatar } from '../components/Avatar.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export function AvisosPage() {
  const qc = useQueryClient();
  const { avisar } = useAppUi();

  const avisosQuery = useQuery({
    queryKey: qk.avisos,
    queryFn: () => api.get<Aviso[]>('/api/avisos'),
    staleTime: 10_000
  });

  const pushQuery = useQuery({
    queryKey: qk.pushAtivo,
    queryFn: () => suportePush().ok ? pushAtivoNesteAparelho() : false,
    staleTime: 30_000
  });

  const marcarUm = (id: number) => {
    qc.setQueryData<Aviso[]>(qk.avisos, old => old?.map(a => a.id === id ? { ...a, lido: true } : a));
    api.post('/api/avisos/lidos', { avisoId: id })
      .then(() => qc.invalidateQueries({ queryKey: qk.contagens }))
      .catch(() => {});
  };

  const marcarTodosMut = useMutation({
    mutationFn: () => api.post('/api/avisos/lidos', {}),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: qk.avisos });
      const prev = qc.getQueryData<Aviso[]>(qk.avisos);
      qc.setQueryData<Aviso[]>(qk.avisos, old => old?.map(a => ({ ...a, lido: true })));
      return { prev };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.contagens }),
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.avisos, ctx.prev);
      avisar(erroDe(e), true);
    }
  });

  const lista = avisosQuery.data || [];

  return (
    <div className="grid gap-3">
      <div className="grid justify-items-start gap-1 pb-1 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Avisos</h1>
      </div>

      <p className="rounded border-l-4 border-fita bg-cartao px-3 py-2 text-[0.9rem]">
        {pushQuery.data ? 'Notificações ativas neste aparelho. ' : 'Candidaturas, aprovações e convites aparecem aqui. '}
        <Link to="/conta" className="font-bold text-acento underline">Configurar</Link>
      </p>

      {avisosQuery.isLoading ? (
        <SkeletonLista n={3} />
      ) : lista.length > 0 ? (
        <ul className="grid gap-2.5">
          {lista.map(n => {
            const seloNovo = !n.lido && (
              <span className="ml-2 rounded-full bg-tinta px-2 py-0.5 text-[0.7rem] tracking-normal text-papel">novo</span>
            );
            if (n.tipo === 'interesse') {
              return (
                <li
                  key={n.id}
                  className={`aviso interesse grid gap-2 rounded-[10px] bg-cartao p-3 ${n.lido ? 'border border-borda' : 'border-2 border-tinta'}`}
                >
                  <p className="text-[0.75rem] font-black uppercase tracking-[0.12em] text-acento">
                    ★ Nova candidatura{seloNovo}
                  </p>
                  <div className="flex items-start gap-2.5">
                    <Avatar pessoa={n.de} />
                    <span className="grid min-w-0 flex-1">
                      <strong>{n.de.nome}</strong>
                      <span>{n.de.instrumentos.join(', ')}</span>
                      <span className="text-[0.9rem] text-suave">Candidatura {n.resumo} · {n.titulo} · {tempo(n.em)}</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/perfil/${n.de.id}`}
                      onClick={() => marcarUm(n.id)}
                      className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta no-underline"
                    >
                      Ver perfil
                    </Link>
                    <Link
                      to={`/conversa/${n.contatoId}`}
                      className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] bg-acento px-3 font-extrabold text-white no-underline"
                    >
                      Conversar
                    </Link>
                  </div>
                </li>
              );
            }
            if (n.tipo === 'decisao') {
              const rotulo = n.resumo === 'aprovado' ? '✓ Candidatura aprovada'
                : n.resumo === 'recusado' ? 'Atualização da candidatura'
                : 'Candidatura reaberta';
              const texto = n.resumo === 'aprovado' ? `${n.titulo} aprovou você para avançar.`
                : n.resumo === 'recusado' ? `${n.titulo} seguiu com outro perfil desta vez.`
                : `${n.titulo} colocou sua candidatura de volta em análise.`;
              return (
                <li key={n.id}>
                  <Link
                    to={`/conversa/${n.contatoId}`}
                    className={`aviso decisao btn-tactil grid gap-2 rounded-[10px] bg-cartao p-3 text-inherit no-underline ${n.lido ? 'border border-borda' : 'border-2 border-tinta'}`}
                  >
                    <span className={`text-[0.75rem] font-black uppercase tracking-[0.12em] ${n.resumo === 'recusado' ? 'text-suave' : 'text-ok'}`}>
                      {rotulo}{seloNovo}
                    </span>
                    <span className="flex items-start gap-2.5">
                      <Avatar pessoa={n.de} />
                      <span className="grid min-w-0 flex-1">
                        <strong>{n.titulo}</strong>
                        <span>{texto}</span>
                        <span className="text-[0.9rem] text-suave">{tempo(n.em)}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            }
            return (
              <li key={n.id}>
                <Link
                  to={`/meus-anuncios/${n.anuncioId}`}
                  onClick={() => marcarUm(n.id)}
                  className={`aviso convite btn-tactil grid gap-2 rounded-[10px] bg-cartao p-3 text-inherit no-underline ${n.lido ? 'border border-borda' : 'border-2 border-tinta'}`}
                >
                  <span className="text-[0.75rem] font-black uppercase tracking-[0.12em] text-azul">
                    ♪ Convite de formação{seloNovo}
                  </span>
                  <span className="flex items-start gap-2.5">
                    <Avatar pessoa={n.de} />
                    <span className="grid min-w-0 flex-1">
                      <strong>{n.titulo}</strong>
                      <span>{n.de.nome} {n.resumo}. Confirme o vínculo em Meu anúncio.</span>
                      <span className="text-[0.9rem] text-suave">{tempo(n.em)}</span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="my-2 text-suave">Nenhum aviso ainda. Novas candidaturas, aprovações e convites aparecem aqui.</p>
      )}

      {lista.some(n => !n.lido) && (
        <button
          type="button"
          onClick={() => marcarTodosMut.mutate()}
          className="inline-flex min-h-11 w-fit items-center font-bold text-acento underline"
        >
          Marcar todos como lidos
        </button>
      )}
    </div>
  );
}
