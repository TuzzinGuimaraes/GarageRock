// "Organizar a minha": Banda fechada em dois passos curtos, só nome e estilos, e depois o Link da banda. Sem Vagas e sem Anúncio.
// O wizard com Vagas manda para cá quem escolhe "Só gerenciar ensaios", com o que já preencheu.
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { REGIOES, type Regiao } from '@shared/catalogo';
import { publicarAnuncioSchema } from '@shared/schemas';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { RodapeAcao } from '../components/RodapeAcao.tsx';
import { SeletorEstilos } from '../components/SeletorEstilos.tsx';
import { SeletorRegiao } from '../components/SeletorRegiao.tsx';

/** O que o wizard já tinha quando a pessoa escolheu "Só gerenciar ensaios". */
export interface ComecoDaBandaFechada { titulo: string; estilos: string[]; regiao: Regiao | '' }

function comecoDe(estado: unknown): Partial<ComecoDaBandaFechada> {
  if (!estado || typeof estado !== 'object') return {};
  const { titulo, estilos, regiao } = estado as Record<string, unknown>;
  return {
    titulo: typeof titulo === 'string' ? titulo : undefined,
    estilos: Array.isArray(estilos) ? estilos.filter((x): x is string => typeof x === 'string') : undefined,
    regiao: REGIOES.find(r => r === regiao)
  };
}

export function CriarBandaFechada() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar, perguntarPush } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);
  const comeco = comecoDe(useLocation().state);
  const [titulo, setTitulo] = useState(comeco.titulo ?? '');
  const [estilos, setEstilos] = useState<string[]>(comeco.estilos ?? []);
  const [regiao, setRegiao] = useState<Regiao | ''>(comeco.regiao ?? usuario?.regiao ?? '');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [criada, setCriada] = useState<{ id: number; link: string | null } | null>(null);

  const falhar = (msg: string) => {
    setErro(msg);
    requestAnimationFrame(() => erroRef.current?.focus());
  };

  const criar = async () => {
    setErro('');
    const corpo = {
      titulo,
      estilos,
      regiao: regiao || null,
      fechada: true,
      formacaoAberta: false,
      vagas: [],
      formacao: usuario ? [{ instrumento: usuario.instrumentos[0] ?? 'Outro', nome: usuario.nome }] : [],
      descricao: 'Banda fechada para organizar ensaios e presença.',
      objetivo: 'Organizar ensaios',
      frequencia: 'A combinar',
      horarios: '',
      referencias: []
    };
    const valid = publicarAnuncioSchema.safeParse(corpo);
    if (!valid.success) return falhar(valid.error.issues[0]?.message || 'Confira os campos.');
    setEnviando(true);
    try {
      const { id } = await api.post<{ id: number }>('/api/anuncios', corpo);
      void qc.invalidateQueries({ queryKey: qk.meusAnuncios });
      void qc.invalidateQueries({ queryKey: ['anuncios'] });
      let link: string | null = null;
      try {
        const { token } = await api.post<{ token: string }>(`/api/anuncios/${id}/convite-banda`);
        link = `${location.origin}/entrar-banda/${token}`;
      } catch { /* o Link da banda também pode ser gerado depois, na tela da Banda */ }
      setCriada({ id, link });
      window.scrollTo(0, 0);
    } catch (ex) {
      setEnviando(false);
      falhar(erroDe(ex));
    }
  };

  if (criada) {
    const { id, link } = criada;
    return (
      <div className="grid gap-5 pt-3">
        <div className="flex items-end gap-3 pt-2">
          <span aria-hidden="true" className="numero-passo">2</span>
          <div className="min-w-0">
            <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-bold leading-tight text-forte">Chame a banda</h1>
            <p className="mt-0.5 text-[0.88rem] text-suave">{titulo.trim()} está criada. Mande o Link da banda no WhatsApp para os Integrantes entrarem na agenda.</p>
          </div>
        </div>

        {link ? (
          <div className="cartaz grid gap-2.5 rounded-lg p-4">
            <label className="grid gap-1.5">
              <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Link da banda</span>
              <input
                type="text"
                readOnly
                value={link}
                onFocus={e => e.currentTarget.select()}
                className="min-h-[44px] w-full rounded-xl border border-borda bg-fundo px-3 text-[0.85rem] text-forte"
              />
            </label>
            {typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={() => navigator.share({ title: titulo.trim(), url: link }).catch(() => {})}
                className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca"
              >
                Compartilhar
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                try { await navigator.clipboard.writeText(link); avisar('Link copiado.'); }
                catch { avisar('Selecione e copie o link.'); }
              }}
              className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
            >
              Copiar link
            </button>
          </div>
        ) : (
          <p className="rounded-xl border border-borda bg-superficie p-3.5 text-[0.88rem] text-suave">
            Não deu para gerar o Link da banda agora. Você gera de novo na tela da Banda, na aba Banda.
          </p>
        )}

        <RodapeAcao>
          <button
            type="button"
            onClick={() => {
              avisar('Banda criada! Agora você pode convidar integrantes e agendar ensaios.');
              navigate(`/meus-anuncios/${id}`, { replace: true });
              perguntarPush('Quando alguém entrar na banda, confirmar presença ou escrever, o celular avisa você.', usuario?.id);
            }}
            className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca"
          >
            Ir para a banda
          </button>
        </RodapeAcao>
      </div>
    );
  }

  return (
    <div className="grid gap-5 pt-3">
      <div className="grid gap-2.5 pt-2">
        <Link to="/meus-anuncios" className="inline-flex min-h-[44px] w-fit items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Cancelar</span>
        </Link>
        <div className="flex items-end gap-3">
          <span aria-hidden="true" className="numero-passo">1</span>
          <div className="min-w-0">
            <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-bold leading-tight text-forte">Sua banda e estilo</h1>
            <p className="mt-0.5 text-[0.88rem] text-suave">Só isso. Sem Vagas e sem Anúncio: a banda fica fora do Mural.</p>
          </div>
        </div>
      </div>

      <form id="form-banda-fechada" className="grid gap-5" onSubmit={e => { e.preventDefault(); void criar(); }}>
        <label className="grid gap-1.5">
          <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Nome da banda ou título</span>
          <input
            type="text"
            maxLength={80}
            placeholder="Ex.: Trio de garagem"
            value={titulo}
            onChange={e => setTitulo(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-borda bg-superficie px-3.5 py-2 text-[0.98rem] text-forte placeholder:text-suave/70"
          />
        </label>

        <SeletorEstilos valor={estilos} aoMudar={setEstilos} />

        <SeletorRegiao rotulo="Região da banda (opcional)" valor={regiao} aoMudar={setRegiao} vazio="Sem Região" />

        {erro && (
          <p ref={erroRef} tabIndex={-1} role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>
        )}
      </form>

      <RodapeAcao>
        <button type="submit" form="form-banda-fechada" disabled={enviando} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          {enviando ? 'Criando…' : 'Criar banda'}
        </button>
      </RodapeAcao>
    </div>
  );
}
