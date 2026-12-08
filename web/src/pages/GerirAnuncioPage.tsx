// Gestão de anúncio com updates otimistas para vagas, pausa e triagem de candidatos.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { INSTRUMENTOS } from '@shared/catalogo';
import type { AnuncioDetalhe, CandidatoResumo, DecisaoCandidatura, MeuAnuncio } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { dataCurta, juntar } from '../lib/formato.ts';
import { Avatar } from '../components/Avatar.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { Folha, FolhaConfirmar } from '../components/Folha.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';
import { LinhaSituacao } from './MeusAnunciosPage.tsx';

export function GerirAnuncioPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { avisar } = useAppUi();

  const [novaVaga, setNovaVaga] = useState('');
  const [novoIntInst, setNovoIntInst] = useState('');
  const [novoIntNome, setNovoIntNome] = useState('');
  const [conviteModal, setConviteModal] = useState<{ nome: string; link: string } | null>(null);
  const [recusarAlvo, setRecusarAlvo] = useState<CandidatoResumo | null>(null);

  const meusQuery = useQuery({
    queryKey: qk.meusAnuncios,
    queryFn: () => api.get<MeuAnuncio[]>('/api/meus-anuncios'),
    staleTime: 10_000
  });
  const detQuery = useQuery({
    queryKey: qk.anuncio(id),
    queryFn: () => api.get<AnuncioDetalhe>('/api/anuncios/' + encodeURIComponent(id)),
    staleTime: 10_000
  });
  const candsQuery = useQuery({
    queryKey: qk.interessados(id),
    queryFn: () => api.get<CandidatoResumo[]>(`/api/anuncios/${encodeURIComponent(id)}/interessados`),
    staleTime: 10_000
  });

  const det = detQuery.data;
  const a = meusQuery.data?.find(x => x.id === det?.id);

  // Marca avisos de convite deste anúncio como lidos ao abrir.
  useEffect(() => {
    if (!det?.id) return;
    api.post('/api/avisos/lidos', { anuncioId: det.id })
      .then(() => qc.invalidateQueries({ queryKey: qk.contagens }))
      .catch(() => {});
  }, [det?.id, qc]);

  const recarregarTudo = () => {
    qc.invalidateQueries({ queryKey: qk.meusAnuncios });
    qc.invalidateQueries({ queryKey: qk.anuncio(id) });
    qc.invalidateQueries({ queryKey: qk.interessados(id) });
    qc.invalidateQueries({ queryKey: ['anuncios'] });
  };

  // Update otimista ao fechar/reabrir vaga!
  const vagaMut = useMutation({
    mutationFn: ({ vagaId, aberta }: { vagaId: number; aberta: boolean; instrumento: string; eraUltima: boolean }) =>
      api.patch(`/api/anuncios/${det!.id}/vagas/${vagaId}`, { aberta }),
    onMutate: async ({ vagaId, aberta }) => {
      await qc.cancelQueries({ queryKey: qk.meusAnuncios });
      const prev = qc.getQueryData<MeuAnuncio[]>(qk.meusAnuncios);
      qc.setQueryData<MeuAnuncio[]>(qk.meusAnuncios, old => old?.map(item => {
        if (item.id !== det?.id) return item;
        const novasVagas = item.vagas.map(v => v.id === vagaId ? { ...v, aberta } : v);
        const temAberta = novasVagas.some(v => v.aberta);
        const novoEstado = item.pausado ? 'pausado' : (temAberta ? 'no-mural' : 'sem-vagas');
        return { ...item, vagas: novasVagas, estado: novoEstado, visivel: novoEstado === 'no-mural' };
      }));
      return { prev };
    },
    onSuccess: (_d, { aberta, instrumento, eraUltima }) => {
      avisar(aberta
        ? `${instrumento} reaberta, sem republicar. Candidaturas antigas nessa vaga não voltam e ninguém é avisado.`
        : `${instrumento} fechada. ${eraUltima ? 'Era a última vaga: o anúncio saiu do mural.' : 'O anúncio continua no mural.'} Conversas preservadas.`);
      recarregarTudo();
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.meusAnuncios, ctx.prev);
      avisar(erroDe(e), true);
    }
  });

  // Update otimista ao pausar/retomar anúncio!
  const pausaMut = useMutation({
    mutationFn: (pausado: boolean) => api.post(`/api/anuncios/${det!.id}/pausa`, { pausado }),
    onMutate: async pausado => {
      await qc.cancelQueries({ queryKey: qk.meusAnuncios });
      const prev = qc.getQueryData<MeuAnuncio[]>(qk.meusAnuncios);
      qc.setQueryData<MeuAnuncio[]>(qk.meusAnuncios, old => old?.map(item =>
        item.id === det?.id ? { ...item, pausado, estado: pausado ? 'pausado' : (item.formacaoAberta || item.vagas.some(v => v.aberta) ? 'no-mural' : 'sem-vagas') } : item
      ));
      return { prev };
    },
    onSuccess: (_d, pausado) => {
      avisar(pausado ? 'Anúncio pausado. Vagas e conversas mantidas.' : 'Anúncio retomado. As vagas continuam como estavam.');
      recarregarTudo();
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.meusAnuncios, ctx.prev);
      avisar(erroDe(e), true);
    }
  });

  // Update otimista ao aprovar/recusar/reconsiderar candidato!
  const decisaoMut = useMutation({
    mutationFn: ({ contatoId, decisao }: { contatoId: number; decisao: DecisaoCandidatura; msg: string }) =>
      api.post(`/api/conversas/${contatoId}/decisao`, { decisao }),
    onMutate: async ({ contatoId, decisao }) => {
      await qc.cancelQueries({ queryKey: qk.interessados(id) });
      const prev = qc.getQueryData<CandidatoResumo[]>(qk.interessados(id));
      qc.setQueryData<CandidatoResumo[]>(qk.interessados(id), old => old?.map(c =>
        c.contatoId === contatoId
          ? { ...c, decisao, estadoCandidatura: decisao === 'aprovado' ? 'aprovado' : decisao === 'recusado' ? 'recusado' : (c.ativos.length ? 'pendente' : c.estadoCandidatura) }
          : c
      ));
      return { prev };
    },
    onSuccess: (_d, { contatoId, msg }) => {
      setRecusarAlvo(null);
      avisar(msg);
      qc.invalidateQueries({ queryKey: qk.interessados(id) });
      qc.invalidateQueries({ queryKey: qk.conversa(contatoId) });
      qc.invalidateQueries({ queryKey: qk.conversas });
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.interessados(id), ctx.prev);
      avisar(erroDe(e), true);
    }
  });

  if (meusQuery.isLoading || detQuery.isLoading || candsQuery.isLoading) return <SkeletonPagina />;
  if (!a || !det) {
    return (
      <div className="grid gap-3 pt-4">
        <h1 className="text-[1.9rem] font-extrabold">Não encontrado</h1>
        <p className="text-suave">{erroDe(detQuery.error) || 'Anúncio não encontrado entre os seus.'}</p>
        <Link to="/meus-anuncios" className="font-bold text-acento underline">Voltar</Link>
      </div>
    );
  }

  const interessados = candsQuery.data || [];
  const porVaga = !a.formacaoAberta;
  const candidatosNa = (vagaId: number) => interessados.filter(i => i.decisao !== 'recusado' && i.ativos.some(x => x.vagaId === vagaId));

  const executar = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); avisar(msg); recarregarTudo(); } catch (e) { avisar(erroDe(e), true); }
  };

  return (
    <div className="grid gap-2.5">
      <Link to="/meus-anuncios" className="mt-1.5 inline-flex min-h-11 items-center font-extrabold text-acento no-underline">‹ Meus anúncios</Link>
      <div className="grid justify-items-start gap-1 pb-1">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Meu anúncio</h1>
      </div>

      <div className="grid justify-items-start gap-1 rounded-[10px] border border-borda border-l-[6px] border-l-tinta bg-cartao px-3.5 py-3">
        <p className="font-condensada text-[1.4rem] font-extrabold leading-[1.1]">{a.titulo}</p>
        <p className="text-[0.93rem] text-suave">{a.estilos.join(', ')}</p>
        <LinhaSituacao estado={a.estado} />
      </div>

      {a.removido ? (
        <p className="rounded border-l-4 border-[#8a5a00] bg-[#fff4d6] px-3 py-2.5">
          Este anúncio foi removido pela moderação e não pode voltar ao mural.
        </p>
      ) : a.estado === 'expirado' ? (
        <div className="grid gap-2.5 rounded border-l-4 border-[#8a5a00] bg-[#fff4d6] px-3 py-2.5">
          <p>Saiu do mural porque passou o prazo para confirmar que você ainda procura. As conversas continuam.</p>
          <button type="button" onClick={() => executar(() => api.post(`/api/anuncios/${a.id}/confirmar`), 'Anúncio reativado.')} className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white">
            Reativar anúncio
          </button>
        </div>
      ) : a.confirmar ? (
        <div className="grid gap-2.5 rounded border-l-4 border-[#8a5a00] bg-[#fff4d6] px-3 py-2.5">
          <p>Faz 30 dias desde a última atualização. Ainda procura? Confirme até {dataCurta(a.confirmarAte)} para continuar no mural.</p>
          <button type="button" onClick={() => executar(() => api.post(`/api/anuncios/${a.id}/confirmar`), 'Obrigado! O anúncio continua no mural.')} className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white">
            Ainda procuro
          </button>
        </div>
      ) : null}

      <h2 className="mt-3 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">
        {porVaga ? 'Vagas' : 'Formação'}
      </h2>
      <ul aria-label="Formação e vagas" className="grid grid-cols-2 gap-2">
        {det.integrantes.map(i => (
          <li key={`i-${i.id}`} className="grid min-h-16 content-start gap-0.5 break-words rounded-[10px] bg-casa px-3 py-2.5">
            <span className="text-[1.05rem] font-extrabold">{i.instrumento}</span>
            <span className="text-[0.85rem]">✓ {i.nome}</span>
          </li>
        ))}
        {porVaga ? a.vagas.map(v => {
          const cands = candidatosNa(v.id);
          const abertasCount = a.vagas.filter(x => x.aberta).length;
          return (
            <li
              key={`v-${v.id}`}
              className={`grid min-h-16 content-start gap-1.5 break-words rounded-[10px] px-3 py-2.5 ${
                v.aberta ? 'border-2 border-dashed border-acento bg-white' : 'border-2 border-borda bg-casa text-suave'
              }`}
            >
              <span className={`text-[1.05rem] font-extrabold ${v.aberta ? '' : 'line-through'}`}>{v.instrumento}</span>
              <span className={`text-[0.85rem] ${v.aberta ? 'font-extrabold text-acento' : ''}`}>{v.aberta ? 'Aberta' : 'Preenchida'}</span>
              {v.aberta && (
                <span className="flex flex-wrap items-center gap-1 text-[0.85rem]">
                  {cands.map(c => <Avatar key={c.contatoId} pessoa={c.usuario} tamanho="mini" />)}
                  <span>{cands.length ? `${cands.length} candidato${cands.length > 1 ? 's' : ''}` : 'Nenhum candidato'}</span>
                </span>
              )}
              {!a.removido && (
                <button
                  type="button"
                  aria-label={`${v.aberta ? 'Fechar' : 'Reabrir'} vaga de ${v.instrumento}`}
                  onClick={() => vagaMut.mutate({ vagaId: v.id, aberta: !v.aberta, instrumento: v.instrumento, eraUltima: abertasCount === 1 })}
                  className="btn-tactil mt-1 min-h-11 rounded-lg border-2 border-tinta bg-cartao px-2 font-extrabold text-tinta"
                >
                  {v.aberta ? 'Fechar vaga' : 'Reabrir'}
                </button>
              )}
            </li>
          );
        }) : (
          <li className="grid min-h-16 content-start gap-0.5 break-words rounded-[10px] border-2 border-dashed border-acento bg-white px-3 py-2.5">
            <span className="text-[1.05rem] font-extrabold">Qualquer instrumento</span>
            <span className="text-[0.85rem] font-extrabold text-acento">+ formação em aberto</span>
          </li>
        )}
      </ul>

      {porVaga ? (
        <>
          <p className="text-[0.92rem] text-suave">Feche só a vaga preenchida. Sem vagas abertas o anúncio sai do mural; reabrir devolve sem republicar.</p>
          {!a.removido && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={e => {
                e.preventDefault();
                if (!novaVaga) return avisar('Escolha o instrumento da vaga.', true);
                const inst = novaVaga;
                setNovaVaga('');
                executar(() => api.post(`/api/anuncios/${a.id}/vagas`, { instrumento: inst }), `Vaga de ${inst} adicionada.`);
              }}
            >
              <select
                aria-label="Instrumento da nova vaga"
                value={novaVaga}
                onChange={e => setNovaVaga(e.target.value)}
                className="min-h-[46px] min-w-0 flex-1 rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
              >
                <option value="">Nova vaga…</option>
                {INSTRUMENTOS.map(i => <option key={i} value={i}>{i}</option>)}
              </select>
              <button type="submit" className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta">
                Adicionar
              </button>
            </form>
          )}
        </>
      ) : (
        <p className="text-[0.92rem] text-suave">Formação em aberto não tem vagas para fechar. Pause quando não quiser mais candidaturas.</p>
      )}

      {!a.removido && (
        <div className="mt-2 grid gap-2.5">
          <button
            type="button"
            onClick={() => pausaMut.mutate(!a.pausado)}
            className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
          >
            {a.pausado ? 'Retomar anúncio' : 'Pausar anúncio inteiro'}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <Link to={`/anuncio/${a.id}/editar`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta no-underline">
              Editar textos
            </Link>
            <Link to={`/anuncio/${a.id}`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta no-underline">
              Ver como aparece
            </Link>
          </div>
        </div>
      )}

      {!a.removido && (
        <>
          <h2 className="mt-4 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Formação e convites</h2>
          <p className="text-[0.92rem] text-suave">
            Integrantes não precisam de conta. Com um convite por link, a pessoa aceita na conta dela e você confirma; ela pode retirar o vínculo quando quiser.
          </p>
          <ul className="grid gap-2.5">
            {det.integrantes.map(i => {
              const estadoTxt = {
                'sem-conta': 'Sem conta vinculada',
                convidado: 'Convite enviado',
                aceito: 'Aceitou o convite: confirme o vínculo',
                vinculado: 'Vínculo confirmado'
              }[i.estado || 'sem-conta'];
              return (
                <li key={i.id} className="grid gap-2 rounded-[10px] border border-borda bg-cartao p-3">
                  <p><strong>{i.nome}</strong> · {i.instrumento}</p>
                  <p className="text-[0.93rem] text-suave">{estadoTxt}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {(i.estado === 'sem-conta' || i.estado === 'convidado') && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const { token } = await api.post<{ token: string }>(`/api/anuncios/${a.id}/integrantes/${i.id}/convite`);
                            setConviteModal({ nome: i.nome, link: `${location.origin}/convite/${token}` });
                            recarregarTudo();
                          } catch (ex) { avisar(erroDe(ex), true); }
                        }}
                        className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3.5 font-extrabold text-tinta"
                      >
                        {i.estado === 'convidado' ? 'Gerar novo link' : 'Convidar por link'}
                      </button>
                    )}
                    {i.estado === 'aceito' && (
                      <button
                        type="button"
                        onClick={() => executar(() => api.post(`/api/anuncios/${a.id}/integrantes/${i.id}/confirmar`), 'Vínculo confirmado.')}
                        className="btn-tactil min-h-11 rounded-[10px] bg-acento px-4 font-extrabold text-white"
                      >
                        Confirmar vínculo
                      </button>
                    )}
                    {(i.estado === 'aceito' || i.estado === 'vinculado') && (
                      <button
                        type="button"
                        onClick={() => executar(() => api.del(`/api/vinculos/${i.id}`), 'Vínculo desfeito.')}
                        className="min-h-11 font-bold text-acento underline"
                      >
                        {i.estado === 'aceito' ? 'Recusar' : 'Desfazer vínculo'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => executar(() => api.del(`/api/anuncios/${a.id}/integrantes/${i.id}`), 'Integrante removido da formação.')}
                      className="min-h-11 font-bold text-acento underline"
                    >
                      Remover
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <form
            className="grid gap-2.5 rounded-[10px] border border-borda bg-cartao p-3"
            onSubmit={e => {
              e.preventDefault();
              if (!novoIntInst || !novoIntNome.trim()) return avisar('Informe o instrumento e o nome do integrante.', true);
              const dados = { instrumento: novoIntInst, nome: novoIntNome };
              setNovoIntInst(''); setNovoIntNome('');
              executar(() => api.post(`/api/anuncios/${a.id}/integrantes`, dados), 'Integrante adicionado.');
            }}
          >
            <p className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Adicionar integrante</p>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Instrumento"
                value={novoIntInst}
                onChange={e => setNovoIntInst(e.target.value)}
                className="min-h-[46px] rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
              >
                <option value="">Instrumento</option>
                {INSTRUMENTOS.map(i => <option key={i} value={i}>{i}</option>)}
              </select>
              <input
                type="text"
                placeholder="Nome"
                maxLength={40}
                aria-label="Nome do integrante"
                value={novoIntNome}
                onChange={e => setNovoIntNome(e.target.value)}
                className="min-h-[46px] rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
              />
            </div>
            <button type="submit" className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta">
              Adicionar
            </button>
          </form>
        </>
      )}

      <h2 className="mt-4 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Candidatos</h2>
      <p className="text-[0.92rem] text-suave">
        Só você vê. Aprovar marca o candidato para avançar sem fechar a vaga — dá para aprovar mais de um.
      </p>
      {interessados.length > 0 ? (
        <ul className="grid gap-2.5">
          {interessados.map(i => {
            const insts = porVaga ? i.ativos.map(x => x.instrumento).filter((x): x is string => Boolean(x)) : i.instrumentosOferecidos;
            const sobre = insts.length ? `Instrumento${insts.length > 1 ? 's' : ''}: ${juntar(insts)}` : (porVaga ? 'Sem vaga ativa' : 'Formação em aberto');
            return (
              <li key={i.contatoId} className="grid gap-2 rounded-[10px] border border-borda bg-cartao p-3">
                <Link to={`/perfil/${i.usuario.id}`} className="flex min-h-12 items-center gap-2.5 text-inherit no-underline">
                  <Avatar pessoa={i.usuario} />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <strong>{i.usuario.nome}</strong>
                    <span className="text-[0.9rem] text-suave">{sobre}</span>
                    <SeloCandidatura estado={i.estadoCandidatura} />
                  </span>
                  <span className="flex-none text-[0.9rem] font-extrabold text-acento">Perfil ›</span>
                </Link>
                <div className="grid grid-cols-2 gap-2">
                  {i.decisao === 'aprovado' ? (
                    <button
                      type="button"
                      onClick={() => decisaoMut.mutate({ contatoId: i.contatoId, decisao: 'pendente', msg: `${i.usuario.nome} voltou para em análise.` })}
                      className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta"
                    >
                      Voltar p/ análise
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => decisaoMut.mutate({ contatoId: i.contatoId, decisao: 'aprovado', msg: `${i.usuario.nome} aprovado! O candidato recebeu um aviso.` })}
                      className="btn-tactil min-h-11 rounded-[10px] bg-ok px-3 font-extrabold text-white"
                    >
                      Aprovar
                    </button>
                  )}
                  {i.decisao === 'recusado' ? (
                    <button
                      type="button"
                      onClick={() => decisaoMut.mutate({ contatoId: i.contatoId, decisao: 'pendente', msg: `Candidatura de ${i.usuario.nome} reaberta.` })}
                      className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-3 font-extrabold text-tinta"
                    >
                      Reconsiderar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRecusarAlvo(i)}
                      className="btn-tactil min-h-11 rounded-[10px] border-2 border-acento bg-cartao px-3 font-extrabold text-acento"
                    >
                      Não selecionar
                    </button>
                  )}
                </div>
                <Link to={`/conversa/${i.contatoId}`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
                  Abrir conversa
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="my-2 text-suave">Ninguém se candidatou ainda.</p>
      )}

      {conviteModal && (
        <Folha titulo={`Convite para ${conviteModal.nome}`} compacta aoFechar={() => setConviteModal(null)}>
          <div className="grid gap-2.5">
            <p>Envie este link só para essa pessoa. Ele vale uma vez; gerar outro invalida este.</p>
            <input
              type="text"
              readOnly
              value={conviteModal.link}
              aria-label="Link do convite"
              onFocus={e => e.currentTarget.select()}
              className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
            />
            {typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={() => navigator.share({ title: 'Convite', url: conviteModal.link }).catch(() => {})}
                className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white"
              >
                Compartilhar
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                try { await navigator.clipboard.writeText(conviteModal.link); avisar('Link copiado.'); }
                catch { avisar('Selecione e copie o link.'); }
              }}
              className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
            >
              Copiar link
            </button>
          </div>
        </Folha>
      )}

      {recusarAlvo && (
        <FolhaConfirmar
          titulo={`Não selecionar ${recusarAlvo.usuario.nome}?`}
          mensagem="A pessoa recebe um aviso claro e novas mensagens nesta conversa ficam bloqueadas. Você pode reconsiderar depois."
          textoConfirmar="Não selecionar"
          perigo
          carregando={decisaoMut.isPending}
          aoConfirmar={() => decisaoMut.mutate({
            contatoId: recusarAlvo.contatoId,
            decisao: 'recusado',
            msg: `${recusarAlvo.usuario.nome} foi avisado que a banda seguiu com outro perfil.`
          })}
          aoCancelar={() => setRecusarAlvo(null)}
        />
      )}
    </div>
  );
}
