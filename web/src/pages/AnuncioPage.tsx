// Detalhe do anúncio: formação, referências, candidatura por vaga ou formação aberta e denúncia.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { INSTRUMENTOS } from '@shared/catalogo';
import type { AnuncioDetalhe, Referencia } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { juntar, tempo } from '../lib/formato.ts';
import { Avatar } from '../components/Avatar.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { Folha, FolhaConfirmar } from '../components/Folha.tsx';
import { FolhaDenuncia } from '../components/FolhaDenuncia.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

const TIPO_REF = { referencia: 'Referência', gravacao: 'Gravação própria' } as const;

export function ListaReferencias({ lista }: { lista: Referencia[] }) {
  if (!lista?.length) return null;
  return (
    <ul className="mt-1 grid gap-1">
      {lista.map((r, i) => (
        <li key={i} className="break-words">
          <span className="font-extrabold">{TIPO_REF[r.tipo]}: </span>
          <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="text-acento underline">
            {r.titulo || new URL(r.url).hostname}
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
      avisar('Candidatura retirada.');
      qc.invalidateQueries({ queryKey: qk.anuncio(id) });
      qc.invalidateQueries({ queryKey: qk.conversas });
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (isLoading) return <SkeletonPagina />;
  if (error || !a) {
    return (
      <div className="grid gap-3 pt-4">
        <h1 className="text-[1.9rem] font-extrabold">Não encontrado</h1>
        <p className="text-suave">{erroDe(error)}</p>
        <Link to="/" className="font-bold text-acento underline">Voltar ao mural</Link>
      </div>
    );
  }

  const contato = a.meuContato;
  const ativos = contato?.ativos || [];
  const porVaga = !a.formacaoAberta;
  const faltam = porVaga ? a.vagasAbertas.filter(v => !ativos.includes(v.id)) : (ativos.length ? [] : [null]);

  const itensFormacao = [
    ...a.integrantes.map(i => (
      <li key={`i-${i.id}`} className="grid min-h-16 content-start gap-0.5 break-words rounded-[10px] bg-casa px-3 py-2.5">
        <span className="text-[1.05rem] font-extrabold">{i.instrumento}</span>
        <span className="text-[0.85rem]">✓ {i.nome}</span>
        {i.perfilId && (
          <Link to={`/perfil/${i.perfilId}`} className="text-[0.88rem] font-bold text-acento underline">Ver perfil</Link>
        )}
      </li>
    )),
    ...a.vagasAbertas.map(v => (
      <li key={`v-${v.id}`} className="grid min-h-16 content-start gap-0.5 break-words rounded-[10px] border-2 border-dashed border-acento bg-white px-3 py-2.5">
        <span className="text-[1.05rem] font-extrabold">{v.instrumento}</span>
        <span className="text-[0.85rem] font-extrabold text-acento">+ vaga aberta</span>
      </li>
    )),
    ...(a.formacaoAberta ? [
      <li key="aberta" className="grid min-h-16 content-start gap-0.5 break-words rounded-[10px] border-2 border-dashed border-acento bg-white px-3 py-2.5">
        <span className="text-[1.05rem] font-extrabold">Qualquer instrumento</span>
        <span className="text-[0.85rem] font-extrabold text-acento">+ formação em aberto</span>
      </li>
    ] : [])
  ];

  const nomesAtivos = porVaga
    ? a.vagasAbertas.filter(v => ativos.includes(v.id)).map(v => v.instrumento)
    : (contato?.instrumentosOferecidos || []);

  return (
    <div>
      <Link to="/" className="mt-1.5 inline-flex min-h-11 items-center font-extrabold text-acento no-underline">‹ Mural</Link>

      <article>
        <div className="grid justify-items-start gap-1.5 pb-2 pt-2">
          <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">{a.titulo}</h1>
          <p className="text-[0.93rem] text-suave">{a.estilos.join(', ')} · {tempo(a.publicadoEm)}</p>
        </div>

        {usuario ? (
          <Link
            to={`/perfil/${a.autor.id}`}
            className="btn-tactil flex min-h-14 w-full items-center gap-2.5 rounded-[10px] border border-borda bg-cartao px-3 py-2 text-inherit no-underline"
          >
            <Avatar pessoa={a.autor} />
            <span className="grid min-w-0 flex-1">
              <strong>Publicado por {a.autor.nome}</strong>
              <span className="text-[0.93rem] text-suave">{(a.autor.instrumentos || []).join(', ')}</span>
            </span>
            <span className="flex-none text-[0.9rem] font-extrabold text-acento">Ver perfil ›</span>
          </Link>
        ) : (
          <div className="flex min-h-14 w-full items-center gap-2.5 rounded-[10px] border border-borda bg-cartao px-3 py-2">
            <Avatar pessoa={a.autor} />
            <span className="grid min-w-0 flex-1">
              <strong>Publicado por {a.autor.nome}</strong>
              <span className="text-[0.93rem] text-suave">
                <Link to={`/entrar?volta=${encodeURIComponent(`/anuncio/${a.id}`)}`} className="font-bold text-acento underline">Entre</Link> para ver o perfil
              </span>
            </span>
          </div>
        )}

        <h2 className="mb-2 mt-5 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Formação</h2>
        {itensFormacao.length > 0 ? (
          <ul aria-label="Formação" className="grid grid-cols-2 gap-2">{itensFormacao}</ul>
        ) : (
          <p className="text-[0.92rem] text-suave">Todas as vagas estão fechadas no momento.</p>
        )}

        <h2 className="mb-2 mt-5 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">O que querem tocar</h2>
        <p className="whitespace-pre-wrap break-words">{a.descricao}</p>
        <ListaReferencias lista={a.referencias} />

        <h2 className="mb-2 mt-5 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Combinados</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-[10px] border border-borda bg-cartao px-3.5 py-3">
          <dt className="text-suave">Objetivo</dt><dd className="m-0 font-bold">{a.objetivo}</dd>
          <dt className="text-suave">Frequência</dt><dd className="m-0 font-bold">{a.frequencia}</dd>
          <dt className="text-suave">Horários</dt><dd className="m-0 font-bold">{a.horarios}</dd>
        </dl>

        {usuario && !a.souAutor && (
          <button
            type="button"
            onClick={() => setDenunciarAberto(true)}
            className="mt-2 inline-flex min-h-11 items-center font-bold text-acento underline"
          >
            Denunciar anúncio
          </button>
        )}
      </article>

      <div className="sticky bottom-[calc(var(--abas)+env(safe-area-inset-bottom))] mt-4 grid gap-2 border-t border-borda bg-papel pb-3 pt-2.5">
        {a.souAutor ? (
          <Link
            to={`/meus-anuncios/${a.id}`}
            className="btn-tactil flex min-h-12 items-center justify-center rounded-[10px] bg-acento px-4 font-extrabold text-white no-underline"
          >
            Gerenciar meu anúncio
          </Link>
        ) : a.situacao !== 'no-mural' ? (
          <>
            <p>Este anúncio não está no mural agora.</p>
            {contato && <SeloCandidatura estado={contato.estadoCandidatura} />}
            {contato && (
              <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
                Abrir conversa
              </Link>
            )}
          </>
        ) : contato?.decisao === 'recusado' ? (
          <>
            <SeloCandidatura estado="recusado" />
            <p className="text-[0.9rem] text-suave">A banda seguiu com outro perfil desta vez.</p>
            <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
              Ver conversa
            </Link>
          </>
        ) : contato?.encerrado ? (
          <>
            <SeloCandidatura estado="encerrado" />
            <p className="text-[0.9rem] text-suave">Este contato foi encerrado.</p>
            <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
              Abrir conversa
            </Link>
          </>
        ) : (
          <>
            {contato && (
              <div className="grid gap-1.5 rounded-md border-l-4 border-acento bg-white px-2.5 py-2 font-bold">
                <div className="flex flex-wrap items-center gap-2">
                  <SeloCandidatura estado={contato.estadoCandidatura} />
                  <span>
                    {ativos.length
                      ? (nomesAtivos.length ? `Candidatura enviada: ${juntar(nomesAtivos)}.` : 'Candidatura enviada.')
                      : contato.estadoCandidatura === 'vaga-fechada' ? 'A vaga escolhida foi preenchida.' : 'Candidatura retirada.'}
                  </span>
                </div>
                {contato.decisao === 'aprovado' && (
                  <span className="text-[0.9rem] font-normal text-suave">
                    A banda aprovou você para avançar. Combine os próximos passos na conversa.
                  </span>
                )}
              </div>
            )}
            {faltam.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!usuario) return navigate(`/entrar?volta=${encodeURIComponent(`/anuncio/${a.id}`)}`);
                  setAbrirFolha(true);
                }}
                className="btn-tactil flex min-h-12 flex-col items-center justify-center rounded-[10px] bg-acento px-4 py-1.5 font-extrabold text-white"
              >
                <span>{ativos.length ? 'Adicionar outra vaga' : 'Candidatar-se'}</span>
                <small className="text-[0.82rem] font-medium">sem precisar escrever</small>
              </button>
            )}
            {contato && (
              <Link to={`/conversa/${contato.id}`} className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
                {ativos.length ? 'Abrir conversa' : 'Ver conversa'}
              </Link>
            )}
            {ativos.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmarRetirar(true)}
                className="inline-flex min-h-11 w-fit items-center font-bold text-acento underline"
              >
                Retirar candidatura
              </button>
            )}
          </>
        )}
      </div>

      {abrirFolha && usuario && (
        <FolhaCandidatura
          anuncio={a}
          ativos={ativos}
          faltamIds={porVaga ? a.vagasAbertas.filter(v => !ativos.includes(v.id)).map(v => v.id) : []}
          aoFechar={() => setAbrirFolha(false)}
          aoSucesso={() => {
            setAbrirFolha(false);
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
  anuncio: a, ativos, faltamIds, aoFechar, aoSucesso
}: {
  anuncio: AnuncioDetalhe;
  ativos: (number | null)[];
  faltamIds: number[];
  aoFechar: () => void;
  aoSucesso: () => void;
}) {
  const { usuario } = useSessao();
  const { avisar } = useAppUi();
  const porVaga = !a.formacaoAberta;
  // Auto-seleciona se só resta 1 vaga aberta; nunca inclui vagas já enviadas!
  const [selecionadas, setSelecionadas] = useState<number[]>(() => faltamIds.length === 1 ? [faltamIds[0]] : []);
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
    <Folha titulo="Candidatar-se" aoFechar={aoFechar}>
      <form
        className="grid gap-3"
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
            <legend className="mb-1.5 font-extrabold">Quais vagas te interessam?</legend>
            {a.vagasAbertas.map(v => {
              const ja = ativos.includes(v.id);
              const marcada = ja || selecionadas.includes(v.id);
              return (
                <label key={v.id} className="flex min-h-12 items-center gap-3 rounded-[10px] border-2 border-dashed border-acento bg-cartao px-3 py-1.5 font-bold">
                  <input
                    type="checkbox"
                    checked={marcada}
                    disabled={ja}
                    onChange={() => toggleVaga(v.id)}
                    className="h-[22px] w-[22px] flex-none accent-acento"
                  />
                  <span>{v.instrumento}{ja ? ' · candidatura já enviada' : ''}</span>
                </label>
              );
            })}
          </fieldset>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-extrabold">Com quais instrumentos quer participar? (até 5)</legend>
            <p className="text-[0.92rem] text-suave">Formação em aberto: escolha o que você quer tocar neste projeto.</p>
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
                    <span className={`inline-flex min-h-10 items-center rounded-full border px-3 font-semibold ${
                      marcado ? 'border-tinta bg-tinta text-papel' : 'border-[#8b8170] bg-cartao text-tinta'
                    }`}>
                      {marcado ? '✓ ' : ''}{inst}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {usuario && (
          <div className="grid gap-2 rounded-[10px] border border-borda bg-cartao p-3">
            <p className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">
              {a.autor.nome} vai ver seu perfil:
            </p>
            <div className="flex items-start gap-2.5">
              <Avatar pessoa={usuario} />
              <span className="grid min-w-0 flex-1">
                <strong>{usuario.nome}</strong>
                <span>{usuario.instrumentos.join(', ')}</span>
                <Link to="/perfil" onClick={aoFechar} className="text-[0.88rem] font-bold text-acento underline">
                  Ver ou completar meu perfil
                </Link>
              </span>
            </div>
          </div>
        )}

        <p className="text-[0.92rem] text-suave">
          Não precisa escrever nada agora. A banda analisa seu perfil e vocês já podem conversar se quiserem.
        </p>

        {erro && <p role="alert" className="font-bold text-[#8a1c1c]">{erro}</p>}

        <button
          type="submit"
          disabled={!podeEnviar || enviando}
          className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white disabled:bg-[#c9bfb0] disabled:text-[#3a3a3a]"
        >
          Enviar candidatura para {a.titulo}
        </button>
        <button
          type="button"
          onClick={aoFechar}
          className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
        >
          Cancelar
        </button>
      </form>
    </Folha>
  );
}
