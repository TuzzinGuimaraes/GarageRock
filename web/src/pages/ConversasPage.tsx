// Lista de Conversas: nome da banda em destaque, status da candidatura e badge de não lidas.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ConversaResumo } from '@shared/tipos';
import { api, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { Avatar } from '../components/Avatar.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { SkeletonLista } from '../components/Skeleton.tsx';

export function ConversasPage() {
  const { usuario } = useSessao();
  const { data: conversas, isLoading } = useQuery({
    queryKey: qk.conversas,
    queryFn: () => api.get<ConversaResumo[]>('/api/conversas'),
    staleTime: 10_000
  });

  return (
    <div className="grid gap-3">
      <div className="grid justify-items-start gap-1 pb-1 pt-4">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Conversas</h1>
      </div>
      <p className="text-[0.92rem] text-suave">Uma conversa por anúncio com cada candidato.</p>

      {isLoading ? (
        <SkeletonLista n={3} />
      ) : conversas && conversas.length > 0 ? (
        <ul className="grid gap-2.5">
          {conversas.map(c => (
            <li key={c.id}>
              <Link
                to={`/conversa/${c.id}`}
                className={`conversa-item btn-tactil flex items-center gap-3 rounded-[10px] bg-cartao p-3 text-inherit no-underline ${
                  c.naoLidos ? 'border-2 border-tinta' : 'border border-borda'
                }`}
              >
                <Avatar pessoa={c.outro} />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <strong className="banda font-condensada text-[1.08rem] font-extrabold leading-[1.15]">
                    {c.anuncio.titulo}
                  </strong>
                  <span className="text-[0.88rem] text-suave">
                    {c.souAutor ? 'Candidato: ' : 'Com '}
                    {c.outro.nome}
                    {c.souAutor ? ' · seu anúncio' : ''}
                  </span>
                  <SeloCandidatura estado={c.estadoCandidatura} />
                  <span className="truncate text-[0.92rem]">
                    {c.ultima
                      ? `${c.ultima.de === usuario?.id ? 'Você' : c.outro.nome}: ${c.ultima.texto}`
                      : c.decisao === 'recusado' ? 'Candidatura encerrada pela banda'
                      : c.encerrado ? 'Contato encerrado'
                      : c.ativos.length ? 'Candidatura enviada · ninguém escreveu ainda'
                      : 'Nenhuma mensagem'}
                  </span>
                </span>
                {c.naoLidos > 0 && (
                  <span className="min-w-5 rounded-full bg-fita px-1.5 text-center text-[0.72rem] font-black text-tinta">
                    {c.naoLidos}
                    <span className="sr-only"> não lidas</span>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="my-2 text-suave">Nenhuma conversa ainda. Ela aparece quando alguém se candidata.</p>
      )}
    </div>
  );
}
