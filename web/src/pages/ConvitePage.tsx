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
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Convite indisponível</h1>
        <p className="text-suave">{erroDe(error)}</p>
        <Link to="/" className="font-semibold text-marca-texto underline">Voltar ao mural</Link>
      </div>
    );
  }
  if (c.souAutor) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Convite</h1>
        <p className="text-suave">Este é um convite do seu próprio anúncio. Envie o link para o integrante.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 pt-5">
      <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold text-forte">Convite para a formação</h1>
      <p className="text-texto">
        {c.autor} indicou você como <strong className="text-forte">{c.nome} ({c.instrumento})</strong> no anúncio “{c.anuncio.titulo}”.
      </p>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-borda bg-superficie px-3.5 py-2 text-forte">
        <input type="checkbox" checked={aparecer} onChange={e => setAparecer(e.target.checked)} className="h-5 w-5 flex-none accent-marca" />
        <span>Mostrar meu perfil para quem tem conta e vê o anúncio</span>
      </label>
      <p className="text-[0.84rem] text-suave">O vínculo só vale depois que quem publicou confirmar. Você pode retirá-lo quando quiser em Minha banda.</p>
      <div className="grid gap-2">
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
          className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50"
        >
          Aceitar convite
        </button>
        <Link to="/" className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-superficie px-4 font-semibold text-forte no-underline">
          Agora não
        </Link>
      </div>
    </div>
  );
}
