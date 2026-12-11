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
  const quem = conv.souAutor ? `Candidatura de ${conv.outro.nome}` : 'Sua candidatura';
  const ultimoNaoMsg = conv.eventos.filter(e => e.tipo !== 'mensagem').at(-1);
  const textoFaixa = conv.ativos.length
    ? (convite
      ? (conv.souAutor ? `Você convidou ${conv.outro.nome} para ${juntar(insts)}` : `A banda convidou você para tocar ${juntar(insts)}`)
      : `${quem}: ${insts.length ? juntar(insts) : 'formação em aberto'}`)
    : ultimoNaoMsg?.tipo === 'retirada' ? `${quem} foi retirada. A conversa continua.`
    : 'Vaga preenchida ou fechada. A conversa continua.';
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

  return (
    <div className="grid gap-2.5">
      {!embutida && (
        <div className="pt-2">
          <Link to="/conversas" className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Conversas</span>
          </Link>
        </div>
      )}

      <div className="flex items-center gap-2.5 rounded-xl border border-borda bg-superficie p-3">
        <Avatar pessoa={conv.outro} />
        <div className="grid min-w-0 flex-1 gap-0.5">
          {embutida ? (
            <h2 className="truncate text-[1.1rem] font-bold leading-tight text-forte">Conversa com {conv.outro.nome}</h2>
          ) : (
            <h1 tabIndex={-1} data-foco="" className="truncate text-[1.1rem] font-bold leading-tight text-forte">
              <Link to={`/anuncio/${conv.anuncio.id}`} className="text-inherit no-underline">{conv.anuncio.titulo}</Link>
            </h1>
          )}
          <p className="truncate text-[0.82rem] text-suave">{conv.souAutor ? 'Candidato: ' : 'Com '}{conv.outro.nome}</p>
        </div>
        <Link to={`/perfil/${conv.outro.id}`} className="btn-tactil flex min-h-[44px] flex-none items-center rounded-lg border border-borda bg-fundo px-3 text-[0.82rem] font-bold text-forte no-underline">
          Ver perfil
        </Link>
      </div>

      {/* Cartão de Tryout integrado na Conversa */}
      {(conv.proximoEnsaio || (conv.souAutor && conv.decisao === 'aprovado')) && (
        <div className="card-compativel grid gap-2 rounded-xl p-3">
          {conv.proximoEnsaio ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">
                  <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                  Tryout agendado
                </span>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.75rem] font-bold ${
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
              <p className="text-[0.88rem] font-bold text-forte">
                {formatarDataHora(conv.proximoEnsaio.dataInicio)}
                {conv.proximoEnsaio.instrumentos.length > 0 ? ` · ${conv.proximoEnsaio.instrumentos.join(', ')}` : ''}
              </p>
              {conv.proximoEnsaio.localTexto && (
                <p className="inline-flex items-center gap-1 text-[0.78rem] text-suave">
                  <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                  {conv.proximoEnsaio.localTexto}
                </p>
              )}
              {!conv.souAutor && conv.proximoEnsaio.meuStatus === 'pendente' ? (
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
              ) : conv.souAutor ? (
                <div className="flex gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setAbrirTryout(true)}
                    className="btn-tactil min-h-[44px] rounded-lg bg-marca px-3 text-[0.78rem] font-bold text-sobre-marca"
                  >
                    + Novo tryout
                  </button>
                  <Link to="/ensaios" className="btn-tactil flex min-h-[44px] items-center rounded-lg border border-borda bg-fundo px-3 text-[0.78rem] font-bold text-forte no-underline">
                    Ver em Ensaios
                  </Link>
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[0.84rem] font-bold text-forte">Candidato aprovado</p>
                <p className="text-[0.76rem] text-suave">Marque um tryout para testar o som juntos.</p>
              </div>
              <button
                type="button"
                onClick={() => setAbrirTryout(true)}
                className="btn-tactil inline-flex min-h-[44px] flex-none items-center gap-1 rounded-lg bg-marca px-3 text-[0.8rem] font-bold text-sobre-marca"
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Agendar tryout
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-1.5 rounded-xl border border-borda bg-superficie px-3.5 py-2.5 text-[0.86rem]">
        <SeloCandidatura estado={conv.estadoCandidatura} />
        <p className="font-semibold text-forte">{textoFaixa}</p>
      </div>

      {podeRecusarConvite && (
        <div className="cartaz grid gap-2.5 rounded-lg p-3.5">
          <p className="text-[0.86rem] text-texto">
            {conv.anuncio.titulo} viu seu Estou disponível e já aprovou você para a Vaga. Responda aqui para combinar um ensaio, ou diga que não tem interesse.
          </p>
          <button
            type="button"
            onClick={() => setConfirmacao('sem-interesse')}
            className="btn-tactil min-h-[44px] rounded-lg border-2 border-forte bg-transparent px-3 text-[0.88rem] font-bold text-forte"
          >
            Não tenho interesse
          </button>
        </div>
      )}

      {conv.souAutor && !conv.bloqueio && (
        <div className="grid grid-cols-2 gap-2">
          {conv.decisao === 'aprovado' ? (
            <button
              type="button"
              onClick={() => decisaoMut.mutate({ decisao: 'pendente', msg: 'Candidato voltou para em análise.' })}
              className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-superficie px-3 text-[0.85rem] font-bold text-forte"
            >
              Voltar p/ análise
            </button>
          ) : (
            <button
              type="button"
              onClick={() => decisaoMut.mutate({ decisao: 'aprovado', msg: `${conv.outro.nome} aprovado! O candidato recebeu um aviso.` })}
              className="btn-tactil min-h-[44px] rounded-xl bg-ok-tint px-3 text-[0.85rem] font-bold text-ok"
            >
              Aprovar candidato
            </button>
          )}
          {conv.decisao === 'recusado' ? (
            <button
              type="button"
              onClick={() => decisaoMut.mutate({ decisao: 'pendente', msg: 'Candidatura reaberta.' })}
              className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-superficie px-3 text-[0.85rem] font-bold text-forte"
            >
              Reconsiderar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmacao('recusar')}
              className="btn-tactil min-h-[44px] rounded-xl bg-erro-tint px-3 text-[0.85rem] font-bold text-erro"
            >
              Não selecionar
            </button>
          )}
        </div>
      )}

      {!conv.souAutor && !convite && conv.ativos.length > 0 && !conv.encerrado && conv.decisao !== 'recusado' && (
        <button
          type="button"
          onClick={() => setConfirmacao('retirar')}
          className="inline-flex min-h-[44px] w-fit items-center text-[0.84rem] font-semibold text-erro underline"
        >
          Retirar minha candidatura
        </button>
      )}

      {conv.decisao === 'recusado' && (
        <p className="rounded-xl border border-erro/35 bg-erro-tint px-3.5 py-2.5 text-[0.86rem] text-erro">
          {conv.souAutor
            ? `Você marcou ${conv.outro.nome} como não selecionado. Novas mensagens ficam bloqueadas até reconsiderar.`
            : 'A banda seguiu com outro perfil desta vez. Novas mensagens nesta conversa foram encerradas.'}
        </p>
      )}
      {conv.encerrado && (
        <p className="rounded-xl border border-aviso/35 bg-aviso-tint px-3.5 py-2.5 text-[0.86rem] text-aviso">
          {conv.encerrado === 'eu'
            ? 'Você encerrou este contato. Só você pode reabrir.'
            : `${conv.outro.nome} encerrou este contato. Não é possível enviar mensagens.`}
        </p>
      )}
      {conv.bloqueio && (
        <p className="rounded-xl border border-erro/35 bg-erro-tint px-3.5 py-2.5 text-[0.86rem] text-erro">
          {conv.bloqueio === 'eu' ? `Você bloqueou ${conv.outro.nome}.` : 'Não é possível enviar mensagens para esta conta.'}
        </p>
      )}

      <details className="text-[0.86rem]">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold text-suave">⋯ Mais ações</summary>
        <div className="flex flex-wrap items-center gap-2 pb-1 pt-2">
          {conv.encerrado === 'eu' ? (
            <button type="button" onClick={() => executar(() => api.post(`/api/conversas/${conv.id}/reabrir`), 'Contato reaberto.')} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte">
              Reabrir contato
            </button>
          ) : !conv.encerrado && conv.decisao !== 'recusado' ? (
            <button type="button" onClick={() => setConfirmacao('encerrar')} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte">
              Encerrar contato
            </button>
          ) : null}

          {conv.bloqueio === 'eu' ? (
            <button type="button" onClick={() => executar(() => api.del(`/api/bloqueios/${conv.outro.id}`), 'Desbloqueado.')} className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.82rem] font-bold text-forte">
              Desbloquear
            </button>
          ) : (
            <button type="button" onClick={() => setConfirmacao('bloquear')} className="btn-tactil min-h-[44px] rounded-lg bg-erro-tint px-3 text-[0.82rem] font-bold text-erro">
              Bloquear
            </button>
          )}

          <button
            type="button"
            onClick={() => setAlvoDenuncia({ alvoTipo: 'perfil', alvoId: conv.outro.id, rotulo: `Perfil de ${conv.outro.nome}` })}
            className="min-h-[44px] px-2 text-[0.82rem] font-semibold text-suave underline"
          >
            Denunciar perfil
          </button>
        </div>
      </details>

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
