// Conversa aberta: envio otimista instantâneo, triagem inline, rolagem automática e sincronização a cada 5s.
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ConversaDetalhe, DecisaoCandidatura } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { juntar, tempo } from '../lib/formato.ts';
import { Avatar } from '../components/Avatar.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { FolhaDenuncia, type AlvoDenuncia } from '../components/FolhaDenuncia.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

type Confirmacao = null | 'recusar' | 'encerrar' | 'bloquear' | 'retirar';

export function ConversaPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar } = useAppUi();
  const [texto, setTexto] = useState('');
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [alvoDenuncia, setAlvoDenuncia] = useState<AlvoDenuncia | null>(null);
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

  // Marca lida e rola para o fim ao abrir ou quando chegam novas mensagens.
  useEffect(() => {
    if (!conv) return;
    const total = msgs.length;
    if (total > 0 && total !== ultimoTotalMsgs.current) {
      ultimoTotalMsgs.current = total;
      requestAnimationFrame(() => fimRef.current?.scrollIntoView({ behavior: 'instant' as ScrollBehavior }));
    }
    api.post(`/api/conversas/${conv.id}/lida`, {})
      .then(() => {
        qc.invalidateQueries({ queryKey: qk.contagens });
        qc.invalidateQueries({ queryKey: qk.conversas });
      })
      .catch(() => {});
  }, [conv?.id, msgs.length, qc]);

  // Envio otimista: a mensagem aparece imediatamente na tela!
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
      requestAnimationFrame(() => fimRef.current?.scrollIntoView({ behavior: 'smooth' }));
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

  // Decisão otimista da banda (aprovar / recusar / reconsiderar)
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

  if (convQuery.isLoading) return <SkeletonPagina />;
  if (convQuery.error || !conv) {
    return (
      <div className="grid gap-3 pt-4">
        <h1 className="text-[1.9rem] font-extrabold">Não encontrado</h1>
        <p className="text-suave">{erroDe(convQuery.error)}</p>
        <Link to="/conversas" className="font-bold text-acento underline">Voltar às conversas</Link>
      </div>
    );
  }

  const insts = conv.porVaga ? conv.ativos.filter((x): x is string => Boolean(x)) : conv.instrumentosOferecidos;
  const quem = conv.souAutor ? `Candidatura de ${conv.outro.nome}` : 'Sua candidatura';
  const ultimoNaoMsg = conv.eventos.filter(e => e.tipo !== 'mensagem').at(-1);
  const textoFaixa = conv.ativos.length
    ? `${quem}: ${insts.length ? juntar(insts) : 'formação em aberto'}`
    : ultimoNaoMsg?.tipo === 'retirada' ? `${quem} foi retirada. A conversa continua.`
    : 'Vaga preenchida ou fechada. A conversa continua.';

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
    <div className="grid gap-2">
      <Link to="/conversas" className="mt-1.5 inline-flex min-h-11 items-center font-extrabold text-acento no-underline">‹ Conversas</Link>

      <div className="flex items-center gap-2.5 pb-1">
        <Avatar pessoa={conv.outro} />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-extrabold leading-[1.1]">
            <Link to={`/anuncio/${conv.anuncio.id}`} className="text-inherit no-underline">{conv.anuncio.titulo}</Link>
          </h1>
          <p className="text-[0.9rem] text-suave">{conv.souAutor ? 'Candidato: ' : 'Com '}{conv.outro.nome}</p>
        </div>
        <Link to={`/perfil/${conv.outro.id}`} className="btn-tactil flex min-h-11 flex-none items-center rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta no-underline">
          Ver perfil
        </Link>
      </div>

      <div className="grid gap-1.5 rounded-lg bg-fita px-3 py-2 font-bold text-tinta">
        <SeloCandidatura estado={conv.estadoCandidatura} />
        <p>{textoFaixa}</p>
      </div>

      {conv.souAutor && !conv.bloqueio && (
        <div className="grid grid-cols-2 gap-2">
          {conv.decisao === 'aprovado' ? (
            <button
              type="button"
              onClick={() => decisaoMut.mutate({ decisao: 'pendente', msg: 'Candidato voltou para em análise.' })}
              className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta"
            >
              Voltar p/ análise
            </button>
          ) : (
            <button
              type="button"
              onClick={() => decisaoMut.mutate({ decisao: 'aprovado', msg: `${conv.outro.nome} aprovado! O candidato recebeu um aviso.` })}
              className="btn-tactil min-h-11 rounded-[10px] bg-ok px-3 font-extrabold text-white"
            >
              Aprovar candidato
            </button>
          )}
          {conv.decisao === 'recusado' ? (
            <button
              type="button"
              onClick={() => decisaoMut.mutate({ decisao: 'pendente', msg: 'Candidatura reaberta.' })}
              className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta"
            >
              Reconsiderar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmacao('recusar')}
              className="btn-tactil min-h-11 rounded-[10px] border-2 border-acento bg-cartao px-3 font-extrabold text-acento"
            >
              Não selecionar
            </button>
          )}
        </div>
      )}

      {!conv.souAutor && conv.ativos.length > 0 && !conv.encerrado && conv.decisao !== 'recusado' && (
        <button
          type="button"
          onClick={() => setConfirmacao('retirar')}
          className="inline-flex min-h-11 w-fit items-center font-bold text-acento underline"
        >
          Retirar minha candidatura
        </button>
      )}

      {conv.decisao === 'recusado' && (
        <p className="rounded border-l-4 border-[#8a5a00] bg-[#fff4d6] px-3 py-2.5">
          {conv.souAutor
            ? `Você marcou ${conv.outro.nome} como não selecionado. Novas mensagens ficam bloqueadas até reconsiderar.`
            : 'A banda seguiu com outro perfil desta vez. Novas mensagens nesta conversa foram encerradas.'}
        </p>
      )}
      {conv.encerrado && (
        <p className="rounded border-l-4 border-[#8a5a00] bg-[#fff4d6] px-3 py-2.5">
          {conv.encerrado === 'eu'
            ? 'Você encerrou este contato. Só você pode reabrir.'
            : `${conv.outro.nome} encerrou este contato. Não é possível enviar mensagens.`}
        </p>
      )}
      {conv.bloqueio && (
        <p className="rounded border-l-4 border-[#8a5a00] bg-[#fff4d6] px-3 py-2.5">
          {conv.bloqueio === 'eu' ? `Você bloqueou ${conv.outro.nome}.` : 'Não é possível enviar mensagens para esta conta.'}
        </p>
      )}

      <details>
        <summary className="flex min-h-11 cursor-pointer items-center font-bold">⋯ Mais ações</summary>
        <div className="flex flex-wrap items-center gap-2 pb-1.5">
          {conv.encerrado === 'eu' ? (
            <button type="button" onClick={() => executar(() => api.post(`/api/conversas/${conv.id}/reabrir`), 'Contato reaberto.')} className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3.5 font-extrabold text-tinta">
              Reabrir contato
            </button>
          ) : !conv.encerrado && conv.decisao !== 'recusado' ? (
            <button type="button" onClick={() => setConfirmacao('encerrar')} className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3.5 font-extrabold text-tinta">
              Encerrar contato
            </button>
          ) : null}

          {conv.bloqueio === 'eu' ? (
            <button type="button" onClick={() => executar(() => api.del(`/api/bloqueios/${conv.outro.id}`), 'Desbloqueado.')} className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3.5 font-extrabold text-tinta">
              Desbloquear
            </button>
          ) : (
            <button type="button" onClick={() => setConfirmacao('bloquear')} className="btn-tactil min-h-11 rounded-[10px] border-2 border-acento bg-cartao px-3.5 font-extrabold text-acento">
              Bloquear
            </button>
          )}

          <button
            type="button"
            onClick={() => setAlvoDenuncia({ alvoTipo: 'perfil', alvoId: conv.outro.id, rotulo: `Perfil de ${conv.outro.nome}` })}
            className="min-h-11 font-bold text-acento underline"
          >
            Denunciar perfil
          </button>
        </div>
      </details>

      <ol aria-label="Mensagens" aria-live="polite" className="mensagens my-2 grid gap-2">
        {conv.eventos.map((e, idx) => {
          if (e.tipo !== 'mensagem') {
            if (e.tipo === 'interesse') {
              const q = e.de === eu ? 'Você se candidatou' : `${conv.outro.nome} se candidatou`;
              return (
                <li key={`ev-${idx}`} className="max-w-[95%] justify-self-center rounded-[14px] border border-[#ead9a6] bg-[#fff6dc] px-3 py-2 text-center text-[0.9rem]">
                  ★ {q} {e.instrumentos.length ? 'para ' + juntar(e.instrumentos) : 'na formação em aberto'}, sem mensagem · {tempo(e.em)}
                </li>
              );
            }
            return (
              <li key={`ev-${idx}`} className="max-w-[95%] justify-self-center rounded-[14px] border border-[#ead9a6] bg-[#fff6dc] px-3 py-2 text-center text-[0.9rem]">
                ↩ {e.de === eu ? 'Você retirou' : `${conv.outro.nome} retirou`} a candidatura · {tempo(e.em)}
              </li>
            );
          }
          const minha = e.de === eu;
          return (
            <li
              key={`m-${e.id}`}
              className={`max-w-[82%] rounded-[14px] border px-3 py-2 ${
                minha ? 'minha justify-self-end border-tinta bg-tinta text-papel' : 'border-borda bg-cartao'
              }`}
            >
              <span className="sr-only">{minha ? 'Você: ' : `${conv.outro.nome}: `}</span>
              <span className="whitespace-pre-wrap break-words">{e.texto}</span>
              <span className="mt-0.5 block text-[0.74rem] opacity-80">
                {tempo(e.em)}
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
                      className="min-h-8 border-0 bg-transparent p-0 text-[0.78rem] text-inherit underline opacity-85"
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
          <li className="max-w-[95%] justify-self-center rounded-[14px] border border-[#ead9a6] bg-[#fff6dc] px-3 py-2 text-center text-[0.9rem]">
            Nenhuma mensagem ainda. Você pode escrever primeiro ou esperar {conv.outro.nome}.
          </li>
        )}
      </ol>
      <div ref={fimRef} />

      {podeEscrever && (
        <form
          className="sticky bottom-[calc(var(--abas)+env(safe-area-inset-bottom))] flex items-end gap-2 bg-papel py-2"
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
            className="h-12 min-h-12 flex-1 resize-none rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2.5"
          />
          <button
            type="submit"
            disabled={!texto.trim() || enviarMut.isPending}
            className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white disabled:bg-[#c9bfb0] disabled:text-[#3a3a3a]"
          >
            Enviar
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
    </div>
  );
}
