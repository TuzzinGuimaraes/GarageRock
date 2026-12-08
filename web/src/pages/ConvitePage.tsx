import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConviteDetalhe } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

export function ConvitePage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [aparecer, setAparecer] = useState(true);
  const [enviando, setEnviando] = useState(false);

  const { data: c, isLoading, error } = useQuery({
    queryKey: qk.convite(token),
    queryFn: () => api.get<ConviteDetalhe>('/api/convites/' + encodeURIComponent(token))
  });

  if (isLoading) return <SkeletonPagina />;
  if (error || !c) {
    return (
      <div className="grid gap-3 pt-4">
        <h1 className="text-[1.9rem] font-extrabold">Convite indisponível</h1>
        <p className="text-suave">{erroDe(error)}</p>
        <Link to="/" className="font-bold text-acento underline">Voltar ao mural</Link>
      </div>
    );
  }
  if (c.souAutor) {
    return (
      <div className="grid gap-3 pt-4">
        <h1 className="text-[1.9rem] font-extrabold">Convite</h1>
        <p>Este é um convite do seu próprio anúncio. Envie o link para o integrante.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 pt-4">
      <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Convite para a formação</h1>
      <p>
        {c.autor} indicou você como <strong>{c.nome} ({c.instrumento})</strong> no anúncio “{c.anuncio.titulo}”.
      </p>
      <label className="mt-2 flex min-h-12 items-center gap-3 rounded-[10px] border border-borda bg-cartao px-3 py-1.5">
        <input type="checkbox" checked={aparecer} onChange={e => setAparecer(e.target.checked)} className="h-[22px] w-[22px] flex-none accent-acento" />
        <span>Mostrar meu perfil para quem tem conta e vê o anúncio</span>
      </label>
      <p className="text-[0.92rem] text-suave">O vínculo só vale depois que quem publicou confirmar. Você pode retirá-lo quando quiser em Meus anúncios.</p>
      <div className="mt-2 grid gap-2.5">
        <button
          type="button"
          disabled={enviando}
          onClick={async () => {
            setEnviando(true);
            try {
              const { anuncioId } = await api.post<{ anuncioId: number }>(`/api/convites/${encodeURIComponent(token)}/aceitar`, { aparecer });
              qc.invalidateQueries({ queryKey: qk.vinculos });
              avisar('Convite aceito. Quem publicou foi avisado para confirmar o vínculo.');
              navigate(`/anuncio/${anuncioId}`, { replace: true });
            } catch (ex) {
              avisar(erroDe(ex), true);
              setEnviando(false);
            }
          }}
          className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white"
        >
          Aceitar convite
        </button>
        <Link to="/" className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
          Agora não
        </Link>
      </div>
    </div>
  );
}
