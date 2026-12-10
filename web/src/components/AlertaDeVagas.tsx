// "Avise-me de vagas" (ticket 13): um Aviso quando abre uma Vaga no instrumento, na Região e no Nível da pessoa.
// Fica no Perfil e é oferecido em "Achar banda" e depois de publicar o Estou disponível. Sem Região e Nível no perfil,
// a tela pede para completar antes de ligar.
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { erroDe } from '../lib/api.ts';
import { salvarAlertaVagas } from '../lib/alerta.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';

export const EXPLICACAO_ALERTA = 'Receba um Aviso quando abrir uma Vaga no seu instrumento, na sua Região e no seu Nível. No celular, no máximo um push por dia.';

/** Interruptor acessível (role="switch") com o rótulo "Avise-me de vagas". */
export function InterruptorAlerta({ ligado, aoMudar, desabilitado = false, descricao = EXPLICACAO_ALERTA }: {
  ligado: boolean;
  aoMudar: (ligado: boolean) => void;
  desabilitado?: boolean;
  descricao?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span id={`${id}-rotulo`} className="text-[0.95rem] font-bold text-forte">Avise-me de vagas</span>
        <span id={`${id}-texto`} className="text-[0.82rem] text-suave">{descricao}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={ligado}
        aria-labelledby={`${id}-rotulo`}
        aria-describedby={`${id}-texto`}
        disabled={desabilitado}
        onClick={() => aoMudar(!ligado)}
        className="btn-tactil grid h-[44px] w-[56px] flex-none place-items-center disabled:opacity-50"
      >
        <span className={`flex h-7 w-12 items-center rounded-full border p-1 transition-colors ${
          ligado ? 'justify-end border-marca bg-marca' : 'justify-start border-borda bg-alta'
        }`}>
          <span className={`h-5 w-5 rounded-full shadow ${ligado ? 'bg-sobre-marca' : 'bg-suave'}`} />
        </span>
      </button>
    </div>
  );
}

/**
 * O alerta da pessoa na sessão, que vale na hora. No Perfil, Região e Nível ficam logo acima; fora dele (`cartaz`, com o
 * visual da Jornada do iniciante), um link leva ao perfil para completar.
 */
export function AlertaDeVagas({ cartaz = false }: { cartaz?: boolean }) {
  const { usuario } = useSessao();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [salvando, setSalvando] = useState(false);
  const [pedirPerfil, setPedirPerfil] = useState(false);
  if (!usuario) return null;

  const completo = Boolean(usuario.regiao && usuario.nivel && usuario.instrumentos.length);
  const mudar = async (ligado: boolean) => {
    if (ligado && !completo) { setPedirPerfil(true); return; }
    setSalvando(true);
    try {
      await salvarAlertaVagas(qc, ligado);
      avisar(ligado ? 'Pronto, avisamos quando abrir uma Vaga para você.' : 'Alerta de vagas desligado. Os outros Avisos continuam.');
    } catch (ex) {
      avisar(erroDe(ex), true);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section
      id="alerta-de-vagas"
      aria-label="Alerta de vagas"
      className={cartaz ? 'cartaz grid gap-3 rounded-lg p-4' : 'grid gap-3 rounded-xl border border-borda bg-superficie p-3.5'}
    >
      <InterruptorAlerta ligado={usuario.alertaVagas} desabilitado={salvando} aoMudar={l => { void mudar(l); }} />
      {!completo && !usuario.alertaVagas && (
        <div className="grid gap-0.5">
          <p role={pedirPerfil ? 'alert' : undefined} className={`text-[0.84rem] ${pedirPerfil ? 'font-semibold text-erro' : 'text-texto'}`}>
            {cartaz ? 'Para ligar, informe sua Região e seu Nível no perfil.' : 'Para ligar, escolha sua Região e seu Nível acima.'}
          </p>
          {cartaz && (
            <Link to="/perfil#regiao-e-nivel" className="inline-flex min-h-[44px] w-fit items-center text-[0.86rem] font-semibold text-marca-texto underline">
              Completar perfil
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
