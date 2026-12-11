// Link da banda: aberto também sem conta (ticket 14). Mostra a Banda e, com conta, a pessoa entra escolhendo o instrumento.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, MapPin } from 'lucide-react';
import { INSTRUMENTOS } from '@shared/catalogo';
import type { ConviteBandaDetalhe } from '@shared/tipos';
import { api, erroDe, ErroApi, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { Capa } from '../components/Capa.tsx';
import { EstadoErro } from '../components/Estados.tsx';
import { IconeInstrumento } from '../components/IconeInstrumento.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

export function EntrarBandaPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { usuario, carregando } = useSessao();
  const { avisar } = useAppUi();
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const instrumento = escolhido ?? usuario?.instrumentos?.[0] ?? '';

  // A resposta muda com a conta (já faz parte, é o Líder): a chave leva quem está vendo.
  const query = useQuery({
    queryKey: [...qk.conviteBanda(token), usuario?.id ?? 0],
    queryFn: () => api.get<ConviteBandaDetalhe>(`/api/convite-banda/${encodeURIComponent(token)}`),
    enabled: !carregando,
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

  if (carregando || query.isLoading) return <SkeletonPagina />;
  if (query.error || !query.data) {
    const e = query.error;
    if (e instanceof ErroApi && (e.status === 404 || e.status === 403)) return <LinkSemEfeito bloqueado={e.status === 403} mensagem={erroDe(e)} />;
    return <div className="pt-6"><EstadoErro mensagem={erroDe(e)} aoTentar={() => { void query.refetch(); }} /></div>;
  }

  const d = query.data;
  const volta = encodeURIComponent(`/entrar-banda/${token}`);

  return (
    <div className="grid gap-5 pb-4 pt-5">
      <section aria-label="Convite para a banda" className="hero-banda flex items-start gap-4 rounded-2xl border border-borda p-4">
        <Capa nome={d.anuncio.titulo} estilos={d.anuncio.estilos} tamanho="grande" />
        <div className="grid min-w-0 flex-1 gap-2">
          <span className="text-[0.75rem] font-bold uppercase tracking-wider text-marca-texto">Convite para a banda</span>
          <h1 tabIndex={-1} data-foco="" className="break-words font-display text-[1.55rem] font-semibold leading-tight text-forte">{d.anuncio.titulo}</h1>
          <div className="flex flex-wrap gap-1.5">
            {d.anuncio.estilos.map(est => (
              <span key={est} className="rounded-md bg-alta px-2 py-0.5 text-[0.76rem] font-semibold text-texto">{est}</span>
            ))}
          </div>
          {d.anuncio.regiao && (
            <p className="flex items-center gap-1.5 text-[0.88rem] font-semibold text-forte">
              <MapPin className="h-4 w-4 flex-none text-marca-texto" aria-hidden="true" />
              <span>{d.anuncio.regiao}</span>
            </p>
          )}
          <p className="text-[0.84rem] text-suave">Líder: <strong className="text-forte">{d.autor}</strong></p>
        </div>
      </section>

      {d.formacao.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Quem já está ({d.formacao.length})</h2>
          <ul aria-label="Formação" className="grid gap-2 sm:grid-cols-2">
            {d.formacao.map((f, i) => (
              <li key={i} className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-borda bg-superficie px-3 py-2">
                <span aria-hidden="true" className="grid h-8 w-8 flex-none place-items-center rounded-full bg-marca-tint text-marca-texto">
                  <IconeInstrumento nome={f.instrumento} className="h-4 w-4" />
                </span>
                <span className="grid min-w-0 leading-tight">
                  <strong className="truncate text-[0.88rem] text-forte">{f.nome}</strong>
                  <span className="text-[0.78rem] text-suave">{f.instrumento}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!usuario ? (
        <section aria-label="Como entrar na banda" className="grid gap-3 rounded-2xl border border-borda bg-superficie p-4">
          <p className="text-[0.9rem] text-texto">
            Crie sua conta ou entre para escolher seu instrumento. Na banda, você vê os ensaios, responde a presença e anota a pauta.
          </p>
          <Link
            to={`/cadastro?volta=${volta}`}
            className="btn-tactil flex min-h-12 items-center justify-center rounded-xl bg-marca px-4 font-bold text-sobre-marca no-underline"
          >
            Criar conta e entrar
          </Link>
          <p className="text-center text-[0.86rem] text-suave">
            Já tem conta?{' '}
            <Link to={`/entrar?volta=${volta}`} className="inline-flex min-h-[44px] items-center px-1 font-bold text-marca-texto underline">
              Entrar
            </Link>
          </p>
        </section>
      ) : d.jaIntegrante ? (
        <div className="grid gap-3 rounded-2xl border border-borda bg-superficie p-4">
          <p className="text-[0.9rem] text-texto">{d.souAutor ? 'Você é o Líder desta banda.' : 'Você já faz parte desta banda.'}</p>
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
              onChange={e => setEscolhido(e.target.value)}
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
            className="btn-tactil min-h-12 rounded-xl bg-marca px-4 text-[0.92rem] font-bold text-sobre-marca disabled:opacity-50"
          >
            {entrarMut.isPending ? 'Entrando...' : `Entrar em ${d.anuncio.titulo}`}
          </button>
        </form>
      )}
    </div>
  );
}

// Link trocado pelo Líder, Banda removida ou Líder suspenso: a mesma explicação, sem expor moderação.
function LinkSemEfeito({ bloqueado, mensagem }: { bloqueado: boolean; mensagem: string }) {
  return (
    <div className="grid justify-items-center gap-2.5 px-2 pt-10 text-center">
      <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-full bg-marca-tint text-marca-texto">
        <Link2 className="h-5 w-5" />
      </span>
      <h1 tabIndex={-1} data-foco="" className="font-display text-[1.4rem] font-semibold text-forte">
        {bloqueado ? 'Não é possível entrar nesta banda' : 'Este link não funciona mais'}
      </h1>
      <p className="max-w-[44ch] text-[0.9rem] text-texto">
        {bloqueado ? mensagem : 'O Líder pode ter gerado um link novo, ou a banda saiu do Garage Rock. Peça o link de novo a quem mandou para você.'}
      </p>
      <Link to="/mural" className="btn-tactil mt-2 flex min-h-[44px] items-center rounded-xl bg-marca px-5 font-bold text-sobre-marca no-underline">
        Ver o Mural
      </Link>
    </div>
  );
}
