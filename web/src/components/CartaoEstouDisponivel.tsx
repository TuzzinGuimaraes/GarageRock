// Estou disponível de quem está na sessão: convite para publicar, ou a oferta com pausar, retomar, confirmar, editar e retirar.
// O mesmo cartão aparece no Início (cartaz da Jornada do iniciante) e no Perfil.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Pause, Pencil, Play } from 'lucide-react';
import type { EstouDisponivel } from '@shared/tipos';
import { formatarDataCurta } from '@shared/tempo';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { FolhaConfirmar } from './Folha.tsx';
import { IconeInstrumento } from './IconeInstrumento.tsx';
import { ChipsDisponibilidade } from './SeletorDisponibilidade.tsx';

export function useEstouDisponivel(ativo = true) {
  return useQuery({
    queryKey: qk.estouDisponivel,
    queryFn: () => api.get<EstouDisponivel | null>('/api/estou-disponivel'),
    enabled: ativo,
    staleTime: 30_000
  });
}

const botaoPrimario = 'btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-marca px-4 text-[0.92rem] font-bold text-sobre-marca no-underline disabled:opacity-50';
const botaoSecundario = 'btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border-2 border-forte bg-transparent px-3.5 text-[0.86rem] font-bold text-forte no-underline disabled:opacity-50';

export function CartaoEstouDisponivel({ oferta, noPerfil = false }: { oferta: EstouDisponivel | null; noPerfil?: boolean }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [confirmarRetirada, setConfirmarRetirada] = useState(false);

  const acao = useMutation({
    mutationFn: ({ caminho, corpo, metodo = 'post' }: { caminho: string; corpo?: unknown; metodo?: 'post' | 'del'; msg: string }): Promise<EstouDisponivel | null> =>
      metodo === 'del' ? api.del(caminho).then(() => null) : api.post<EstouDisponivel>(caminho, corpo),
    onSuccess: (dados, { msg }) => {
      qc.setQueryData(qk.estouDisponivel, dados);
      setConfirmarRetirada(false);
      avisar(msg);
    },
    onError: e => avisar(erroDe(e), true)
  });

  const formato = noPerfil ? 'grid gap-3 rounded-xl border border-borda bg-superficie p-3.5' : 'cartaz grid gap-3 rounded-lg p-4';
  const titulo = noPerfil ? 'text-[1rem] font-bold text-forte' : 'font-display text-[1.2rem] font-semibold leading-tight text-forte';

  if (!oferta) {
    return (
      <section id="estou-disponivel" aria-label="Estou disponível" className={formato}>
        <span className="selo-estado w-fit text-marca-texto">Estou disponível</span>
        <div>
          <h2 className={titulo}>Diga que está disponível</h2>
          <p className="mt-1 text-[0.86rem] text-suave">
            Em vez de só esperar uma Vaga, mostre seu instrumento, Nível e Região. Só Bandas com Vaga aberta no seu instrumento veem e podem convidar você.
          </p>
        </div>
        <Link to="/estou-disponivel" className={botaoPrimario}>Estou disponível</Link>
      </section>
    );
  }

  const estado = oferta.pausado ? 'pausado' : oferta.expirada ? 'expirado' : 'visivel';
  const selo = { visivel: ['Visível para bandas', 'text-ok'], pausado: ['Pausado', 'text-suave'], expirado: ['Fora do ar', 'text-aviso'] }[estado];
  const pedir = !oferta.pausado && oferta.pedirConfirmacao;

  return (
    <section id="estou-disponivel" aria-label="Estou disponível" className={formato}>
      <span className={`selo-estado w-fit ${selo[1]}`}>{selo[0]}</span>
      <div className="grid gap-1.5">
        <h2 className={titulo}>
          {pedir ? 'Ainda está procurando banda?' : oferta.pausado ? 'Seu Estou disponível está pausado' : 'Você está disponível'}
        </h2>
        <p className="flex flex-wrap items-center gap-1.5">
          {oferta.instrumentos.map(i => (
            <span key={i} className="inline-flex items-center gap-1 rounded-md bg-alta px-2.5 py-0.5 text-[0.84rem] font-semibold text-forte">
              <IconeInstrumento nome={i} className="h-3.5 w-3.5" />
              {i}
            </span>
          ))}
        </p>
        <p className="inline-flex items-center gap-1 text-[0.84rem] text-texto">
          <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
          {oferta.regiao} · {oferta.nivel}
        </p>
        {oferta.disponibilidade.length > 0 && <ChipsDisponibilidade turnos={oferta.disponibilidade} />}
        {oferta.frase && <p className="text-[0.86rem] italic text-suave">“{oferta.frase}”</p>}
        <p className="text-[0.82rem] text-suave">
          {oferta.pausado
            ? 'As bandas não veem você enquanto estiver pausado.'
            : oferta.expirada
              ? 'Passou de 30 dias sem confirmar. As bandas não veem você até confirmar.'
              : pedir
                ? `Confirme até ${formatarDataCurta(oferta.expiraEm)} para as bandas continuarem vendo você.`
                : 'Bandas com Vaga aberta no seu instrumento veem você e podem convidar. O convite chega em Avisos.'}
        </p>
      </div>

      {pedir && (
        <button
          type="button"
          disabled={acao.isPending}
          onClick={() => acao.mutate({ caminho: '/api/estou-disponivel/confirmar', msg: 'Obrigado! As bandas continuam vendo você.' })}
          className={botaoPrimario}
        >
          Ainda estou procurando
        </button>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/estou-disponivel" className={botaoSecundario}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Editar</span>
        </Link>
        <button
          type="button"
          disabled={acao.isPending}
          onClick={() => acao.mutate({
            caminho: '/api/estou-disponivel/pausa',
            corpo: { pausado: !oferta.pausado },
            msg: oferta.pausado ? 'Pronto, as bandas voltam a ver você.' : 'Pausado. As bandas deixam de ver você até retomar.'
          })}
          className={botaoSecundario}
        >
          {oferta.pausado ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>{oferta.pausado ? 'Retomar' : 'Pausar'}</span>
        </button>
        <button
          type="button"
          onClick={() => setConfirmarRetirada(true)}
          className="min-h-[44px] px-2 text-[0.86rem] font-semibold text-erro underline"
        >
          Retirar
        </button>
      </div>

      {confirmarRetirada && (
        <FolhaConfirmar
          titulo="Retirar Estou disponível?"
          mensagem="As bandas deixam de ver você. As Conversas que já começaram continuam. Você pode publicar de novo quando quiser."
          textoConfirmar="Retirar"
          perigo
          aoConfirmar={() => acao.mutate({ caminho: '/api/estou-disponivel', metodo: 'del', msg: 'Estou disponível retirado.' })}
          aoCancelar={() => setConfirmarRetirada(false)}
        />
      )}
    </section>
  );
}
