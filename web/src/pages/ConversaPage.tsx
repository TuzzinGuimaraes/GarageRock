// Conversa aberta: envio otimista instantâneo, triagem inline, rolagem automática e sincronização a cada 5s.
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, ChevronLeft, Clock, MapPin, Music, Send, Star, X } from 'lucide-react';
import type { ConversaDetalhe, DecisaoCandidatura, StatusPresenca } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { juntar } from '../lib/formato.ts';
import { formatarDataHora, tempoRelativo } from '@shared/tempo';
import { Avatar } from '../components/Avatar.tsx';
import { MenuAcoes, type ItemMenu } from '../components/MenuAcoes.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { FolhaAgendarEnsaio } from '../components/FolhaAgendarEnsaio.tsx';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { FolhaDenuncia, type AlvoDenuncia } from '../components/FolhaDenuncia.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

type Confirmacao = null | 'recusar' | 'encerrar' | 'bloquear' | 'retirar' | 'sem-interesse';

export function ConversaPage() {
  const { id = '' } = useParams();
  return <Conversa id={id} />;
}

// `embutida`: Conversa ao lado da lista de Candidatos no desktop (sem "voltar" nem rodapé de abas).
export function Conversa({ id, embutida = false }: { id: string; embutida?: boolean }) {
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar } = useAppUi();
  const [texto, setTexto] = useState('');
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [alvoDenuncia, setAlvoDenuncia] = useState<AlvoDenuncia | null>(null);
  const [abrirTryout, setAbrirTryout] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);
  const ultimoTotalMsgs = useRef(0);

  const convQuery = useQuery({
    queryKey: qk.conversa(id),
    queryFn: () => api.get<ConversaDetalhe>('/api/conversas/' + encodeURIComponent(id)),
    refetchInterval: 5000,
    refetchIntervalInBackground: false
  });

  const conv = convQuery.data;
  const eu = usuario?.id;
  const msgs = conv ? conv.eventos.filter(e => e.tipo === 'mensagem') : [];

  useEffect(() => {
    if (!conv) return;
    const total = msgs.length;
    if (total > 0 && total !== ultimoTotalMsgs.current) {
      ultimoTotalMsgs.current = total;
      requestAnimationFrame(() => fimRef.current?.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'nearest' }));
    }
    api.post(`/api/conversas/${conv.id}/lida`, {})
      .then(() => {
        qc.invalidateQueries({ queryKey: qk.contagens });
        qc.invalidateQueries({ queryKey: qk.conversas });
      })
      .catch(() => {});
    // `conv` fica de fora de propósito: o efeito só deve rodar quando a conversa ou a quantidade de mensagens muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv?.id, msgs.length, qc]);

  const enviarMut = useMutation({
    mutationFn: (corpo: string) => api.post<{ id: number }>(`/api/conversas/${conv!.id}/mensagens`, { texto: corpo }),
    onMutate: async corpo => {
      await qc.cancelQueries({ queryKey: qk.conversa(id) });
      const prev = qc.getQueryData<ConversaDetalhe>(qk.conversa(id));
      if (prev && eu) {
        qc.setQueryData<ConversaDetalhe>(qk.conversa(id), {
          ...prev,
          eventos: [...prev.eventos, { tipo: 'mensagem', id: -Date.now(), de: eu, texto: corpo, em: Date.now() }]
        });
      }
      setTexto('');
      requestAnimationFrame(() => fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
      return { prev, corpo };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.conversa(id) });
      qc.invalidateQueries({ queryKey: qk.conversas });
    },
    onError: (e, _corpo, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.conversa(id), ctx.prev);
      if (ctx?.corpo) setTexto(ctx.corpo);
      avisar(erroDe(e), true);
    }
  });

  const decisaoMut = useMutation({
    mutationFn: ({ decisao }: { decisao: DecisaoCandidatura; msg: string }) =>
      api.post(`/api/conversas/${conv!.id}/decisao`, { decisao }),
    onMutate: async ({ decisao }) => {
      await qc.cancelQueries({ queryKey: qk.conversa(id) });
      const prev = qc.getQueryData<ConversaDetalhe>(qk.conversa(id));
      if (prev) {
        qc.setQueryData<ConversaDetalhe>(qk.conversa(id), {
          ...prev,
          decisao,
          estadoCandidatura: decisao === 'aprovado' ? 'aprovado' : decisao === 'recusado' ? 'recusado' : (prev.ativos.length ? 'pendente' : prev.estadoCandidatura)
        });
      }
      return { prev };
    },
    onSuccess: (_d, { msg }) => {
      setConfirmacao(null);
      avisar(msg);
      qc.invalidateQueries({ queryKey: qk.conversa(id) });
      qc.invalidateQueries({ queryKey: qk.conversas });
      if (conv) qc.invalidateQueries({ queryKey: qk.interessados(conv.anuncio.id) });
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.conversa(id), ctx.prev);
      avisar(erroDe(e), true);
    }
  });

  const presencaMut = useMutation({
    mutationFn: ({ ensaioId, status }: { ensaioId: number; status: StatusPresenca }) =>
      api.post(`/api/ensaios/${ensaioId}/presenca`, { status }),
    onSuccess: (_d, { status }) => {
      avisar(status === 'confirmado' ? 'Presença confirmada!' : 'Você avisou que não poderá ir.');
      qc.invalidateQueries({ queryKey: qk.conversa(id) });
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      qc.invalidateQueries({ queryKey: qk.avisos });
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (convQuery.isLoading) return <SkeletonPagina />;
  if (convQuery.error || !conv) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Não encontrado</h1>
        <p className="text-suave">{erroDe(convQuery.error)}</p>
        <Link to="/conversas" className="font-semibold text-marca-texto underline">Voltar às conversas</Link>
      </div>
    );
  }

  const insts = conv.porVaga ? conv.ativos.filter((x): x is string => Boolean(x)) : conv.instrumentosOferecidos;
  // Candidatura que nasceu do Estou disponível: a Banda convidou, e a faixa explica isso em vez de "Sua candidatura".
  const convite = conv.origem === 'convite';
  const ultimoNaoMsg = conv.eventos.filter(e => e.tipo !== 'mensagem').at(-1);
  const textoVagas = conv.ativos.length
    ? (convite
      ? (conv.souAutor ? `Você convidou ${conv.outro.nome} para ${juntar(insts)}` : `A banda convidou você para tocar ${juntar(insts)}`)
      : (insts.length ? juntar(insts) : 'Formação em aberto'))
    : ultimoNaoMsg?.tipo === 'retirada' ? 'Candidatura retirada · conversa continua'
    : 'Vaga preenchida ou fechada';
  const podeRecusarConvite = convite && !conv.souAutor && !conv.encerrado && conv.decisao !== 'recusado' && !conv.bloqueio;

  const podeEscrever = conv.decisao !== 'recusado' && !conv.encerrado && !conv.bloqueio;

  const executar = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      setConfirmacao(null);
      avisar(msg);
      qc.invalidateQueries({ queryKey: qk.conversa(id) });
      qc.invalidateQueries({ queryKey: qk.conversas });
      qc.invalidateQueries({ queryKey: qk.anuncio(conv.anuncio.id) });
    } catch (e) { avisar(erroDe(e), true); }
  };

  const itensMenu: ItemMenu[] = [
    { rotulo: 'Ver perfil', para: `/perfil/${conv.outro.id}` }
  ];
  if (conv.souAutor && !conv.bloqueio) {
    if (conv.decisao === 'aprovado' && conv.proximoEnsaio) {
      itensMenu.push({ rotulo: '+ Novo tryout', aoEscolher: () => setAbrirTryout(true) });
    }
    if (conv.decisao === 'aprovado') {
      itensMenu.push({
        rotulo: 'Voltar p/ análise',
        aoEscolher: () => decisaoMut.mutate({ decisao: 'pendente', msg: 'Candidato voltou para em análise.' })
      });
    }
    if (conv.decisao === 'recusado') {
      itensMenu.push({
        rotulo: 'Reconsiderar',
        aoEscolher: () => decisaoMut.mutate({ decisao: 'pendente', msg: 'Candidatura reaberta.' })
      });
    } else {
      itensMenu.push({
        rotulo: 'Não selecionar',
        aoEscolher: () => setConfirmacao('recusar'),
        perigo: true
      });
    }
  }
  if (!conv.souAutor && !convite && conv.ativos.length > 0 && !conv.encerrado && conv.decisao !== 'recusado') {
    itensMenu.push({
      rotulo: 'Retirar minha candidatura',
      aoEscolher: () => setConfirmacao('retirar'),
      perigo: true
    });
  }
  if (conv.encerrado === 'eu') {
    itensMenu.push({
      rotulo: 'Reabrir contato',
      aoEscolher: () => { void executar(() => api.post(`/api/conversas/${conv.id}/reabrir`), 'Contato reaberto.'); }
    });
  } else if (!conv.encerrado && conv.decisao !== 'recusado') {
    itensMenu.push({
      rotulo: 'Encerrar contato',
      aoEscolher: () => setConfirmacao('encerrar')
    });
  }
  if (conv.bloqueio === 'eu') {
    itensMenu.push({
      rotulo: 'Desbloquear',
      aoEscolher: () => { void executar(() => api.del(`/api/bloqueios/${conv.outro.id}`), 'Desbloqueado.'); }
    });
  } else {
    itensMenu.push({
      rotulo: 'Bloquear',
      aoEscolher: () => setConfirmacao('bloquear'),
      perigo: true
    });
  }
  itensMenu.push({
    rotulo: 'Denunciar perfil',
    aoEscolher: () => setAlvoDenuncia({ alvoTipo: 'perfil', alvoId: conv.outro.id, rotulo: `Perfil de ${conv.outro.nome}` })
  });

  return (
    <div className={`grid gap-2 ${embutida ? '' : 'pt-2.5'}`}>
      {/* Cabeçalho compacto unificado: voltar (mobile) + pessoa/Banda + menu ⋯ + selo e vagas */}
      <div className="grid gap-2 rounded-xl border border-borda bg-superficie p-2.5">
        <div className="flex items-center gap-2">
          {!embutida && (
            <Link
              to="/conversas"
              aria-label="Voltar às conversas"
              className="btn-tactil grid h-11 w-11 flex-none place-items-center rounded-lg border border-borda bg-fundo text-forte no-underline"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          )}
          <Avatar pessoa={conv.outro} />
          <div className="grid min-w-0 flex-1 gap-0.5">
            {embutida ? (
              <h2 className="truncate text-[1.02rem] font-bold leading-tight text-forte">Conversa com {conv.outro.nome}</h2>
            ) : (
              <h1 tabIndex={-1} data-foco="" className="truncate text-[1.02rem] font-bold leading-tight text-forte">
                <Link to={`/anuncio/${conv.anuncio.id}`} className="text-inherit no-underline">{conv.anuncio.titulo}</Link>
              </h1>
            )}
            {!embutida && (
              <p className="truncate text-[0.8rem] text-suave">{conv.souAutor ? 'Candidato: ' : 'Com '}{conv.outro.nome}</p>
            )}
          </div>
          <MenuAcoes rotulo="Mais ações da conversa" itens={itensMenu} />
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-borda/60 pt-2">
          <SeloCandidatura estado={conv.estadoCandidatura} />
          <p className="min-w-0 flex-1 text-[0.82rem] font-semibold text-texto">{textoVagas}</p>
        </div>
      </div>

      {/* Convite do Estou disponível: ação de recusa visível para quem foi convidado */}
      {podeRecusarConvite && (
        <div className="cartaz grid gap-2 rounded-lg p-3">
          <p className="text-[0.84rem] text-texto">
            {conv.anuncio.titulo} viu seu Estou disponível e já aprovou você para a Vaga. Responda aqui para combinar um ensaio, ou diga que não tem interesse.
          </p>
          <button
            type="button"
            onClick={() => setConfirmacao('sem-interesse')}
            className="btn-tactil min-h-[44px] rounded-lg border-2 border-forte bg-transparent px-3 text-[0.86rem] font-bold text-forte"
          >
            Não tenho interesse
          </button>
        </div>
      )}

      {/* Ação primária única do estado para o Líder */}
      {conv.souAutor && !conv.bloqueio && conv.decisao === 'pendente' && (
        <button
          type="button"
          disabled={decisaoMut.isPending}
          onClick={() => decisaoMut.mutate({ decisao: 'aprovado', msg: `${conv.outro.nome} aprovado! O candidato recebeu um aviso.` })}
          className="btn-tactil min-h-[44px] w-full rounded-xl bg-marca px-3.5 text-[0.88rem] font-bold text-sobre-marca"
        >
          Aprovar candidato
        </button>
      )}

      {conv.souAutor && !conv.bloqueio && conv.decisao === 'aprovado' && !conv.proximoEnsaio && (
        <div className="card-compativel flex items-center justify-between gap-2 rounded-xl px-3 py-2">
          <p className="min-w-0 text-[0.82rem] font-semibold text-forte">Marque um tryout para testar o som juntos.</p>
          <button
            type="button"
            onClick={() => setAbrirTryout(true)}
            className="btn-tactil inline-flex min-h-[44px] flex-none items-center gap-1.5 rounded-lg bg-marca px-3 text-[0.82rem] font-bold text-sobre-marca"
          >
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            Agendar tryout
          </button>
        </div>
      )}

      {/* Faixa compacta de Tryout quando já existe agendado */}
      {conv.proximoEnsaio && (
        <div className="card-compativel grid gap-1.5 rounded-xl px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1.5 text-[0.84rem] font-bold text-forte">
              <CalendarDays className="h-4 w-4 flex-none text-marca-texto" aria-hidden="true" />
              <span className="truncate">
                {formatarDataHora(conv.proximoEnsaio.dataInicio)}
                {conv.proximoEnsaio.instrumentos.length > 0 ? ` · ${conv.proximoEnsaio.instrumentos.join(', ')}` : ''}
              </span>
            </p>
            <span className={`inline-flex flex-none items-center gap-1 rounded-full px-2 py-0.5 text-[0.75rem] font-bold ${
              conv.proximoEnsaio.status === 'confirmado' ? 'bg-ok-tint text-ok'
                : conv.proximoEnsaio.status === 'recusado' ? 'bg-erro-tint text-erro'
                : 'bg-aviso-tint text-aviso'
            }`}>
              {conv.proximoEnsaio.status === 'confirmado'
                ? <><Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />Confirmado</>
                : conv.proximoEnsaio.status === 'recusado'
                  ? <><X className="h-3 w-3" strokeWidth={3} aria-hidden="true" />Não vai</>
                  : <><Clock className="h-3 w-3" strokeWidth={3} aria-hidden="true" />Aguardando</>}
            </span>
          </div>
          {(conv.proximoEnsaio.localTexto || conv.souAutor) && (
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-1 text-[0.78rem] text-suave">
                {conv.proximoEnsaio.localTexto ? (
                  <>
                    <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                    <span className="truncate">{conv.proximoEnsaio.localTexto}</span>
                  </>
                ) : (
                  <span>Tryout agendado</span>
                )}
              </span>
              {conv.souAutor && (
                <Link
                  to="/ensaios"
                  className="-my-2 inline-flex min-h-[44px] flex-none items-center px-1 text-[0.8rem] font-bold text-marca-texto no-underline hover:underline"
                >
                  Ver em Ensaios
                </Link>
              )}
            </div>
          )}
          {!conv.souAutor && conv.proximoEnsaio.meuStatus === 'pendente' && (
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <button
                type="button"
                disabled={presencaMut.isPending}
                onClick={() => presencaMut.mutate({ ensaioId: conv.proximoEnsaio!.id, status: 'confirmado' })}
                className="btn-tactil min-h-[44px] rounded-lg bg-marca px-3 text-[0.8rem] font-bold text-sobre-marca"
              >
                Confirmar presença
              </button>
              <button
                type="button"
                disabled={presencaMut.isPending}
                onClick={() => presencaMut.mutate({ ensaioId: conv.proximoEnsaio!.id, status: 'recusado' })}
                className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.8rem] font-bold text-erro"
              >
                Não vou
              </button>
            </div>
          )}
        </div>
      )}

      {conv.decisao === 'recusado' && (
        <p className="rounded-xl border border-erro/35 bg-erro-tint px-3.5 py-2.5 text-[0.84rem] text-erro">
          {conv.souAutor
            ? `Você marcou ${conv.outro.nome} como não selecionado. Novas mensagens ficam bloqueadas até reconsiderar.`
            : 'A banda seguiu com outro perfil desta vez. Novas mensagens nesta conversa foram encerradas.'}
        </p>
      )}
      {conv.encerrado && (
        <p className="rounded-xl border border-aviso/35 bg-aviso-tint px-3.5 py-2.5 text-[0.84rem] text-aviso">
          {conv.encerrado === 'eu'
            ? 'Você encerrou este contato. Só você pode reabrir.'
            : `${conv.outro.nome} encerrou este contato. Não é possível enviar mensagens.`}
        </p>
      )}
      {conv.bloqueio && (
        <p className="rounded-xl border border-erro/35 bg-erro-tint px-3.5 py-2.5 text-[0.84rem] text-erro">
          {conv.bloqueio === 'eu' ? `Você bloqueou ${conv.outro.nome}.` : 'Não é possível enviar mensagens para esta conta.'}
        </p>
      )}

      <ol aria-label="Mensagens" aria-live="polite" className="mensagens my-1 grid gap-2">
        {conv.eventos.map((e, idx) => {
          if (e.tipo !== 'mensagem') {
            if (e.tipo === 'convite') {
              const q = e.de === eu ? `Você convidou ${conv.outro.nome}` : `${conv.outro.nome} convidou você`;
              return (
                <li key={`ev-${idx}`} className="max-w-[95%] justify-self-center rounded-xl border border-borda bg-alta/70 px-3 py-1.5 text-center text-[0.8rem] text-suave">
                  <Music className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
                  {q} para {juntar(e.instrumentos)} pelo Estou disponível · {tempoRelativo(e.em, Date.now())}
                </li>
              );
            }
            if (e.tipo === 'interesse') {
              const q = e.de === eu ? 'Você se candidatou' : `${conv.outro.nome} se candidatou`;
              return (
                <li key={`ev-${idx}`} className="max-w-[95%] justify-self-center rounded-xl border border-borda bg-alta/70 px-3 py-1.5 text-center text-[0.8rem] text-suave">
                  <Star className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
                  {q} {e.instrumentos.length ? 'para ' + juntar(e.instrumentos) : 'na formação em aberto'}, sem mensagem · {tempoRelativo(e.em, Date.now())}
                </li>
              );
            }
            return (
              <li key={`ev-${idx}`} className="max-w-[95%] justify-self-center rounded-xl border border-borda bg-alta/70 px-3 py-1.5 text-center text-[0.8rem] text-suave">
                ↩ {e.de === eu ? 'Você retirou' : `${conv.outro.nome} retirou`} a candidatura · {tempoRelativo(e.em, Date.now())}
              </li>
            );
          }
          const minha = e.de === eu;
          return (
            <li
              key={`m-${e.id}`}
              className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[0.92rem] ${
                minha
                  ? 'minha justify-self-end rounded-br-sm bg-marca text-sobre-marca'
                  : 'rounded-bl-sm border border-borda bg-superficie text-forte'
              }`}
            >
              <span className="sr-only">{minha ? 'Você: ' : `${conv.outro.nome}: `}</span>
              <span className="whitespace-pre-wrap break-words">{e.texto}</span>
              <span className="mt-1 block text-[0.75rem] opacity-75">
                {tempoRelativo(e.em, Date.now())}
                {!minha && e.id > 0 && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={() => {
                        const mIdx = msgs.findIndex(m => m.id === e.id);
                        const inicio = Math.max(0, mIdx - 5);
                        const aoRedor = msgs.slice(inicio, inicio + 11).filter(m => m.id !== e.id && m.id > 0).slice(0, 10);
                        setAlvoDenuncia({
                          alvoTipo: 'mensagem',
                          alvoId: e.id,
                          rotulo: `Mensagem de ${conv.outro.nome}: “${e.texto.slice(0, 120)}”`,
                          mensagensDeContexto: aoRedor.map(m => ({ id: m.id, texto: m.texto, autor: m.de === eu ? 'Você' : conv.outro.nome }))
                        });
                      }}
                      className="min-h-6 border-0 bg-transparent p-0 text-[0.75rem] text-inherit underline"
                    >
                      Denunciar
                    </button>
                  </>
                )}
              </span>
            </li>
          );
        })}
        {msgs.length === 0 && (
          <li className="max-w-[95%] justify-self-center rounded-xl border border-borda bg-superficie px-3.5 py-2.5 text-center text-[0.84rem] text-suave">
            Nenhuma mensagem ainda. Você pode escrever primeiro ou esperar {conv.outro.nome}.
          </li>
        )}
      </ol>
      <div ref={fimRef} />

      {podeEscrever && (
        <form
          className={`sticky flex items-end gap-2 border-t border-borda bg-nav/95 py-2.5 backdrop-blur ${
            embutida ? 'bottom-0 px-1' : '-mx-4 bottom-[calc(var(--abas)+env(safe-area-inset-bottom))] px-4'
          }`}
          onSubmit={e => {
            e.preventDefault();
            if (!texto.trim() || enviarMut.isPending) return;
            enviarMut.mutate(texto);
          }}
        >
          <textarea
            rows={1}
            maxLength={2000}
            enterKeyHint="send"
            placeholder="Escreva uma mensagem"
            aria-label={`Mensagem para ${conv.outro.nome}`}
            value={texto}
            onChange={e => setTexto(e.target.value)}
            className="h-11 min-h-[44px] flex-1 resize-none rounded-xl border border-borda bg-superficie px-3 py-2.5 text-forte"
          />
          <button
            type="submit"
            disabled={!texto.trim() || enviarMut.isPending}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-45"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>Enviar</span>
          </button>
        </form>
      )}

      {confirmacao === 'recusar' && (
        <FolhaConfirmar
          titulo={`Não selecionar ${conv.outro.nome}?`}
          mensagem="A pessoa recebe um aviso claro e novas mensagens ficam bloqueadas. Você pode reconsiderar depois."
          textoConfirmar="Não selecionar"
          perigo
          aoConfirmar={() => decisaoMut.mutate({ decisao: 'recusado', msg: `${conv.outro.nome} foi avisado que a banda seguiu com outro perfil.` })}
          aoCancelar={() => setConfirmacao(null)}
        />
      )}
      {confirmacao === 'sem-interesse' && (
        <FolhaConfirmar
          titulo="Não tem interesse?"
          mensagem={`A conversa com ${conv.anuncio.titulo} é encerrada e a banda não consegue mais escrever nem convidar você para este anúncio. Só você pode reabrir.`}
          textoConfirmar="Não tenho interesse"
          perigo
          aoConfirmar={() => executar(() => api.post(`/api/conversas/${conv.id}/encerrar`), 'Pronto, a banda sabe que você não tem interesse.')}
          aoCancelar={() => setConfirmacao(null)}
        />
      )}
      {confirmacao === 'encerrar' && (
        <FolhaConfirmar
          titulo="Encerrar contato?"
          mensagem={`Encerrar a conversa com ${conv.outro.nome} sobre ${conv.anuncio.titulo}? Só você poderá reabrir.`}
          textoConfirmar="Encerrar contato"
          perigo
          aoConfirmar={() => executar(() => api.post(`/api/conversas/${conv.id}/encerrar`), 'Contato encerrado.')}
          aoCancelar={() => setConfirmacao(null)}
        />
      )}
      {confirmacao === 'bloquear' && (
        <FolhaConfirmar
          titulo={`Bloquear ${conv.outro.nome}?`}
          mensagem="Esta conta não poderá mais entrar em contato com você em nenhum anúncio."
          textoConfirmar="Bloquear conta"
          perigo
          aoConfirmar={() => executar(() => api.post('/api/bloqueios', { usuarioId: conv.outro.id }), 'Conta bloqueada.')}
          aoCancelar={() => setConfirmacao(null)}
        />
      )}
      {confirmacao === 'retirar' && (
        <FolhaConfirmar
          titulo="Retirar candidatura?"
          mensagem="Você sai da lista de candidatos ativos, mas o histórico da conversa continua."
          textoConfirmar="Retirar candidatura"
          perigo
          aoConfirmar={() => executar(() => api.del(`/api/anuncios/${conv.anuncio.id}/interesse`), 'Candidatura retirada.')}
          aoCancelar={() => setConfirmacao(null)}
        />
      )}
      {alvoDenuncia && <FolhaDenuncia alvo={alvoDenuncia} aoFechar={() => setAlvoDenuncia(null)} />}
      <FolhaAgendarEnsaio
        aberto={abrirTryout}
        aoFechar={() => setAbrirTryout(false)}
        bandaIdInicial={conv.anuncio.id}
        candidatoPreSelecionado={{
          contatoId: conv.id,
          instrumentos: insts.length ? insts : (conv.outro.instrumentos.slice(0, 1).length ? conv.outro.instrumentos.slice(0, 1) : ['Outro'])
        }}
      />
    </div>
  );
}
