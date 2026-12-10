// Aceite de link compartilhável da banda: o integrante entra escolhendo seu instrumento.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { INSTRUMENTOS } from '@shared/catalogo';
import type { ConviteBandaDetalhe } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

export function EntrarBandaPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar } = useAppUi();
  const [instrumento, setInstrumento] = useState<string>(() => usuario?.instrumentos?.[0] || '');

  const query = useQuery({
    queryKey: qk.conviteBanda(token),
    queryFn: () => api.get<ConviteBandaDetalhe>(`/api/convite-banda/${encodeURIComponent(token)}`),
    retry: false
  });

  const entrarMut = useMutation({
    mutationFn: () => api.post<{ anuncioId: number }>(`/api/convite-banda/${encodeURIComponent(token)}/entrar`, { instrumento }),
    onSuccess: ({ anuncioId }) => {
      avisar('Você entrou na banda! Agora vê os ensaios e a agenda.');
      qc.invalidateQueries({ queryKey: qk.meusAnuncios });
      qc.invalidateQueries({ queryKey: qk.ensaios });
      navigate(`/meus-anuncios/${anuncioId}`);
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (query.isLoading) return <SkeletonPagina />;
  if (query.error || !query.data) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Link inválido</h1>
        <p className="text-suave">{erroDe(query.error)}</p>
        <Link to="/" className="font-semibold text-marca-texto underline">Voltar ao início</Link>
      </div>
    );
  }

  const d = query.data;

  return (
    <div className="grid gap-4 pt-6">
      <div className="grid gap-1.5 rounded-2xl border border-marca bg-marca-card p-4">
        <span className="text-[0.74rem] font-bold uppercase tracking-wider text-marca-texto">Convite para banda</span>
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-extrabold text-forte">{d.anuncio.titulo}</h1>
        <p className="text-[0.86rem] text-suave">
          {d.anuncio.estilos.join(', ')} · Líder: <strong className="text-forte">{d.autor}</strong>
        </p>
      </div>

      {d.jaIntegrante ? (
        <div className="grid gap-3 rounded-2xl border border-borda bg-superficie p-4">
          <p className="text-[0.9rem] text-texto">Você já faz parte desta banda.</p>
          <Link
            to={`/meus-anuncios/${d.anuncio.id}`}
            className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl bg-marca px-4 text-[0.9rem] font-bold text-sobre-marca no-underline"
          >
            Abrir banda
          </Link>
        </div>
      ) : (
        <form
          className="grid gap-3.5 rounded-2xl border border-borda bg-superficie p-4"
          onSubmit={e => {
            e.preventDefault();
            entrarMut.mutate();
          }}
        >
          <label className="grid gap-1.5">
            <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Qual instrumento você toca na banda?</span>
            <select
              required
              value={instrumento}
              onChange={e => setInstrumento(e.target.value)}
              className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.92rem] text-forte"
            >
              <option value="">Escolha seu instrumento</option>
              {INSTRUMENTOS.map(i => <option key={i} value={i}>{i}</option>)}
            </select>
          </label>
          <p className="text-[0.8rem] text-suave">
            Ao entrar, você poderá ver o calendário da banda, agendar ensaios e adicionar anotações.
          </p>
          <button
            type="submit"
            disabled={!instrumento || entrarMut.isPending}
            className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 text-[0.92rem] font-bold text-sobre-marca disabled:opacity-50"
          >
            {entrarMut.isPending ? 'Entrando...' : `Entrar em ${d.anuncio.titulo}`}
          </button>
        </form>
      )}
    </div>
  );
}
