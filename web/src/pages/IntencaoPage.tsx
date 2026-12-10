// Etapa logo depois do cadastro: uma pergunta (achar banda, completar a minha, organizar a minha) leva ao caminho certo.
// Também atende contas antigas sem intenção, uma vez por aparelho.
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { INTENCOES, ROTULOS_INTENCAO, type Intencao } from '@shared/catalogo';
import type { RespostaSessao } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useQueryClient } from '@tanstack/react-query';
import { useSessao } from '../lib/sessao.ts';
import { adiarIntencao, destinoDaIntencao } from '../lib/intencao.ts';
import { RodapeAcao } from '../components/RodapeAcao.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

export function IntencaoPage() {
  const { usuario, carregando } = useSessao();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [escolha, setEscolha] = useState<Intencao | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (carregando) return <SkeletonPagina />;
  if (!usuario) return <Navigate to="/entrar?volta=%2Fbem-vindo" replace />;

  const marcada = escolha ?? usuario.intencao;

  const continuar = async () => {
    if (!marcada) {
      setErro('Escolha uma das três opções para continuar.');
      return;
    }
    setErro('');
    setEnviando(true);
    try {
      await api.put('/api/perfil/intencao', { intencao: marcada });
      qc.setQueryData<RespostaSessao>(qk.sessao, atual => atual && atual.usuario ? { ...atual, usuario: { ...atual.usuario, intencao: marcada } } : atual);
      void qc.invalidateQueries({ queryKey: qk.meuPerfil });
      navigate(destinoDaIntencao(marcada), { replace: true });
    } catch (ex) {
      setErro(erroDe(ex));
      setEnviando(false);
    }
  };

  const agoraNao = () => {
    adiarIntencao();
    navigate('/', { replace: true });
  };

  return (
    <div className="grid gap-5 pt-5">
      <div className="flex items-end gap-3">
        <span aria-hidden="true" className="numero-passo">1</span>
        <div className="min-w-0">
          <h1 tabIndex={-1} data-foco="" className="text-[1.6rem] font-bold leading-tight text-forte">O que você veio fazer?</h1>
          <p className="mt-0.5 text-[0.88rem] text-suave">Uma resposta só. Você pode mudar depois no perfil.</p>
        </div>
      </div>

      <fieldset className="grid gap-3">
        <legend className="sr-only">O que você veio fazer</legend>
        {INTENCOES.map(i => {
          const ativo = marcada === i;
          return (
            <label
              key={i}
              className={`cartaz btn-tactil relative grid min-h-[88px] cursor-pointer gap-1 rounded-lg p-4 ${ativo ? 'outline outline-[3px] outline-offset-2 outline-marca' : ''}`}
            >
              <input
                type="radio"
                name="intencao"
                value={i}
                checked={ativo}
                onChange={() => { setEscolha(i); setErro(''); }}
                className="sr-only"
              />
              <span className="font-display text-[1.15rem] font-semibold text-forte">{ROTULOS_INTENCAO[i].titulo}</span>
              <span className="text-[0.88rem] text-suave">{ROTULOS_INTENCAO[i].texto}</span>
              {ativo && <span aria-hidden="true" className="selo-estado absolute right-3 top-3 text-marca-texto">Escolhido</span>}
            </label>
          );
        })}
      </fieldset>

      {/* Ticket 11: Região e Nível entram aqui, na mesma etapa, antes do botão Continuar. */}

      {erro && <p role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>}

      <RodapeAcao>
        <button type="button" disabled={enviando} onClick={continuar} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          Continuar
        </button>
        {!usuario.intencao && (
          <button type="button" onClick={agoraNao} className="min-h-[44px] text-center text-[0.88rem] font-semibold text-suave underline">
            Agora não
          </button>
        )}
      </RodapeAcao>
    </div>
  );
}
