// Etapa logo depois do cadastro: uma pergunta (achar banda, completar a minha, organizar a minha) leva ao caminho certo.
// Também atende contas antigas sem intenção, uma vez por conta em cada aparelho.
import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { INTENCOES, ROTULOS_INTENCAO, type Intencao, type Nivel, type Regiao } from '@shared/catalogo';
import type { RespostaSessao } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useQueryClient } from '@tanstack/react-query';
import { useSessao } from '../lib/sessao.ts';
import { adiarIntencao, destinoDaIntencao } from '../lib/intencao.ts';
import { destinoSeguro } from '../lib/volta.ts';
import { salvarLocalizacao } from '../lib/localizacao.ts';
import { salvarAlertaVagas } from '../lib/alerta.ts';
import { InterruptorAlerta } from '../components/AlertaDeVagas.tsx';
import { RodapeAcao } from '../components/RodapeAcao.tsx';
import { SeletorNivel } from '../components/SeletorNivel.tsx';
import { SeletorRegiao } from '../components/SeletorRegiao.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

export function IntencaoPage() {
  const { usuario, carregando } = useSessao();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Quem veio do Link da banda volta ao convite depois de responder (ticket 14).
  const volta = params.get('volta') ? destinoSeguro(params) : null;
  const qc = useQueryClient();
  const [escolha, setEscolha] = useState<Intencao | null>(null);
  const [regiao, setRegiao] = useState<Regiao | '' | null>(null);
  const [nivel, setNivel] = useState<Nivel | '' | null>(null);
  const [alerta, setAlerta] = useState<boolean | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (carregando) return <SkeletonPagina />;
  if (!usuario) return <Navigate to={`/entrar?volta=${encodeURIComponent('/bem-vindo' + (volta ? `?volta=${encodeURIComponent(volta)}` : ''))}`} replace />;

  const marcada = escolha ?? usuario.intencao;
  const regiaoAtual = regiao ?? usuario.regiao ?? '';
  const nivelAtual = nivel ?? usuario.nivel ?? '';
  // "Avise-me de vagas" só é oferecido a quem veio achar banda; começa como está no perfil (desligado em conta nova).
  const alertaAtual = alerta ?? usuario.alertaVagas;
  const mudarAlerta = marcada === 'achar' && alertaAtual !== usuario.alertaVagas;

  const continuar = async () => {
    if (!marcada) {
      setErro('Escolha uma das três opções para continuar.');
      return;
    }
    if (mudarAlerta && alertaAtual && (!regiaoAtual || !nivelAtual)) {
      setErro('Para receber alertas de vaga, escolha sua Região e seu Nível.');
      return;
    }
    setErro('');
    setEnviando(true);
    try {
      await api.put('/api/perfil/intencao', { intencao: marcada });
      // Região e Nível são opcionais aqui; só grava o que a pessoa mexeu.
      const mudancas: { regiao?: Regiao | null; nivel?: Nivel | null } = {};
      if (regiao !== null) mudancas.regiao = regiao || null;
      if (nivel !== null) mudancas.nivel = nivel || null;
      if (Object.keys(mudancas).length) await salvarLocalizacao(qc, mudancas);
      if (mudarAlerta) await salvarAlertaVagas(qc, alertaAtual);
      qc.setQueryData<RespostaSessao>(qk.sessao, atual => atual && atual.usuario ? { ...atual, usuario: { ...atual.usuario, intencao: marcada } } : atual);
      void qc.invalidateQueries({ queryKey: qk.meuPerfil });
      navigate(volta ?? destinoDaIntencao(marcada), { replace: true });
    } catch (ex) {
      setErro(erroDe(ex));
      setEnviando(false);
    }
  };

  const agoraNao = () => {
    adiarIntencao(usuario.id);
    navigate(volta ?? '/', { replace: true });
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

      <section aria-label="Região e Nível" className="grid gap-4 rounded-lg border border-borda bg-superficie p-4">
        <div>
          <h2 className="text-[1rem] font-bold text-forte">Onde você toca e quanto toca</h2>
          <p className="text-[0.84rem] text-suave">Opcional. O Mural mostra primeiro as bandas da sua Região, sem esconder as outras.</p>
        </div>
        <SeletorRegiao valor={regiaoAtual} aoMudar={setRegiao} />
        <SeletorNivel valor={nivelAtual} vazio="Sem preferência" aoMudar={n => setNivel(n as Nivel | '')} />
        {marcada === 'achar' && (
          <div className="border-t border-borda pt-4">
            <InterruptorAlerta
              ligado={alertaAtual}
              aoMudar={l => { setAlerta(l); setErro(''); }}
              descricao="Receba um Aviso quando abrir uma Vaga no seu instrumento, na sua Região e no seu Nível. Precisa da Região e do Nível acima."
            />
          </div>
        )}
      </section>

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
