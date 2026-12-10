// Lista de Conversas: nome da banda em destaque, status da candidatura e badge de não lidas.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ConversaResumo } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { tempoRelativo } from '@shared/tempo';
import { Avatar } from '../components/Avatar.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export function ConversasPage() {
  const { usuario } = useSessao();
  const { data: conversas, isLoading, error, refetch } = useQuery({
    queryKey: qk.conversas,
    queryFn: () => api.get<ConversaResumo[]>('/api/conversas'),
    staleTime: 10_000
  });

  return (
    <div className="grid gap-3 pt-4">
      <div>
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Conversas</h1>
        <p className="mt-0.5 text-[0.84rem] text-suave">Uma conversa por anúncio com cada candidato.</p>
      </div>

      {isLoading ? (
        <SkeletonLista n={3} />
      ) : error ? (
        <EstadoErro mensagem={erroDe(error)} aoTentar={() => { void refetch(); }} />
      ) : conversas && conversas.length > 0 ? (
        <ul className="grid gap-2.5">
          {conversas.map(c => (
            <li key={c.id}>
              <Link
                to={`/conversa/${c.id}`}
                className={`conversa-item btn-tactil flex items-start gap-3 rounded-xl border bg-superficie p-3.5 text-inherit no-underline ${
                  c.naoLidos ? 'border-marca' : 'border-borda'
                }`}
              >
                <Avatar pessoa={c.outro} />
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <strong className="banda truncate text-[0.98rem] font-bold leading-snug text-forte">
                      {c.anuncio.titulo}
                    </strong>
                    <span className="flex-none text-[0.74rem] text-suave">{tempoRelativo(c.em, Date.now())}</span>
                  </span>

                  <span className="flex flex-wrap items-center gap-1.5 text-[0.82rem]">
                    <span className="font-semibold text-marca-texto">
                      {c.souAutor ? c.outro.nome : `Com ${c.outro.nome}`}
                    </span>
                    <SeloCandidatura estado={c.estadoCandidatura} />
                  </span>

                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[0.84rem] text-suave">
                      {c.ultima
                        ? `${c.ultima.de === usuario?.id ? 'Você' : c.outro.nome}: ${c.ultima.texto}`
                        : c.decisao === 'recusado' ? 'Candidatura encerrada pela banda'
                        : c.encerrado ? 'Contato encerrado'
                        : c.ativos.length ? 'Candidatura enviada · ninguém escreveu ainda'
                        : 'Nenhuma mensagem'}
                    </span>
                    {c.naoLidos > 0 && (
                      <span className="min-w-5 flex-none rounded-full bg-marca px-1.5 text-center text-[0.72rem] font-bold leading-5 text-sobre-marca">
                        {c.naoLidos}
                        <span className="sr-only"> não lidas</span>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EstadoVazio titulo="Nenhuma conversa ainda" texto="Ela aparece automaticamente quando alguém se candidata." />
      )}
    </div>
  );
}
