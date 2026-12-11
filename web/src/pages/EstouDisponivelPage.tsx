// Estou disponível: fluxo curto e separado de "Nova banda", no estilo da Jornada do iniciante.
// Passo 1 escolhe instrumentos, Nível, Região e uma frase (Região e Nível vêm do perfil); passo 2 explica o que acontece.
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft } from 'lucide-react';
import { INSTRUMENTOS, type Nivel, type Regiao, type TurnoDisponibilidade } from '@shared/catalogo';
import { estouDisponivelSchema } from '@shared/schemas';
import type { EstouDisponivel } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { AlertaDeVagas } from '../components/AlertaDeVagas.tsx';
import { CartaoEstouDisponivel, useEstouDisponivel } from '../components/CartaoEstouDisponivel.tsx';
import { RodapeAcao } from '../components/RodapeAcao.tsx';
import { SeletorDisponibilidade } from '../components/SeletorDisponibilidade.tsx';
import { SeletorNivel } from '../components/SeletorNivel.tsx';
import { SeletorRegiao } from '../components/SeletorRegiao.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

const MAX_INSTRUMENTOS = 3;
const MAX_FRASE = 140;

export function EstouDisponivelPage() {
  const { data: oferta, isLoading } = useEstouDisponivel();
  const [publicada, setPublicada] = useState<EstouDisponivel | null>(null);
  if (isLoading) return <SkeletonPagina />;
  if (publicada) return <Publicada oferta={publicada} />;
  return <Formulario oferta={oferta ?? null} aoPublicar={setPublicada} />;
}

function Formulario({ oferta, aoPublicar }: { oferta: EstouDisponivel | null; aoPublicar: (o: EstouDisponivel) => void }) {
  const { usuario } = useSessao();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);
  const [instrumentos, setInstrumentos] = useState<string[]>(() => oferta?.instrumentos ?? (usuario?.instrumentos ?? []).slice(0, MAX_INSTRUMENTOS));
  const [nivel, setNivel] = useState<Nivel | ''>(oferta?.nivel ?? usuario?.nivel ?? '');
  const [regiao, setRegiao] = useState<Regiao | ''>(oferta?.regiao ?? usuario?.regiao ?? '');
  const [disponibilidade, setDisponibilidade] = useState<TurnoDisponibilidade[]>(() => oferta?.disponibilidade ?? usuario?.disponibilidade ?? []);
  const [frase, setFrase] = useState(oferta?.frase ?? '');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const editando = Boolean(oferta);

  const voltar = () => { if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate('/', { replace: true }); };

  const falhar = (msg: string) => {
    setErro(msg);
    requestAnimationFrame(() => erroRef.current?.focus());
  };

  const alternar = (i: string) => {
    setInstrumentos(atual => {
      if (atual.includes(i)) return atual.filter(x => x !== i);
      if (atual.length >= MAX_INSTRUMENTOS) { avisar('Escolha no máximo 3 instrumentos.'); return atual; }
      return [...atual, i];
    });
  };

  const salvar = async () => {
    setErro('');
    const corpo = { instrumentos, nivel: nivel || undefined, regiao: regiao || undefined, disponibilidade, frase };
    const valido = estouDisponivelSchema.safeParse(corpo);
    if (!valido.success) return falhar(valido.error.issues[0]?.message || 'Confira os campos.');
    setEnviando(true);
    try {
      const salva = await api.put<EstouDisponivel>('/api/estou-disponivel', corpo);
      qc.setQueryData(qk.estouDisponivel, salva);
      if (editando) {
        avisar('Estou disponível atualizado.');
        voltar();
      } else {
        aoPublicar(salva);
        window.scrollTo(0, 0);
      }
    } catch (ex) {
      setEnviando(false);
      falhar(erroDe(ex));
    }
  };

  return (
    <div className="grid gap-5 pt-3">
      <div className="grid gap-2.5 pt-2">
        <button type="button" onClick={voltar} className="inline-flex min-h-[44px] w-fit items-center gap-1 text-[0.9rem] font-semibold text-forte">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Cancelar</span>
        </button>
        <div className="flex items-end gap-3">
          <span aria-hidden="true" className="numero-passo">1</span>
          <div className="min-w-0">
            <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-bold leading-tight text-forte">
              {editando ? 'Editar Estou disponível' : 'Estou disponível'}
            </h1>
            <p className="mt-0.5 text-[0.88rem] text-suave">Conte o que você toca. Bandas com Vaga para o seu instrumento podem convidar você.</p>
          </div>
        </div>
      </div>

      <form id="form-estou-disponivel" className="grid gap-5" onSubmit={e => { e.preventDefault(); void salvar(); }}>
        <fieldset className="grid gap-2.5">
          <div className="flex items-center justify-between">
            <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Instrumentos (até 3)</legend>
            <span className="text-[0.78rem] text-suave">{instrumentos.length}/{MAX_INSTRUMENTOS}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {INSTRUMENTOS.map(i => {
              const marcado = instrumentos.includes(i);
              return (
                <label key={i} className="marcador relative cursor-pointer">
                  <input type="checkbox" checked={marcado} onChange={() => alternar(i)} className="peer sr-only" />
                  <span className={`btn-tactil inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-[0.88rem] font-semibold peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-marca ${
                    marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
                  }`}>
                    {marcado && <Check className="mr-1 h-3.5 w-3.5 flex-none" aria-hidden="true" />}{i}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <SeletorNivel valor={nivel} aoMudar={n => setNivel(n as Nivel)} />
        <SeletorRegiao rotulo="Região" valor={regiao} aoMudar={setRegiao} ajuda="Onde você mora ou prefere ensaiar. As bandas da mesma Região veem você primeiro." />

        <SeletorDisponibilidade
          valor={disponibilidade}
          aoMudar={setDisponibilidade}
          ajuda="Turnos em que costuma poder ensaiar. Bandas veem quais turnos batem com a agenda delas."
        />

        <label className="grid gap-1.5">
          <span className="flex items-center justify-between text-[0.78rem] font-bold uppercase tracking-wider text-suave">
            <span>Uma frase (opcional)</span>
            <span className="font-semibold normal-case tracking-normal">{frase.length}/{MAX_FRASE}</span>
          </span>
          <textarea
            rows={3}
            maxLength={MAX_FRASE}
            value={frase}
            onChange={e => setFrase(e.target.value)}
            placeholder="Ex.: Comecei a tocar este ano e quero uma banda de rock perto de casa."
            className="w-full rounded-xl border border-borda bg-superficie px-3.5 py-2.5 text-[0.95rem] text-forte placeholder:text-suave/70"
          />
        </label>

        <p className="rounded-xl border border-borda bg-superficie px-3.5 py-2.5 text-[0.84rem] text-suave">
          Não é uma lista pública: só o Líder de uma Banda com Vaga aberta no seu instrumento vê você, sem busca por nome.
          Sem confirmar por 30 dias, você sai do ar sozinho.
        </p>

        {erro && (
          <p ref={erroRef} tabIndex={-1} role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>
        )}
      </form>

      <RodapeAcao>
        <button type="submit" form="form-estou-disponivel" disabled={enviando} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          {enviando ? 'Salvando…' : editando ? 'Salvar' : 'Publicar Estou disponível'}
        </button>
      </RodapeAcao>
    </div>
  );
}

function Publicada({ oferta }: { oferta: EstouDisponivel }) {
  const navigate = useNavigate();
  const { usuario } = useSessao();
  const { perguntarPush } = useAppUi();
  const { data } = useEstouDisponivel();
  // Quem ainda não tem o alerta de vagas ligado ganha a oferta aqui; ela fica à vista depois de ligar.
  const [oferecerAlerta] = useState(() => !usuario?.alertaVagas);
  return (
    <div className="grid gap-5 pt-3">
      <div className="flex items-end gap-3 pt-2">
        <span aria-hidden="true" className="numero-passo">2</span>
        <div className="min-w-0">
          <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-bold leading-tight text-forte">Pronto, você está disponível</h1>
          <p className="mt-0.5 text-[0.88rem] text-suave">Quando uma Banda convidar você, chega um Aviso e a Conversa com ela já fica aberta.</p>
        </div>
      </div>
      <CartaoEstouDisponivel oferta={data === undefined ? oferta : data} />
      {oferecerAlerta && <AlertaDeVagas cartaz />}
      <RodapeAcao>
        <button
          type="button"
          onClick={() => {
            navigate('/', { replace: true });
            perguntarPush('Quando uma Banda convidar você, o celular avisa.', usuario?.id);
          }}
          className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca"
        >
          Ir para o Início
        </button>
        <button type="button" onClick={() => navigate('/mural')} className="min-h-[44px] text-center text-[0.88rem] font-semibold text-suave underline">
          Continuar vendo o Mural
        </button>
      </RodapeAcao>
    </div>
  );
}
