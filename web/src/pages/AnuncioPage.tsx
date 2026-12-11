// Detalhe do anúncio (Fluxo A): hero limpo, vagas clicáveis, combinados em 3 cartões e CTA fixo no rodapé.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Check, ChevronLeft, Clock, ExternalLink, Flag, MapPin, Plus, Target } from 'lucide-react';
import { INSTRUMENTOS } from '@shared/catalogo';
import type { AnuncioDetalhe, Referencia } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { juntar } from '../lib/formato.ts';
import { tempoRelativo } from '@shared/tempo';
import { Capa } from '../components/Capa.tsx';
import { IconeInstrumento } from '../components/IconeInstrumento.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { ChipsDisponibilidade } from '../components/SeletorDisponibilidade.tsx';
import { Folha, FolhaConfirmar } from '../components/Folha.tsx';
import { FolhaDenuncia } from '../components/FolhaDenuncia.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

const TIPO_REF = { referencia: 'Referência', gravacao: 'Gravação própria' } as const;

export function ListaReferencias({ lista }: { lista: Referencia[] }) {
  if (!lista?.length) return null;
  return (
    <ul className="mt-2 grid gap-1.5">
      {lista.map((r, i) => (
        <li key={i}>
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="btn-tactil flex items-center justify-between gap-2 rounded-xl border border-borda bg-superficie px-3 py-2.5 text-inherit no-underline"
          >
            <span className="flex min-w-0 items-center gap-2">
              <ExternalLink className="h-3.5 w-3.5 flex-none text-marca-texto" aria-hidden="true" />
              <span className="truncate text-[0.86rem] font-semibold text-forte">
                {r.titulo || new URL(r.url).hostname}
              </span>
            </span>
            <span className="flex-none text-[0.75rem] text-suave">{TIPO_REF[r.tipo]}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function AnuncioPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar, perguntarPush } = useAppUi();
  const [selecionadas, setSelecionadas] = useState<number[]>([]);
  const [abrirFolha, setAbrirFolha] = useState(false);
  const [confirmarRetirar, setConfirmarRetirar] = useState(false);
  const [denunciarAberto, setDenunciarAberto] = useState(false);

  const { data: a, isLoading, error } = useQuery({
    queryKey: qk.anuncio(id),
    queryFn: () => api.get<AnuncioDetalhe>('/api/anuncios/' + encodeURIComponent(id)),
    staleTime: 15_000
  });

  const retirarMut = useMutation({
    mutationFn: () => api.del(`/api/anuncios/${a!.id}/interesse`),
    onSuccess: () => {
      setConfirmarRetirar(false);
      setSelecionadas([]);
      avisar('Candidatura retirada.');
      qc.invalidateQueries({ queryKey: qk.anuncio(id) });
      qc.invalidateQueries({ queryKey: qk.conversas });
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (isLoading) return <SkeletonPagina />;
  if (error || !a) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Não encontrado</h1>
        <p className="text-suave">{erroDe(error)}</p>
        <Link to="/" className="font-semibold text-marca-texto underline">Voltar ao mural</Link>
      </div>
    );
  }

  const contato = a.meuContato;
  const ativos = contato?.ativos || [];
  const porVaga = !a.formacaoAberta;
  const faltamVagas = porVaga ? a.vagasAbertas.filter(v => !ativos.includes(v.id)) : [];
  const podeCandidatarMais = porVaga ? faltamVagas.length > 0 : ativos.length === 0;

  // Filtra apenas seleções ainda válidas (abertas e não enviadas)
  const selecaoValida = selecionadas.filter(vid => faltamVagas.some(v => v.id === vid));
  const nomesSelecionadas = faltamVagas.filter(v => selecaoValida.includes(v.id)).map(v => v.instrumento);
  const nomesAtivos = porVaga
    ? a.vagasAbertas.filter(v => ativos.includes(v.id)).map(v => v.instrumento)
    : (contato?.instrumentosOferecidos || []);

  const toggleVagaCard = (vid: number) => {
    if (a.souAutor || ativos.includes(vid) || a.situacao !== 'no-mural' || contato?.decisao === 'recusado' || contato?.encerrado) return;
    setSelecionadas(prev => prev.includes(vid) ? prev.filter(x => x !== vid) : [...prev, vid]);
  };

  const abrirCandidatura = () => {
    if (!usuario) return navigate(`/entrar?volta=${encodeURIComponent(`/anuncio/${a.id}`)}`);
    setAbrirFolha(true);
  };

  return (
    <div className="grid gap-4 pb-4">
      <div className="flex items-center justify-between pt-2">
        <Link to="/" className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Mural</span>
        </Link>
        <span className="text-[0.8rem] text-suave">{tempoRelativo(a.publicadoEm, Date.now())}</span>
      </div>

      <article className="grid gap-5">
        {/* Hero da banda */}
        <section className="hero-banda flex items-start gap-4 rounded-2xl border border-borda p-4">
          <Capa nome={a.titulo} estilos={a.estilos} tamanho="grande" />
          <div className="grid min-w-0 flex-1 gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {a.estilos.map(est => (
              <span key={est} className="rounded-md bg-alta px-2 py-0.5 text-[0.76rem] font-semibold text-texto">
                {est}
              </span>
            ))}
          </div>

          <h1 tabIndex={-1} data-foco="" className="text-[1.55rem] font-bold leading-tight text-forte">
            {a.titulo}
          </h1>

          {usuario ? (
            <Link
              to={`/perfil/${a.autor.id}`}
              className="btn-tactil flex min-h-[44px] w-fit items-center gap-2 text-[0.84rem] text-suave no-underline"
            >
              <Avatar pessoa={a.autor} tamanho="mini" />
              <span>
                Por <strong className="text-forte">{a.autor.nome}</strong> · <span className="font-semibold text-marca-texto">Ver perfil ›</span>
              </span>
            </Link>
          ) : (
            <div className="flex items-center gap-2 pt-0.5 text-[0.84rem] text-suave">
              <Avatar pessoa={a.autor} tamanho="mini" />
              <span>
                Por <strong className="text-forte">{a.autor.nome}</strong> ·{' '}
                <Link to={`/entrar?volta=${encodeURIComponent(`/anuncio/${a.id}`)}`} className="font-semibold text-marca-texto underline">
                  Entre para ver perfil
                </Link>
              </span>
            </div>
          )}
          </div>
        </section>

        {a.regiao && (
          <p className="flex items-center gap-1.5 text-[0.9rem] font-semibold text-forte">
            <MapPin className="h-4 w-4 flex-none text-marca-texto" aria-hidden="true" />
            <span>Região: {a.regiao}</span>
          </p>
        )}

        {/* 1. Vagas abertas (clicáveis!) */}
        <section className="grid gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Vagas abertas</h2>
            {!a.souAutor && porVaga && faltamVagas.length > 0 && a.situacao === 'no-mural' && contato?.decisao !== 'recusado' && !contato?.encerrado && (
              <span className="text-[0.76rem] text-suave">Toque para escolher</span>
            )}
          </div>

          {a.formacaoAberta ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-marca bg-marca-tint px-3.5 py-3">
              <div>
                <div className="text-[0.95rem] font-bold text-forte">Formação em aberto</div>
                <div className="text-[0.82rem] text-suave">Qualquer instrumento pode se candidatar</div>
              </div>
              <span className="rounded-md bg-marca px-2 py-0.5 text-[0.75rem] font-bold text-sobre-marca">Aberta</span>
            </div>
          ) : a.vagasAbertas.length > 0 ? (
            <ul aria-label="Vagas abertas" className="grid grid-cols-2 gap-2">
              {a.vagasAbertas.map(v => {
                const enviada = ativos.includes(v.id);
                const marcada = selecaoValida.includes(v.id);
                const clicavel = !a.souAutor && !enviada && a.situacao === 'no-mural' && contato?.decisao !== 'recusado' && !contato?.encerrado;
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      disabled={!clicavel}
                      aria-pressed={enviada || marcada}
                      onClick={() => toggleVagaCard(v.id)}
                      className={`btn-tactil grid w-full gap-1 rounded-xl border p-3 text-left disabled:cursor-default ${
                        enviada
                          ? 'border-ok bg-ok-tint'
                          : marcada
                            ? 'border-marca bg-marca-tint'
                            : 'border-borda bg-superficie'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5 text-[0.94rem] font-bold text-forte">
                          <IconeInstrumento nome={v.instrumento} className="h-4 w-4 flex-none text-marca-texto" />
                          <span className="truncate">{v.instrumento}</span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={`grid h-5 w-5 flex-none place-items-center rounded-full text-[0.75rem] font-bold ${
                            enviada
                              ? 'bg-ok text-sobre-marca'
                              : marcada
                                ? 'bg-marca text-sobre-marca'
                                : 'bg-alta text-suave'
                          }`}
                        >
                          {enviada || marcada ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                        </span>
                      </span>
                      <span className="text-[0.8rem] font-semibold text-texto">{v.nivel}</span>
                      <span className={`text-[0.76rem] font-medium ${
                        enviada ? 'text-ok' : marcada ? 'text-marca-texto' : 'text-suave'
                      }`}>
                        {enviada ? 'Candidatura enviada' : marcada ? 'Selecionada' : clicavel ? 'Toque para escolher' : 'Vaga aberta'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-xl border border-borda bg-superficie p-3 text-[0.88rem] text-suave">
              Todas as vagas estão fechadas no momento.
            </p>
          )}
        </section>

        {/* 2. Combinados em 3 cartões compactos */}
        <section className="grid gap-2">
          <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Combinados</h2>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-borda bg-superficie p-2.5">
              <div className="flex items-center gap-1 text-[0.75rem] text-suave">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ensaios</span>
              </div>
              <div className="mt-1 text-[0.84rem] font-bold leading-snug text-forte">{a.frequencia}</div>
            </div>
            <div className="rounded-xl border border-borda bg-superficie p-2.5">
              <div className="flex items-center gap-1 text-[0.75rem] text-suave">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Horário</span>
              </div>
              <div className="mt-1 text-[0.84rem] font-bold leading-snug text-forte">{a.horarios}</div>
            </div>
            <div className="rounded-xl border border-borda bg-superficie p-2.5">
              <div className="flex items-center gap-1 text-[0.75rem] text-suave">
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Foco</span>
              </div>
              <div className="mt-1 text-[0.84rem] font-bold leading-snug text-forte">{a.objetivo}</div>
            </div>
          </div>
          {a.disponibilidade.length > 0 && (
            <div className="pt-0.5">
              <ChipsDisponibilidade turnos={a.disponibilidade} emComumCom={usuario?.disponibilidade} rotuloComum="bate com você" />
            </div>
          )}
        </section>

        {/* 3. Sobre o som + Links */}
        <section className="grid gap-1.5">
          <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Sobre o som</h2>
          <p className="whitespace-pre-wrap break-words text-[0.93rem] leading-relaxed text-texto">{a.descricao}</p>
          <ListaReferencias lista={a.referencias} />
        </section>

        {/* 4. Quem já está */}
        {a.integrantes.length > 0 && (
          <section className="grid gap-2">
            <h2 className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">
              Quem já está ({a.integrantes.length})
            </h2>
            <ul aria-label="Formação" className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
              {a.integrantes.map(i => (
                <li key={i.id} className="flex-none">
                  {i.perfilId ? (
                    <Link
                      to={`/perfil/${i.perfilId}`}
                      className="btn-tactil flex items-center gap-2 rounded-xl border border-borda bg-superficie px-3 py-2 text-inherit no-underline"
                    >
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-alta text-[0.75rem] font-bold text-forte">
                        {i.nome.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="grid leading-tight">
                        <strong className="text-[0.84rem] text-forte">{i.nome}</strong>
                        <span className="text-[0.76rem] text-suave">{i.instrumento}</span>
                      </span>
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-borda bg-superficie px-3 py-2">
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-alta text-[0.75rem] font-bold text-forte">
                        {i.nome.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="grid leading-tight">
                        <strong className="text-[0.84rem] text-forte">{i.nome}</strong>
                        <span className="text-[0.76rem] text-suave">{i.instrumento}</span>
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {usuario && !a.souAutor && (
          <button
            type="button"
            onClick={() => setDenunciarAberto(true)}
            className="inline-flex min-h-[44px] w-fit items-center gap-1.5 text-[0.84rem] font-semibold text-suave hover:text-erro"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Denunciar anúncio</span>
          </button>
        )}
      </article>

      {/* Rodapé fixo com CTA principal limpo */}
      <div className="sticky bottom-[calc(var(--abas)+env(safe-area-inset-bottom))] -mx-4 mt-2 grid gap-2 border-t border-borda bg-nav/95 px-4 pb-3 pt-3 backdrop-blur">
        {a.souAutor ? (
          <Link
            to={`/meus-anuncios/${a.id}`}
            className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl bg-marca px-4 font-bold text-sobre-marca no-underline"
          >
            Gerenciar meu anúncio
          </Link>
        ) : a.situacao !== 'no-mural' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[0.86rem] text-suave">Este anúncio não está no mural agora.</span>
              {contato && <SeloCandidatura estado={contato.estadoCandidatura} />}
            </div>
            {contato && (
              <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-superficie px-4 font-bold text-forte no-underline">
                Abrir conversa
              </Link>
            )}
          </>
        ) : contato?.decisao === 'recusado' ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <SeloCandidatura estado="recusado" />
              <span className="text-[0.84rem] text-suave">A banda seguiu com outro perfil desta vez.</span>
            </div>
            <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-superficie px-4 font-bold text-forte no-underline">
              Ver conversa
            </Link>
          </>
        ) : contato?.encerrado ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <SeloCandidatura estado="encerrado" />
              <span className="text-[0.84rem] text-suave">Este contato foi encerrado.</span>
            </div>
            <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-superficie px-4 font-bold text-forte no-underline">
              Abrir conversa
            </Link>
          </>
        ) : (
          <>
            {contato && (
              <div className="grid gap-1 rounded-xl border border-borda bg-superficie px-3 py-2 text-[0.86rem]">
                <div className="flex flex-wrap items-center gap-2">
                  <SeloCandidatura estado={contato.estadoCandidatura} />
                  <span className="font-semibold text-forte">
                    {ativos.length
                      ? (nomesAtivos.length ? `Candidatura enviada: ${juntar(nomesAtivos)}.` : 'Candidatura enviada.')
                      : contato.estadoCandidatura === 'vaga-fechada' ? 'A vaga escolhida foi preenchida.' : 'Candidatura retirada.'}
                  </span>
                </div>
                {contato.decisao === 'aprovado' && (
                  <span className="text-[0.82rem] text-suave">
                    A banda aprovou você para avançar. Combine os próximos passos na conversa.
                  </span>
                )}
              </div>
            )}

            {podeCandidatarMais && (
              <button
                type="button"
                onClick={abrirCandidatura}
                className="btn-tactil flex min-h-[44px] flex-col items-center justify-center rounded-xl bg-marca px-4 py-2 font-bold text-sobre-marca"
              >
                <span>
                  {ativos.length
                    ? (nomesSelecionadas.length ? `Adicionar ${juntar(nomesSelecionadas)}` : 'Adicionar outra vaga')
                    : (nomesSelecionadas.length ? `Candidatar-se para ${juntar(nomesSelecionadas)}` : 'Candidatar-se')}
                </span>
              </button>
            )}

            {!contato && (
              <p className="text-center text-[0.76rem] text-suave">
                Sem precisar escrever — seu perfil vai direto pra banda
              </p>
            )}

            {contato && (
              <div className="flex items-center gap-2">
                <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-borda bg-superficie px-4 font-bold text-forte no-underline">
                  {ativos.length ? 'Abrir conversa' : 'Ver conversa'}
                </Link>
                {ativos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmarRetirar(true)}
                    className="btn-tactil min-h-[44px] rounded-xl px-3 text-[0.84rem] font-semibold text-erro"
                  >
                    Retirar
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {abrirFolha && usuario && (
        <FolhaCandidatura
          anuncio={a}
          ativos={ativos}
          faltamIds={faltamVagas.map(v => v.id)}
          iniciais={selecaoValida}
          aoFechar={() => setAbrirFolha(false)}
          aoSucesso={() => {
            setAbrirFolha(false);
            setSelecionadas([]);
            avisar(`Candidatura enviada. ${a.autor.nome} recebeu um aviso.`);
            qc.invalidateQueries({ queryKey: qk.anuncio(id) });
            qc.invalidateQueries({ queryKey: qk.conversas });
            qc.invalidateQueries({ queryKey: qk.contagens });
            perguntarPush(`Quando ${a.titulo} responder ou avaliar sua candidatura, o celular avisa você.`, usuario.id);
          }}
        />
      )}

      {confirmarRetirar && (
        <FolhaConfirmar
          titulo="Retirar candidatura?"
          mensagem="Você sai da lista de candidatos ativos, mas o histórico da conversa continua disponível."
          textoConfirmar="Retirar candidatura"
          perigo
          carregando={retirarMut.isPending}
          aoConfirmar={() => retirarMut.mutate()}
          aoCancelar={() => setConfirmarRetirar(false)}
        />
      )}

      {denunciarAberto && (
        <FolhaDenuncia
          alvo={{ alvoTipo: 'anuncio', alvoId: a.id, rotulo: `Anúncio: ${a.titulo}` }}
          aoFechar={() => setDenunciarAberto(false)}
        />
      )}
    </div>
  );
}

function FolhaCandidatura({
  anuncio: a, ativos, faltamIds, iniciais, aoFechar, aoSucesso
}: {
  anuncio: AnuncioDetalhe;
  ativos: (number | null)[];
  faltamIds: number[];
  iniciais: number[];
  aoFechar: () => void;
  aoSucesso: () => void;
}) {
  const { usuario } = useSessao();
  const { avisar } = useAppUi();
  const porVaga = !a.formacaoAberta;
  const [selecionadas, setSelecionadas] = useState<number[]>(() =>
    iniciais.length > 0 ? iniciais : (faltamIds.length === 1 ? [faltamIds[0]] : [])
  );
  const [insts, setInsts] = useState<string[]>(() => (usuario?.instrumentos || []).slice(0, 5));
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const toggleVaga = (vid: number) =>
    setSelecionadas(prev => prev.includes(vid) ? prev.filter(x => x !== vid) : [...prev, vid]);

  const toggleInst = (inst: string) => {
    setInsts(prev => {
      if (prev.includes(inst)) return prev.filter(x => x !== inst);
      if (prev.length >= 5) { avisar('Escolha no máximo 5 instrumentos.'); return prev; }
      return [...prev, inst];
    });
  };

  const podeEnviar = porVaga ? selecionadas.length > 0 : insts.length > 0;

  return (
    <Folha titulo={`Candidatar-se em ${a.titulo}`} aoFechar={aoFechar}>
      <form
        className="grid gap-3.5"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          setEnviando(true);
          try {
            await api.post(`/api/anuncios/${a.id}/interesse`, porVaga ? { vagas: selecionadas } : { instrumentos: insts });
            aoSucesso();
          } catch (ex) {
            setErro(erroDe(ex));
            setEnviando(false);
          }
        }}
      >
        {porVaga ? (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-[0.8rem] font-bold uppercase tracking-wider text-suave">Quais vagas te interessam?</legend>
            {a.vagasAbertas.map(v => {
              const ja = ativos.includes(v.id);
              const marcada = ja || selecionadas.includes(v.id);
              return (
                <label
                  key={v.id}
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 font-semibold ${
                    ja
                      ? 'border-ok bg-ok-tint text-ok'
                      : marcada
                        ? 'border-marca bg-marca-tint text-forte'
                        : 'border-borda bg-fundo text-forte'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={marcada}
                    disabled={ja}
                    onChange={() => toggleVaga(v.id)}
                    className="h-5 w-5 flex-none accent-marca"
                  />
                  <span>{v.instrumento} · {v.nivel}{ja ? ' · já enviada' : ''}</span>
                </label>
              );
            })}
          </fieldset>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-[0.8rem] font-bold uppercase tracking-wider text-suave">
              Com quais instrumentos quer participar? (até 5)
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {INSTRUMENTOS.map(inst => {
                const marcado = insts.includes(inst);
                return (
                  <label key={inst} className="relative cursor-pointer">
                    <input
                      type="checkbox"
                      checked={marcado}
                      onChange={() => toggleInst(inst)}
                      className="sr-only"
                    />
                    <span className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 text-[0.85rem] font-semibold ${
                      marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-alta text-forte'
                    }`}>
                      {marcado && <Check className="mr-1 h-3.5 w-3.5 flex-none" aria-hidden="true" />}{inst}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {usuario && (
          <div className="flex items-center gap-3 rounded-xl border border-borda bg-fundo p-3">
            <Avatar pessoa={usuario} />
            <div className="grid min-w-0 flex-1">
              <strong className="text-[0.9rem] text-forte">{usuario.nome}</strong>
              <span className="truncate text-[0.82rem] text-suave">{usuario.instrumentos.join(', ')}</span>
              <Link to="/perfil" onClick={aoFechar} className="text-[0.8rem] font-semibold text-marca-texto underline">
                Ver ou completar perfil
              </Link>
            </div>
          </div>
        )}

        {erro && <p role="alert" className="text-[0.88rem] font-semibold text-erro">{erro}</p>}

        <button
          type="submit"
          disabled={!podeEnviar || enviando}
          className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-45"
        >
          Enviar candidatura
        </button>
        <button
          type="button"
          onClick={aoFechar}
          className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
        >
          Cancelar
        </button>
      </form>
    </Folha>
  );
}
