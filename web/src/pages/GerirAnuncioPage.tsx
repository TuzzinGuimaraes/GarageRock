// Gestão de anúncio em abas limpas (Candidatos · Vagas · Repertório · Banda) com updates otimistas e switches táteis.
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Link2, MapPin, Pencil, Plus, UserPlus, Users } from 'lucide-react';
import { INSTRUMENTOS, NIVEL_QUALQUER, type NivelVaga } from '@shared/catalogo';
import type { AnuncioDetalhe, CandidatoResumo, DecisaoCandidatura, MeuAnuncio, MusicoDisponivel, RespostaTransferirLideranca, VagaGestao } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { useSessao } from '../lib/sessao.ts';
import { juntar } from '../lib/formato.ts';
import { formatarDataCurta } from '@shared/tempo';
import { Avatar } from '../components/Avatar.tsx';
import { Capa } from '../components/Capa.tsx';
import { IconeInstrumento } from '../components/IconeInstrumento.tsx';
import { SeletorNivel } from '../components/SeletorNivel.tsx';
import { ChipsDisponibilidade } from '../components/SeletorDisponibilidade.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { FolhaAgendarEnsaio } from '../components/FolhaAgendarEnsaio.tsx';
import { SecaoRepertorioBanda } from '../components/SecaoRepertorioBanda.tsx';
import { MenuAcoes, type ItemMenu } from '../components/MenuAcoes.tsx';
import { Folha, FolhaConfirmar } from '../components/Folha.tsx';
import { SkeletonLista, SkeletonPagina } from '../components/Skeleton.tsx';
import { EstadoErro, EstadoVazio } from '../components/Estados.tsx';
import { useDesktop } from '../lib/desktop.ts';
import { Conversa } from './ConversaPage.tsx';
import { LinhaSituacao } from './MeusAnunciosPage.tsx';

type AbaGestao = 'candidatos' | 'vagas' | 'repertorio' | 'banda';

function BarraAbasGestao<T extends string>({
  rotuloAria,
  abas,
  ativa,
  aoMudar,
  colunas
}: {
  rotuloAria: string;
  abas: readonly (readonly [T, string])[];
  ativa: T;
  aoMudar: (nova: T) => void;
  colunas: string;
}) {
  return (
    <div role="tablist" aria-label={rotuloAria} className={`grid gap-1 rounded-xl bg-alta p-1 ${colunas}`}>
      {abas.map(([idAba, rotulo]) => {
        const selecionada = ativa === idAba;
        return (
          <button
            key={idAba}
            type="button"
            role="tab"
            aria-selected={selecionada}
            onClick={() => aoMudar(idAba)}
            className={`btn-tactil min-h-[44px] rounded-lg px-2 text-[0.82rem] font-bold ${
              selecionada ? 'bg-superficie text-forte shadow-sm' : 'text-suave'
            }`}
          >
            {rotulo}
          </button>
        );
      })}
    </div>
  );
}

export function GerirAnuncioPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const { usuario } = useSessao();
  const ehMenor = usuario?.faixaEtaria === 'menor';

  const [params, setParams] = useSearchParams();
  const desktop = useDesktop();
  const abaUrl = params.get('aba');
  const aba: AbaGestao = ehMenor
    ? (abaUrl === 'repertorio' ? 'repertorio' : 'banda')
    : (abaUrl === 'vagas' || abaUrl === 'repertorio' || abaUrl === 'banda' ? abaUrl : 'candidatos');
  const candidatoUrl = params.get('candidato') || '';
  const setAba = (nova: AbaGestao) => {
    const padrao: AbaGestao = ehMenor ? 'banda' : 'candidatos';
    setParams(nova === padrao ? {} : { aba: nova });
  };
  const [abrirNovaVaga, setAbrirNovaVaga] = useState(false);
  const [nivelNovaVaga, setNivelNovaVaga] = useState<NivelVaga>(NIVEL_QUALQUER);
  const [nivelDaVaga, setNivelDaVaga] = useState<VagaGestao | null>(null);
  const [abrirNovoInt, setAbrirNovoInt] = useState(false);
  const [novoIntInst, setNovoIntInst] = useState('');
  const [novoIntNome, setNovoIntNome] = useState('');
  const [conviteModal, setConviteModal] = useState<{ nome: string; link: string; daBanda?: boolean } | null>(null);
  const [recusarAlvo, setRecusarAlvo] = useState<CandidatoResumo | null>(null);
  const [transferirAlvo, setTransferirAlvo] = useState<{ usuarioId: number; nome: string } | null>(null);
  const [tryoutAlvo, setTryoutAlvo] = useState<{ contatoId: number; instrumentos: string[] } | null>(null);
  const [abrirEnsaioBanda, setAbrirEnsaioBanda] = useState(false);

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
  const det = detQuery.data;
  const a = meusQuery.data?.find(x => x.id === det?.id);
  const souLider = a?.meuPapel !== 'integrante';

  const candsQuery = useQuery({
    queryKey: qk.interessados(id),
    queryFn: () => api.get<CandidatoResumo[]>(`/api/anuncios/${encodeURIComponent(id)}/interessados`),
    enabled: Boolean(det && souLider && !ehMenor),
    staleTime: 10_000
  });

  useEffect(() => {
    if (!det?.id) return;
    api.post('/api/avisos/lidos', { anuncioId: det.id })
      .then(() => qc.invalidateQueries({ queryKey: qk.contagens }))
      .catch(() => {});
  }, [det?.id, qc]);

  const recarregarTudo = () => {
    qc.invalidateQueries({ queryKey: qk.meusAnuncios });
    qc.invalidateQueries({ queryKey: qk.anuncio(id) });
    if (!ehMenor) qc.invalidateQueries({ queryKey: qk.interessados(id) });
    qc.invalidateQueries({ queryKey: ['anuncios'] });
  };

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
        ? `${instrumento} reaberta sem republicar.`
        : `${instrumento} fechada. ${eraUltima ? 'Sem vagas abertas, o anúncio saiu do mural.' : 'O anúncio continua no mural.'}`);
      recarregarTudo();
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.meusAnuncios, ctx.prev);
      avisar(erroDe(e), true);
    }
  });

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
      avisar(pausado ? 'Anúncio pausado. Vagas e conversas mantidas.' : 'Anúncio de volta ao mural.');
      recarregarTudo();
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.meusAnuncios, ctx.prev);
      avisar(erroDe(e), true);
    }
  });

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

  const transferirMut = useMutation({
    mutationFn: (novoLiderId: number) =>
      api.post<RespostaTransferirLideranca>(`/api/anuncios/${det!.id}/transferir-lideranca`, { novoLiderId }),
    onSuccess: res => {
      setTransferirAlvo(null);
      avisar(`Liderança transferida para ${res.novoLider.nome}. Agora você é integrante.`);
      qc.invalidateQueries({ queryKey: qk.meusAnuncios });
      qc.invalidateQueries({ queryKey: qk.anuncio(id) });
      qc.invalidateQueries({ queryKey: qk.interessados(id) });
      qc.invalidateQueries({ queryKey: qk.conversas });
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
      qc.invalidateQueries({ queryKey: ['anuncios'] });
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (meusQuery.isLoading || detQuery.isLoading || (!ehMenor && souLider && candsQuery.isLoading)) return <SkeletonPagina />;
  if (!a || !det) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Não encontrado</h1>
        <p className="text-suave">{erroDe(detQuery.error) || 'Banda não encontrada entre as suas.'}</p>
        <Link to="/meus-anuncios" className="font-semibold text-marca-texto underline">Voltar</Link>
      </div>
    );
  }

  if (!souLider) {
    const abaIntegrante: 'banda' | 'repertorio' = abaUrl === 'repertorio' ? 'repertorio' : 'banda';
    const setAbaIntegrante = (nova: 'banda' | 'repertorio') => setParams(nova === 'banda' ? {} : { aba: nova });

    return (
      <div className="grid gap-4 pb-6">
        <div className="pt-2">
          <Link to="/meus-anuncios" className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Bandas</span>
          </Link>
        </div>

        <section className="grid gap-2 rounded-2xl border border-borda bg-superficie p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 tabIndex={-1} data-foco="" className="text-[1.35rem] font-bold leading-tight text-forte">{a.titulo}</h1>
            <span className="rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-suave">Integrante</span>
          </div>
          <p className="text-[0.84rem] text-suave">{a.estilos.join(' · ')} · Líder: {det.autor.nome}</p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAbrirEnsaioBanda(true)}
              className="btn-tactil inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-marca px-3 text-[0.86rem] font-bold text-sobre-marca"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <span>Agendar ensaio</span>
            </button>
            <Link
              to="/ensaios"
              className="btn-tactil inline-flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-fundo px-3.5 text-[0.86rem] font-bold text-forte no-underline"
            >
              Ver ensaios
            </Link>
          </div>
        </section>

        <BarraAbasGestao
          rotuloAria="Seções da banda"
          abas={[['banda', 'Banda'], ['repertorio', 'Repertório']] as const}
          ativa={abaIntegrante}
          aoMudar={setAbaIntegrante}
          colunas="grid-cols-2"
        />

        {abaIntegrante === 'repertorio' ? (
          <SecaoRepertorioBanda bandaId={a.id} />
        ) : (
          <section className="grid gap-2">
            <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Integrantes ({det.integrantes.length + 1})</h2>
            <ul className="grid gap-2">
              <li className="flex items-center justify-between rounded-xl border border-borda bg-superficie px-3.5 py-3">
                <span className="font-bold text-forte">{det.autor.nome}</span>
                <span className="rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">Líder</span>
              </li>
              {det.integrantes.map(i => (
                <li key={i.id} className="flex items-center justify-between rounded-xl border border-borda bg-superficie px-3.5 py-3">
                  <div>
                    <div className="font-bold text-forte">{i.nome}</div>
                    <div className="text-[0.78rem] text-suave">{i.instrumento}</div>
                  </div>
                  <span className="rounded-full bg-alta px-2.5 py-0.5 text-[0.75rem] font-bold text-suave">Integrante</span>
                </li>
              ))}
            </ul>
            <p className="text-[0.78rem] text-suave">
              Como integrante, você pode agendar ensaios, editar anotações e cuidar do repertório. Vagas e configurações são geridas pelo líder.
            </p>
          </section>
        )}

        <FolhaAgendarEnsaio aberto={abrirEnsaioBanda} aoFechar={() => setAbrirEnsaioBanda(false)} bandaIdInicial={a.id} />
      </div>
    );
  }

  const interessados = candsQuery.data || [];
  // No desktop a Conversa do Candidato escolhido (ou do primeiro) abre ao lado da lista.
  const selecionadoId = desktop
    ? (interessados.find(i => String(i.contatoId) === candidatoUrl) || interessados[0])?.contatoId
    : undefined;
  const porVaga = !a.formacaoAberta;
  const abertasCount = a.vagas.filter(x => x.aberta).length;
  const candidatosNa = (vagaId: number) => interessados.filter(i => i.decisao !== 'recusado' && i.ativos.some(x => x.vagaId === vagaId));
  // Vaga escolhida na URL; no desktop a primeira Vaga aberta já abre ao lado, com os músicos disponíveis.
  const vagasAbertas = a.removido ? [] : a.vagas.filter(v => v.aberta);
  const vagaSelecionada = vagasAbertas.find(v => String(v.id) === params.get('vaga')) || (desktop ? vagasAbertas[0] : undefined);
  const escolherVaga = (vagaId: number | null) => setParams(vagaId ? { aba: 'vagas', vaga: String(vagaId) } : { aba: 'vagas' });

  const executar = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); avisar(msg); recarregarTudo(); } catch (e) { avisar(erroDe(e), true); }
  };

  return (
    <div className="grid gap-4 pb-6">
      <div className="pt-2">
        <Link to="/meus-anuncios" className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Bandas</span>
        </Link>
      </div>

      {/* Cabeçalho compacto do anúncio */}
      <section className="cartaz flex items-center gap-3.5 rounded-lg p-4">
        <Capa nome={a.titulo} estilos={a.estilos} tamanho="grande" />
        <div className="grid min-w-0 flex-1 gap-2">
          <h1 tabIndex={-1} data-foco="" className="text-[1.5rem] font-semibold leading-tight text-forte">
            {a.titulo}
          </h1>
          <p className="text-[0.86rem] text-suave">{a.estilos.join(' · ')}</p>
          <LinhaSituacao estado={a.estado} compacto />
        </div>
        {!a.removido && (
          <MenuAcoes
            rotulo="Ações da banda"
            itens={[
              { rotulo: 'Editar textos', para: `/anuncio/${a.id}/editar` },
              ...(!ehMenor ? [
                { rotulo: 'Ver no mural', para: `/anuncio/${a.id}` },
                {
                  rotulo: a.pausado ? 'Retomar anúncio no mural' : 'Pausar anúncio inteiro',
                  aoEscolher: () => pausaMut.mutate(!a.pausado),
                  perigo: !a.pausado
                }
              ] : [])
            ]}
          />
        )}
      </section>

      {/* Alertas de status (moderação / 30 dias / expirado) */}
      {a.removido ? (
        <p className="rounded-xl border border-erro/40 bg-erro-tint px-3.5 py-3 text-[0.88rem] text-erro">
          Este anúncio foi removido pela moderação e não pode voltar ao mural.
        </p>
      ) : a.estado === 'expirado' ? (
        <div className="grid gap-2.5 rounded-xl border border-aviso/40 bg-aviso-tint p-3.5">
          <p className="text-[0.88rem] text-forte">Saiu do mural porque passou o prazo de confirmação. As conversas continuam.</p>
          <button type="button" onClick={() => executar(() => api.post(`/api/anuncios/${a.id}/confirmar`), 'Anúncio reativado.')} className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca">
            Reativar anúncio
          </button>
        </div>
      ) : a.confirmar ? (
        <div className="grid gap-2.5 rounded-xl border border-aviso/40 bg-aviso-tint p-3.5">
          <p className="text-[0.88rem] text-forte">Faz 30 dias desde a última atualização. Confirme até {formatarDataCurta(a.confirmarAte)} para continuar no mural.</p>
          <button type="button" onClick={() => executar(() => api.post(`/api/anuncios/${a.id}/confirmar`), 'Obrigado! O anúncio continua no mural.')} className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca">
            Ainda procuro
          </button>
        </div>
      ) : null}

      {/* Abas internas: 4 para 18+ (Candidatos · Vagas · Repertório · Banda) e 2 para -18 (Banda · Repertório) */}
      <BarraAbasGestao
        rotuloAria={ehMenor ? 'Seções da banda' : 'Seções do anúncio'}
        abas={ehMenor
          ? ([['banda', 'Banda'], ['repertorio', 'Repertório']] as const)
          : ([
              ['candidatos', `Candidatos (${interessados.length})`],
              ['vagas', porVaga ? `Vagas (${abertasCount})` : 'Vagas'],
              ['repertorio', 'Repertório'],
              ['banda', 'Banda']
            ] as const)}
        ativa={aba}
        aoMudar={setAba}
        colunas={ehMenor ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}
      />

      {/* ABA 1: CANDIDATOS */}
      {!ehMenor && aba === 'candidatos' && (
        <section className={`grid gap-3 ${desktop ? 'items-start lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)] lg:gap-5' : ''}`}>
         <div className="grid gap-3">
          <p className="text-[0.82rem] text-suave">
            Aprovar marca o candidato para avançar sem fechar a vaga — dá para aprovar mais de um.
          </p>

          {interessados.length > 0 ? (
            <ul className="grid gap-2.5">
              {interessados.map(i => {
                const insts = porVaga ? i.ativos.map(x => x.instrumento).filter((x): x is string => Boolean(x)) : i.instrumentosOferecidos;
                const sobre = insts.length ? juntar(insts) : (porVaga ? 'Sem vaga ativa' : 'Formação em aberto');
                return (
                  <li
                    key={i.contatoId}
                    aria-current={desktop && i.contatoId === selecionadoId ? 'true' : undefined}
                    className={`cartaz grid gap-3 rounded-lg p-3.5 ${desktop && i.contatoId === selecionadoId ? 'outline outline-2 outline-offset-2 outline-marca' : ''}`}
                  >
                    <Link to={`/perfil/${i.usuario.id}`} className="flex min-h-[44px] items-start justify-between gap-2.5 text-inherit no-underline">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Avatar pessoa={i.usuario} />
                        <span className="grid min-w-0">
                          <strong className="truncate text-[0.95rem] text-forte">{i.usuario.nome}</strong>
                          <span className="truncate text-[0.82rem] font-semibold text-marca-texto">{sobre}{i.origem === 'convite' ? ' · convidado pela banda' : ''}</span>
                        </span>
                      </span>
                      {i.decisao === 'pendente' && i.estadoCandidatura === 'pendente'
                        ? <span className="selo-estado text-marca-texto">Aguardando você</span>
                        : <SeloCandidatura estado={i.estadoCandidatura} />}
                    </Link>

                    <AcoesCandidato
                      candidato={i}
                      desktop={desktop}
                      aprovar={() => decisaoMut.mutate({ contatoId: i.contatoId, decisao: 'aprovado', msg: `${i.usuario.nome} aprovado! O candidato recebeu um aviso.` })}
                      desfazer={() => decisaoMut.mutate({ contatoId: i.contatoId, decisao: 'pendente', msg: `${i.usuario.nome} voltou para em análise.` })}
                      reabrir={() => decisaoMut.mutate({ contatoId: i.contatoId, decisao: 'pendente', msg: `Candidatura de ${i.usuario.nome} reaberta.` })}
                      recusar={() => setRecusarAlvo(i)}
                      agendarTryout={() => setTryoutAlvo({
                        contatoId: i.contatoId,
                        instrumentos: insts.length ? insts : (i.usuario.instrumentos.slice(0, 1).length ? i.usuario.instrumentos.slice(0, 1) : ['Outro'])
                      })}
                      efetivar={() => executar(
                        () => api.post(`/api/anuncios/${a.id}/efetivar/${i.contatoId}`),
                        `${i.usuario.nome} entrou como integrante da banda!`
                      )}
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="rounded-xl border border-borda bg-superficie p-6 text-center">
              <p className="font-bold text-forte">Nenhum candidato ainda</p>
              <p className="mt-1 text-[0.84rem] text-suave">Quando alguém se candidatar pelo mural, vai aparecer aqui. Na aba Vagas você vê quem está disponível e pode convidar.</p>
            </div>
          )}
         </div>
         {desktop && selecionadoId !== undefined && (
           <div className="max-h-[calc(100dvh-48px)] overflow-y-auto rounded-2xl border border-borda bg-fundo p-3 lg:sticky lg:top-4">
             <Conversa key={selecionadoId} id={String(selecionadoId)} embutida />
           </div>
         )}
        </section>
      )}

      {/* ABA 2: VAGAS (com switches táteis!) e, em cada Vaga aberta, os músicos com Estou disponível */}
      {!ehMenor && aba === 'vagas' && (
        <section className={`grid gap-3 ${desktop && vagaSelecionada ? 'items-start lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)] lg:gap-5' : ''}`}>
         <div className="grid gap-3">
          {porVaga ? (
            <>
              <p className="text-[0.82rem] text-suave">
                Desligue a vaga preenchida. Sem vagas abertas o anúncio sai do mural; religar devolve sem republicar.
              </p>
              <ul className="grid gap-2">
                {a.vagas.map(v => {
                  const cands = candidatosNa(v.id);
                  const selecionada = vagaSelecionada?.id === v.id;
                  return (
                    <Fragment key={v.id}>
                    <li
                      className={`grid gap-2 rounded-xl border bg-superficie px-3.5 py-3 ${selecionada ? 'border-marca' : 'border-borda'}`}
                    >
                     <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className={`flex items-center gap-1.5 text-[0.95rem] font-bold text-forte ${v.aberta ? '' : 'line-through opacity-55'}`}>
                          <IconeInstrumento nome={v.instrumento} className="h-4 w-4 flex-none text-marca-texto" />
                          {v.instrumento}
                        </div>
                        {a.removido ? (
                          <div className="text-[0.8rem] text-suave">{v.nivel}</div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setNivelDaVaga(v)}
                            aria-label={`Mudar o Nível da vaga de ${v.instrumento}: ${v.nivel}`}
                            className="btn-tactil -my-2 inline-flex min-h-[44px] items-center gap-1 text-[0.8rem] text-suave underline decoration-dotted underline-offset-2"
                          >
                            {v.nivel}
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                        <div className={`text-[0.8rem] ${v.aberta ? 'text-ok' : 'text-suave'}`}>
                          {v.aberta
                            ? (cands.length ? `Aberta · ${cands.length} candidato${cands.length > 1 ? 's' : ''}` : 'Aberta no mural')
                            : 'Preenchida'}
                        </div>
                      </div>

                      {!a.removido && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={v.aberta}
                          aria-label={`${v.aberta ? 'Fechar' : 'Reabrir'} vaga de ${v.instrumento}`}
                          onClick={() => vagaMut.mutate({ vagaId: v.id, aberta: !v.aberta, instrumento: v.instrumento, eraUltima: abertasCount === 1 })}
                          className="btn-tactil grid h-[44px] w-[56px] flex-none place-items-center"
                        >
                          <span className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${
                            v.aberta ? 'justify-end bg-marca' : 'justify-start bg-alta'
                          }`}>
                            <span className="h-5 w-5 rounded-full bg-white shadow" />
                          </span>
                        </button>
                      )}
                     </div>
                      {v.aberta && !a.removido && (
                        <button
                          type="button"
                          aria-expanded={selecionada}
                          aria-controls="musicos-disponiveis"
                          onClick={() => escolherVaga(selecionada && !desktop ? null : v.id)}
                          className="btn-tactil flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-borda bg-fundo px-3 text-[0.86rem] font-bold text-marca-texto"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="h-4 w-4" aria-hidden="true" />
                            Músicos disponíveis para {v.instrumento}
                          </span>
                          <ChevronRight className={`h-4 w-4 flex-none transition-transform ${selecionada && !desktop ? 'rotate-90' : ''}`} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                    {!desktop && selecionada && (
                      <li><MusicosDisponiveis banda={a} vaga={v} /></li>
                    )}
                    </Fragment>
                  );
                })}
              </ul>
              {!a.removido && (
                <button
                  type="button"
                  onClick={() => setAbrirNovaVaga(true)}
                  className="btn-tactil flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-borda text-[0.88rem] font-bold text-marca-texto"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Adicionar outra vaga</span>
                </button>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-marca bg-marca-tint p-4">
              <div className="font-bold text-forte">Formação em aberto</div>
              <p className="mt-1 text-[0.84rem] text-suave">
                Qualquer instrumento pode se candidatar. Pause o anúncio pelo menu de ações no topo da banda quando não quiser mais candidaturas.
              </p>
            </div>
          )}
         </div>
         {desktop && vagaSelecionada && (
           <div className="lg:sticky lg:top-4">
             <MusicosDisponiveis key={vagaSelecionada.id} banda={a} vaga={vagaSelecionada} />
           </div>
         )}
        </section>
      )}

      {/* ABA REPERTÓRIO */}
      {aba === 'repertorio' && <SecaoRepertorioBanda bandaId={a.id} />}

      {/* ABA BANDA (Integrantes e convite da banda — ações secundárias no menu ⋯ do topo e de cada integrante) */}
      {aba === 'banda' && (
        <section className="grid gap-4">
          {!a.removido && (
            <div className="grid gap-2.5">
              <div className="card-compativel flex items-center justify-between gap-2 rounded-xl p-3">
                <div className="min-w-0">
                  <p className="text-[0.86rem] font-bold text-forte">Link de convite da banda</p>
                  <p className="text-[0.76rem] text-suave">Mande no WhatsApp para integrantes entrarem na agenda.</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const { token } = await api.post<{ token: string }>(`/api/anuncios/${a.id}/convite-banda`);
                      const link = `${location.origin}/entrar-banda/${token}`;
                      setConviteModal({ nome: a.titulo, link, daBanda: true });
                    } catch (ex) { avisar(erroDe(ex), true); }
                  }}
                  className="btn-tactil inline-flex min-h-[44px] flex-none items-center gap-1 rounded-lg bg-marca px-3 text-[0.8rem] font-bold text-sobre-marca"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Gerar link</span>
                </button>
              </div>

              <div className="flex items-center justify-between">
                <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">
                  Integrantes ({det.integrantes.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setAbrirNovoInt(true)}
                  className="inline-flex min-h-[44px] items-center px-2 text-[0.82rem] font-bold text-marca-texto"
                >
                  + Adicionar
                </button>
              </div>

              {det.integrantes.length > 0 ? (
                <ul className="grid gap-2">
                  {det.integrantes.map(i => {
                    const estadoTxt = {
                      'sem-conta': 'Sem conta vinculada',
                      convidado: 'Convite enviado',
                      aceito: 'Aceitou o convite · confirme no menu',
                      vinculado: 'Conta vinculada'
                    }[i.estado || 'sem-conta'];
                    const itensInt: ItemMenu[] = [];
                    if (i.estado === 'sem-conta' || i.estado === 'convidado') {
                      itensInt.push({
                        rotulo: i.estado === 'convidado' ? 'Novo link de convite' : 'Convidar por link',
                        aoEscolher: async () => {
                          try {
                            const { token } = await api.post<{ token: string }>(`/api/anuncios/${a.id}/integrantes/${i.id}/convite`);
                            setConviteModal({ nome: i.nome, link: `${location.origin}/convite/${token}` });
                            recarregarTudo();
                          } catch (ex) { avisar(erroDe(ex), true); }
                        }
                      });
                    }
                    if (i.estado === 'aceito') {
                      itensInt.push({
                        rotulo: 'Confirmar vínculo',
                        aoEscolher: () => executar(() => api.post(`/api/anuncios/${a.id}/integrantes/${i.id}/confirmar`), 'Vínculo confirmado.')
                      });
                    }
                    if (i.estado === 'vinculado' && i.usuarioId) {
                      itensInt.push({
                        rotulo: 'Transferir liderança',
                        aoEscolher: () => setTransferirAlvo({ usuarioId: i.usuarioId!, nome: i.nome })
                      });
                    }
                    if (i.estado === 'aceito' || i.estado === 'vinculado') {
                      itensInt.push({
                        rotulo: i.estado === 'aceito' ? 'Recusar vínculo' : 'Desfazer vínculo',
                        aoEscolher: () => executar(() => api.del(`/api/vinculos/${i.id}`), 'Vínculo desfeito.')
                      });
                    }
                    itensInt.push({
                      rotulo: 'Remover da banda',
                      aoEscolher: () => executar(() => api.del(`/api/anuncios/${a.id}/integrantes/${i.id}`), 'Integrante removido.'),
                      perigo: true
                    });
                    return (
                      <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border border-borda bg-superficie p-3.5">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-forte">{i.nome} · {i.instrumento}</div>
                          <div className="text-[0.8rem] text-suave">{estadoTxt}</div>
                        </div>
                        <MenuAcoes rotulo={`Ações para ${i.nome}`} itens={itensInt} />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-xl border border-borda bg-superficie p-4 text-[0.86rem] text-suave">
                  Nenhum integrante listado ainda. Integrantes não precisam ter conta.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Folha: Adicionar nova vaga por toque */}
      {abrirNovaVaga && (
        <Folha titulo="Adicionar vaga" compacta aoFechar={() => setAbrirNovaVaga(false)}>
          <div className="mb-3">
            <SeletorNivel rotulo="Nível da vaga" daVaga valor={nivelNovaVaga} aoMudar={n => setNivelNovaVaga(n as NivelVaga)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {INSTRUMENTOS.map(inst => (
              <button
                key={inst}
                type="button"
                onClick={() => {
                  setAbrirNovaVaga(false);
                  executar(() => api.post(`/api/anuncios/${a.id}/vagas`, { instrumento: inst, nivel: nivelNovaVaga }), `Vaga de ${inst} adicionada.`);
                }}
                className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-alta px-3 text-[0.88rem] font-semibold text-forte"
              >
                + {inst}
              </button>
            ))}
          </div>
        </Folha>
      )}

      {/* Folha: Nível de uma Vaga que já existe */}
      {nivelDaVaga && (
        <Folha titulo={`Nível da vaga de ${nivelDaVaga.instrumento}`} compacta aoFechar={() => setNivelDaVaga(null)}>
          <SeletorNivel
            rotulo="Nível da vaga"
            daVaga
            valor={nivelDaVaga.nivel}
            aoMudar={n => {
              const v = nivelDaVaga;
              setNivelDaVaga(null);
              void executar(() => api.patch(`/api/anuncios/${a.id}/vagas/${v.id}`, { nivel: n }), `Vaga de ${v.instrumento}: ${n}.`);
            }}
          />
        </Folha>
      )}

      {/* Folha: Adicionar integrante */}
      {abrirNovoInt && (
        <Folha titulo="Adicionar integrante" compacta aoFechar={() => setAbrirNovoInt(false)}>
          <form
            className="grid gap-3"
            onSubmit={e => {
              e.preventDefault();
              if (!novoIntInst || !novoIntNome.trim()) return avisar('Informe o instrumento e o nome.', true);
              const dados = { instrumento: novoIntInst, nome: novoIntNome };
              setNovoIntInst('');
              setNovoIntNome('');
              setAbrirNovoInt(false);
              executar(() => api.post(`/api/anuncios/${a.id}/integrantes`, dados), 'Integrante adicionado.');
            }}
          >
            <label className="grid gap-1.5">
              <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Instrumento</span>
              <select
                value={novoIntInst}
                onChange={e => setNovoIntInst(e.target.value)}
                className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-forte"
              >
                <option value="">Escolha</option>
                {INSTRUMENTOS.map(i => <option key={i} value={i}>{i}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5">
              <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Nome</span>
              <input
                type="text"
                placeholder="Ex.: Lucas"
                maxLength={40}
                value={novoIntNome}
                onChange={e => setNovoIntNome(e.target.value)}
                className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-forte"
              />
            </label>
            <button type="submit" className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca">
              Adicionar à formação
            </button>
          </form>
        </Folha>
      )}

      {/* Folha: Link de convite */}
      {conviteModal && (
        <Folha titulo={`Convite para ${conviteModal.nome}`} compacta aoFechar={() => setConviteModal(null)}>
          <div className="grid gap-2.5">
            <p className="text-[0.88rem] text-suave">
              {conviteModal.daBanda
                ? 'Mande no grupo da banda. Quem abrir vê a banda, mesmo sem conta, e entra escolhendo o instrumento. Gerar outro desativa este.'
                : 'Envie este link só para essa pessoa. Ele vale uma vez; gerar outro invalida este.'}
            </p>
            <input
              type="text"
              readOnly
              value={conviteModal.link}
              aria-label={conviteModal.daBanda ? 'Link da banda' : 'Link do convite'}
              onFocus={e => e.currentTarget.select()}
              className="min-h-[44px] w-full rounded-xl border border-borda bg-fundo px-3 text-[0.85rem] text-forte"
            />
            {typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={() => navigator.share({ title: conviteModal.daBanda ? conviteModal.nome : 'Convite', url: conviteModal.link }).catch(() => {})}
                className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca"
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
              className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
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

      {transferirAlvo && (
        <FolhaConfirmar
          titulo={`Transferir liderança para ${transferirAlvo.nome}?`}
          mensagem={`${transferirAlvo.nome} passará a gerenciar vagas, convites e configurações de "${a.titulo}". Você continuará na banda como integrante e todos serão avisados.`}
          textoConfirmar={transferirMut.isPending ? 'Transferindo...' : 'Transferir liderança'}
          carregando={transferirMut.isPending}
          aoConfirmar={() => transferirMut.mutate(transferirAlvo.usuarioId)}
          aoCancelar={() => setTransferirAlvo(null)}
        />
      )}

      <FolhaAgendarEnsaio
        aberto={Boolean(tryoutAlvo)}
        aoFechar={() => setTryoutAlvo(null)}
        bandaIdInicial={a.id}
        candidatoPreSelecionado={tryoutAlvo || undefined}
      />
    </div>
  );
}

// Triagem: uma ação principal por estado da Candidatura (Aprovar → Agendar tryout → Efetivar); o resto vai para o menu.
function AcoesCandidato({ candidato: i, desktop, aprovar, desfazer, reabrir, recusar, agendarTryout, efetivar }: {
  candidato: CandidatoResumo;
  desktop: boolean;
  aprovar: () => void;
  desfazer: () => void;
  reabrir: () => void;
  recusar: () => void;
  agendarTryout: () => void;
  efetivar: () => void;
}) {
  const nome = i.usuario.nome;
  const principal = 'btn-tactil inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-lg bg-marca px-3 text-[1rem] font-bold text-sobre-marca';
  const conversar = { rotulo: 'Conversar', para: desktop ? `?candidato=${i.contatoId}` : `/conversa/${i.contatoId}` };

  let botao: ReactNode;
  let itens: ItemMenu[];
  if (i.decisao === 'recusado') {
    botao = <button type="button" onClick={reabrir} className={principal}>Reabrir candidatura</button>;
    itens = [conversar];
  } else if (i.decisao === 'pendente') {
    botao = <button type="button" onClick={aprovar} className={principal}>Aprovar {nome}</button>;
    itens = [conversar, { rotulo: 'Recusar', aoEscolher: recusar, perigo: true }];
  } else if (!i.comTryout) {
    botao = (
      <button type="button" onClick={agendarTryout} className={principal}>
        <CalendarDays className="h-4 w-4" aria-hidden="true" />
        <span>Agendar tryout</span>
      </button>
    );
    itens = [
      conversar,
      { rotulo: `Efetivar ${nome} sem tryout`, aoEscolher: efetivar },
      { rotulo: 'Desfazer aprovação', aoEscolher: desfazer },
      { rotulo: 'Recusar', aoEscolher: recusar, perigo: true }
    ];
  } else {
    botao = (
      <button type="button" onClick={efetivar} className={principal}>
        <UserPlus className="h-4 w-4" aria-hidden="true" />
        <span>Efetivar {nome}</span>
      </button>
    );
    itens = [
      conversar,
      { rotulo: 'Agendar outro tryout', aoEscolher: agendarTryout },
      { rotulo: 'Desfazer aprovação', aoEscolher: desfazer },
      { rotulo: 'Recusar', aoEscolher: recusar, perigo: true }
    ];
  }

  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-2">
      {botao}
      <MenuAcoes rotulo={`Mais ações de ${nome}`} itens={itens} />
    </div>
  );
}


// Estou disponível na Vaga (ADR 0006): só o Líder vê, a mesma Região da Banda primeiro. Convidar abre a Conversa
// com a Candidatura já aprovada; quem já tem Conversa com a Banda mostra o atalho para ela.
function MusicosDisponiveis({ banda, vaga }: { banda: MeuAnuncio; vaga: VagaGestao }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const desktop = useDesktop();
  const chave = qk.disponiveis(banda.id, vaga.id);
  const lista = useQuery({
    queryKey: chave,
    queryFn: () => api.get<MusicoDisponivel[]>(`/api/anuncios/${banda.id}/vagas/${vaga.id}/disponiveis`),
    staleTime: 15_000
  });
  const convidar = useMutation({
    mutationFn: (m: MusicoDisponivel) => api.post<{ contatoId: number }>(`/api/anuncios/${banda.id}/vagas/${vaga.id}/convidar`, { usuarioId: m.usuario.id }),
    onSuccess: ({ contatoId }, m) => {
      qc.setQueryData<MusicoDisponivel[]>(chave, antes => antes?.map(x => x.usuario.id === m.usuario.id ? { ...x, contatoId } : x));
      void qc.invalidateQueries({ queryKey: qk.interessados(banda.id) });
      void qc.invalidateQueries({ queryKey: qk.conversas });
      avisar(`Convite enviado para ${m.usuario.nome}. A Conversa já está aberta.`);
    },
    onError: e => avisar(erroDe(e), true)
  });

  const musicos = lista.data || [];
  return (
    <section id="musicos-disponiveis" aria-label={`Músicos disponíveis para ${vaga.instrumento}`} className="cartaz grid gap-3 rounded-lg p-4">
      <div>
        <h2 className="flex items-center gap-1.5 font-display text-[1.15rem] font-semibold leading-tight text-forte">
          <IconeInstrumento nome={vaga.instrumento} className="h-4 w-4 flex-none text-marca-texto" />
          Músicos disponíveis para {vaga.instrumento}
        </h2>
        <p className="mt-1 text-[0.82rem] text-suave">
          Quem disse que está disponível para tocar {vaga.instrumento}{banda.regiao ? `, com ${banda.regiao} primeiro` : ''}.
          Só você, Líder da banda, vê esta lista. Convidar abre a Conversa com a Candidatura já aprovada.
        </p>
      </div>
      {lista.isLoading ? (
        <SkeletonLista n={2} />
      ) : lista.error ? (
        <EstadoErro mensagem={erroDe(lista.error)} aoTentar={() => { void lista.refetch(); }} />
      ) : musicos.length > 0 ? (
        <ul className="grid gap-2.5">
          {musicos.map(m => (
            <li key={m.usuario.id} className="grid gap-2.5 rounded-xl border border-borda bg-fundo p-3">
              <Link to={`/perfil/${m.usuario.id}`} className="flex min-h-[44px] items-start gap-2.5 text-inherit no-underline">
                <Avatar pessoa={m.usuario} />
                <span className="grid min-w-0 gap-0.5">
                  <strong className="truncate text-[0.95rem] text-forte">{m.usuario.nome}</strong>
                  <span className="text-[0.82rem] font-semibold text-marca-texto">{m.instrumentos.join(' · ')} · {m.nivel}</span>
                  <span className="inline-flex items-center gap-1 text-[0.8rem] text-texto">
                    <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
                    {m.regiao}{banda.regiao && m.regiao === banda.regiao ? ' · Região da banda' : ''}
                  </span>
                  {m.disponibilidade.length > 0 && (
                    <span className="pt-0.5">
                      <ChipsDisponibilidade turnos={m.disponibilidade} emComumCom={banda.disponibilidade} rotuloComum="bate com a banda" />
                    </span>
                  )}
                  {m.frase && <span className="text-[0.84rem] italic text-suave">“{m.frase}”</span>}
                </span>
              </Link>
              {m.contatoId ? (
                <Link
                  to={desktop ? `?candidato=${m.contatoId}` : `/conversa/${m.contatoId}`}
                  className="btn-tactil flex min-h-[44px] items-center justify-center rounded-lg border-2 border-forte px-3 text-[0.9rem] font-bold text-forte no-underline"
                >
                  Abrir conversa
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={convidar.isPending}
                  onClick={() => convidar.mutate(m)}
                  className="btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-marca px-3 text-[0.92rem] font-bold text-sobre-marca disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Convidar {m.usuario.nome}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EstadoVazio
          titulo={`Ninguém disponível para ${vaga.instrumento} agora`}
          texto="Quando alguém disser que está disponível para esse instrumento, aparece aqui. As Candidaturas pelo Mural continuam chegando."
        />
      )}
    </section>
  );
}
