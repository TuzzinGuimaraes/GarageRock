// Perfil próprio (vitrine limpa), subtela de Busca e preferências, visualização de outros perfis e edição.
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioLines, Check, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { INSTRUMENTOS, type TurnoDisponibilidade } from '@shared/catalogo';
import { editarPerfilSchema } from '@shared/schemas';
import type { ConversaResumo, PerfilMeu, PerfilPublico, Referencia } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAtualizarSessao, useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { prepararFoto } from '../lib/formato.ts';
import { AlertaDeVagas } from '../components/AlertaDeVagas.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { CartaoEstouDisponivel, useEstouDisponivel } from '../components/CartaoEstouDisponivel.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { SeletorDisponibilidade, ChipsDisponibilidade } from '../components/SeletorDisponibilidade.tsx';
import { SeletorIntencao } from '../components/SeletorIntencao.tsx';
import { SeletorLocalizacao } from '../components/SeletorLocalizacao.tsx';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { FolhaDenuncia } from '../components/FolhaDenuncia.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';
import { ListaReferencias } from '../components/ListaReferencias.tsx';

function CorpoPerfil({ p }: { p: PerfilPublico }) {
  return (
    <div className="grid gap-4">
      <div className="grid justify-items-center gap-2 rounded-2xl border border-borda bg-superficie p-5 text-center">
        <Avatar pessoa={p} tamanho="grande" />
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold leading-tight text-forte">{p.nome}</h1>
        <div className="flex flex-wrap justify-center gap-1.5">
          {p.instrumentos.map(i => (
            <span key={i} className="rounded-md bg-marca-tint px-2.5 py-0.5 text-[0.8rem] font-semibold text-marca-texto">{i}</span>
          ))}
        </div>
        {p.disponibilidade.length > 0 && (
          <div className="flex justify-center pt-1">
            <ChipsDisponibilidade turnos={p.disponibilidade} />
          </div>
        )}
      </div>

      {(p.experiencia || p.descricao) && (
        <div className="grid gap-3.5 rounded-xl border border-borda bg-superficie p-4">
          <div>
            <h2 className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Experiência</h2>
            <p className="mt-1 whitespace-pre-wrap break-words text-[0.92rem] text-texto">{p.experiencia || 'Não informada.'}</p>
          </div>
          <div className="border-t border-borda pt-3">
            <h2 className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Sobre</h2>
            <p className="mt-1 whitespace-pre-wrap break-words text-[0.92rem] text-texto">{p.descricao || 'Não informado.'}</p>
          </div>
        </div>
      )}

      {p.referencias.length > 0 && (
        <section>
          <h2 className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Referências e gravações</h2>
          <ListaReferencias lista={p.referencias} />
        </section>
      )}
    </div>
  );
}

export function MeuPerfilPage() {
  const { usuario } = useSessao();
  const ehMenor = usuario?.faixaEtaria === 'menor';
  const ofertaQuery = useEstouDisponivel(!ehMenor);
  const { data: p, isLoading } = useQuery({
    queryKey: qk.meuPerfil,
    queryFn: () => api.get<PerfilMeu>('/api/perfil'),
    staleTime: 30_000
  });

  if (isLoading || !p) return <SkeletonPagina />;
  const semGravacao = p.referencias.every(r => r.tipo !== 'gravacao');
  const resumoPrefs = [
    ofertaQuery.data ? (ofertaQuery.data.pausado ? 'Disponível pausado' : 'Disponível ativo') : null,
    usuario?.regiao || null,
    usuario?.alertaVagas ? 'Alertas ligados' : null
  ].filter(Boolean).join(' · ') || 'Intenção, região, nível e alertas de vagas';

  return (
    <div className="grid gap-4 pt-4">
      <CorpoPerfil p={p} />

      {semGravacao && (
        <Link
          to="/perfil/editar"
          className="btn-tactil flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-dashed border-marca/45 bg-marca-card px-3.5 py-3 text-inherit no-underline"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-marca-tint text-marca-texto"
            >
              <AudioLines className="h-4 w-4" />
            </span>
            <span className="grid min-w-0 gap-0.5">
              <strong className="text-[0.88rem] text-forte">Mostre seu som</strong>
              <span className="text-[0.8rem] leading-snug text-suave">
                Adicione 1 link seu tocando (YouTube, Instagram ou SoundCloud) para bandas ouvirem seu som
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 flex-none text-marca-texto" aria-hidden="true" />
        </Link>
      )}

      {ehMenor && (
        <div className="rounded-xl border border-azul/30 bg-azul-tint px-4 py-3 text-[0.86rem] text-forte">
          <strong>Conta juvenil (-18)</strong> · Seu acesso está protegido e vinculado à sua escola de música (Bandas fechadas e Salas da escola).
        </div>
      )}

      <div className="divide-y divide-borda overflow-hidden rounded-xl border border-borda bg-superficie">
        <Link to="/perfil/editar" className="btn-tactil flex min-h-[54px] items-center justify-between gap-3 px-4 py-2.5 text-forte no-underline hover:bg-alta">
          <span className="grid min-w-0 gap-0.5">
            <span className="font-semibold text-forte">Editar perfil e instrumentos</span>
            <span className="text-[0.8rem] text-suave">Nome, bio, instrumentos, disponibilidade e gravações</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-suave" aria-hidden="true" />
        </Link>
        {!ehMenor && (
          <Link to="/perfil/preferencias" className="btn-tactil flex min-h-[54px] items-center justify-between gap-3 px-4 py-2.5 text-forte no-underline hover:bg-alta">
            <span className="grid min-w-0 gap-0.5">
              <span className="font-semibold text-forte">Busca de banda e preferências</span>
              <span className="truncate text-[0.8rem] text-suave">{resumoPrefs}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-suave" aria-hidden="true" />
          </Link>
        )}
        <Link to="/conta" className="btn-tactil flex min-h-[54px] items-center justify-between gap-3 px-4 py-2.5 text-forte no-underline hover:bg-alta">
          <span className="grid min-w-0 gap-0.5">
            <span className="font-semibold text-forte">Conta e aparência</span>
            <span className="text-[0.8rem] text-suave">Tema, avisos, bloqueios e aparelhos</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-suave" aria-hidden="true" />
        </Link>
      </div>

      <p className="text-center text-[0.8rem] text-suave">
        As bandas veem este perfil quando você se candidata ou quando está disponível para a Vaga delas. Não existe diretório público de pessoas.
      </p>
    </div>
  );
}

export function PreferenciasBuscaPage() {
  const { usuario } = useSessao();
  const ehMenor = usuario?.faixaEtaria === 'menor';
  const ofertaQuery = useEstouDisponivel(!ehMenor);
  if (ehMenor) return <Navigate to="/perfil" replace />;
  return (
    <div className="grid gap-4 pt-4">
      <Link to="/perfil" className="inline-flex min-h-[44px] w-fit items-center gap-1 font-semibold text-suave no-underline">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Meu perfil
      </Link>
      <div>
        <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold leading-tight text-forte">
          Busca de banda e preferências
        </h1>
        <p className="mt-1 text-[0.86rem] text-suave">
          Tudo que controla como você encontra bandas e aparece para convites.
        </p>
      </div>
      <SeletorIntencao />
      <SeletorLocalizacao />
      <AlertaDeVagas />
      {!ofertaQuery.isLoading && <CartaoEstouDisponivel oferta={ofertaQuery.data ?? null} noPerfil />}
    </div>
  );
}

export function VerPerfilPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar } = useAppUi();
  const [confirmarBloq, setConfirmarBloq] = useState(false);
  const [denunciarAberto, setDenunciarAberto] = useState(false);

  const perfilQuery = useQuery({
    queryKey: qk.perfil(id),
    queryFn: () => api.get<PerfilPublico>('/api/perfis/' + encodeURIComponent(id)),
    enabled: Number(id) !== usuario?.id
  });
  const convsQuery = useQuery({
    queryKey: qk.conversas,
    queryFn: () => api.get<ConversaResumo[]>('/api/conversas'),
    staleTime: 15_000
  });

  if (Number(id) === usuario?.id) return <Navigate to="/perfil" replace />;
  if (perfilQuery.isLoading) return <SkeletonPagina />;
  if (perfilQuery.error || !perfilQuery.data) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Não encontrado</h1>
        <p className="text-suave">{erroDe(perfilQuery.error)}</p>
        <Link to="/" className="font-semibold text-marca-texto underline">Voltar ao mural</Link>
      </div>
    );
  }

  const p = perfilQuery.data;
  const comEla = (convsQuery.data || []).filter(c => c.outro.id === p.id);

  return (
    <div className="grid gap-4 pb-4">
      <div className="pt-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Voltar</span>
        </button>
      </div>

      <CorpoPerfil p={p} />

      {comEla.map(c => (
        <div key={c.id} className="grid gap-2.5 rounded-xl border border-marca/50 bg-superficie p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-forte">{c.anuncio.titulo}</strong>
            <SeloCandidatura estado={c.estadoCandidatura} />
          </div>
          <Link to={`/conversa/${c.id}`} className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl bg-marca px-4 font-bold text-sobre-marca no-underline">
            Abrir conversa
          </Link>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {p.bloqueado ? (
          <button
            type="button"
            onClick={async () => {
              try {
                await api.del(`/api/bloqueios/${p.id}`);
                avisar('Conta desbloqueada.');
                qc.invalidateQueries({ queryKey: qk.perfil(id) });
                qc.invalidateQueries({ queryKey: qk.bloqueios });
              } catch (ex) { avisar(erroDe(ex), true); }
            }}
            className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte"
          >
            Desbloquear
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmarBloq(true)}
            className="btn-tactil min-h-[44px] rounded-xl bg-erro-tint px-4 text-[0.86rem] font-bold text-erro"
          >
            Bloquear
          </button>
        )}
        <button
          type="button"
          onClick={() => setDenunciarAberto(true)}
          className="min-h-[44px] px-2 text-[0.84rem] font-semibold text-suave underline"
        >
          Denunciar perfil
        </button>
      </div>

      {confirmarBloq && (
        <FolhaConfirmar
          titulo={`Bloquear ${p.nome}?`}
          mensagem="Esta conta não poderá mais entrar em contato com você em nenhum anúncio."
          textoConfirmar="Bloquear conta"
          perigo
          aoConfirmar={async () => {
            try {
              await api.post('/api/bloqueios', { usuarioId: p.id });
              setConfirmarBloq(false);
              avisar('Conta bloqueada.');
              qc.invalidateQueries({ queryKey: qk.perfil(id) });
              qc.invalidateQueries({ queryKey: qk.bloqueios });
            } catch (ex) { avisar(erroDe(ex), true); }
          }}
          aoCancelar={() => setConfirmarBloq(false)}
        />
      )}

      {denunciarAberto && (
        <FolhaDenuncia alvo={{ alvoTipo: 'perfil', alvoId: p.id, rotulo: `Perfil de ${p.nome}` }} aoFechar={() => setDenunciarAberto(false)} />
      )}
    </div>
  );
}

export function EditarPerfilPage() {
  const { data: p, isLoading } = useQuery({
    queryKey: qk.meuPerfil,
    queryFn: () => api.get<PerfilMeu>('/api/perfil')
  });

  if (isLoading || !p) return <SkeletonPagina />;
  return <FormularioEditarPerfil perfil={p} />;
}

function FormularioEditarPerfil({ perfil: p }: { perfil: PerfilMeu }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const atualizarSessao = useAtualizarSessao();
  const { avisar } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);

  const [nome, setNome] = useState(p.nome);
  const [instrumentos, setInstrumentos] = useState<string[]>(p.instrumentos);
  const [disponibilidade, setDisponibilidade] = useState<TurnoDisponibilidade[]>(p.disponibilidade);
  const [experiencia, setExperiencia] = useState(p.experiencia);
  const [descricao, setDescricao] = useState(p.descricao);
  const [referencias, setReferencias] = useState<Referencia[]>(p.referencias);
  const [temFoto, setTemFoto] = useState(p.temFoto);
  const [previaSrc, setPreviaSrc] = useState<string | null | undefined>(undefined);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const toggleInst = (inst: string) => {
    setInstrumentos(prev => {
      if (prev.includes(inst)) return prev.filter(x => x !== inst);
      if (prev.length >= 10) { avisar('Escolha no máximo 10 instrumentos.'); return prev; }
      return [...prev, inst];
    });
  };

  return (
    <div className="grid gap-4 pb-6">
      <div className="pt-2">
        <Link to="/perfil" className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Meu perfil</span>
        </Link>
        <h1 tabIndex={-1} data-foco="" className="mt-1 text-[1.45rem] font-bold text-forte">Editar perfil</h1>
      </div>

      <form
        className="grid gap-4"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          const refs = referencias.map(r => ({ tipo: r.tipo, url: r.url.trim(), titulo: r.titulo.trim() })).filter(r => r.url);
          const corpo = { nome, instrumentos, disponibilidade, descricao, experiencia, referencias: refs };
          const valid = editarPerfilSchema.safeParse(corpo);
          if (!valid.success) {
            setErro(valid.error.issues[0]?.message || 'Confira os campos.');
            requestAnimationFrame(() => erroRef.current?.focus());
            return;
          }
          setSalvando(true);
          try {
            const atualizado = await api.put<PerfilMeu>('/api/perfil', corpo);
            qc.setQueryData(qk.meuPerfil, atualizado);
            await atualizarSessao();
            avisar('Perfil salvo.');
            navigate('/perfil', { replace: true });
          } catch (ex) {
            setErro(erroDe(ex));
            setSalvando(false);
            requestAnimationFrame(() => erroRef.current?.focus());
          }
        }}
      >
        <fieldset className="grid gap-3 rounded-xl border border-borda bg-superficie p-4">
          <legend className="sr-only">Foto (opcional)</legend>
          <div className="flex items-center gap-3.5">
            <Avatar pessoa={{ ...p, temFoto }} tamanho="grande" srcOverride={previaSrc} />
            <div className="grid gap-2">
              <label className="btn-tactil inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-lg border border-borda bg-fundo px-3 text-[0.84rem] font-bold text-forte">
                <span>Escolher foto</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Escolher foto"
                  className="sr-only"
                  onChange={async e => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const foto = await prepararFoto(f);
                      await api.put('/api/perfil/foto', { foto });
                      setTemFoto(true);
                      setPreviaSrc(foto);
                      qc.invalidateQueries({ queryKey: qk.meuPerfil });
                      await atualizarSessao();
                      avisar('Foto atualizada.');
                    } catch (ex) { avisar(erroDe(ex), true); }
                  }}
                />
              </label>
              {temFoto && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.del('/api/perfil/foto');
                      setTemFoto(false);
                      setPreviaSrc(null);
                      qc.invalidateQueries({ queryKey: qk.meuPerfil });
                      await atualizarSessao();
                      avisar('Foto removida.');
                    } catch (ex) { avisar(erroDe(ex), true); }
                  }}
                  className="w-fit text-[0.82rem] font-semibold text-erro"
                >
                  Remover foto
                </button>
              )}
            </div>
          </div>
        </fieldset>

        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Nome de exibição</span>
          <input
            type="text"
            maxLength={40}
            required
            value={nome}
            onChange={e => setNome(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte"
          />
        </label>

        <fieldset className="grid gap-2">
          <legend className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Instrumentos (inclusive voz)</legend>
          <div className="flex flex-wrap gap-1.5">
            {INSTRUMENTOS.map(i => {
              const marcado = instrumentos.includes(i);
              return (
                <label key={i} className="marcador relative cursor-pointer">
                  <input type="checkbox" checked={marcado} onChange={() => toggleInst(i)} className="sr-only" />
                  <span className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 text-[0.86rem] font-semibold ${
                    marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
                  }`}>
                    {marcado && <Check className="mr-1 h-3.5 w-3.5 flex-none" aria-hidden="true" />}{i}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <SeletorDisponibilidade valor={disponibilidade} aoMudar={setDisponibilidade} />

        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Experiência (opcional)</span>
          <textarea
            rows={3}
            maxLength={600}
            value={experiencia}
            onChange={e => setExperiencia(e.target.value)}
            className="w-full rounded-xl border border-borda bg-superficie p-3 text-forte"
          />
        </label>

        <label className="grid gap-1.5">
          <span className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Sobre você (opcional)</span>
          <textarea
            rows={3}
            maxLength={600}
            value={descricao}
            onChange={e => setDescricao(e.target.value)}
            className="w-full rounded-xl border border-borda bg-superficie p-3 text-forte"
          />
        </label>

        <fieldset className="grid gap-2">
          <legend className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">Links (opcional)</legend>
          <ul className="grid gap-2">
            {referencias.map((r, idx) => (
              <li key={idx} className="grid gap-2 rounded-xl border border-borda bg-superficie p-3">
                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label="Tipo do link"
                    value={r.tipo}
                    onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, tipo: e.target.value as 'referencia' | 'gravacao' } : x))}
                    className="min-h-[44px] flex-1 rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte"
                  >
                    <option value="referencia">Referência musical</option>
                    <option value="gravacao">Gravação própria</option>
                  </select>
                  <button type="button" aria-label="Remover link" onClick={() => setReferencias(prev => prev.filter((_, i) => i !== idx))} className="grid h-[44px] w-[44px] place-items-center text-erro">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input type="url" placeholder="https://…" aria-label="Link" value={r.url}
                  onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, url: e.target.value } : x))}
                  className="min-h-[44px] rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte" />
                <input type="text" placeholder="Descrição (opcional)" maxLength={80} aria-label="Descrição do link" value={r.titulo}
                  onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, titulo: e.target.value } : x))}
                  className="min-h-[44px] rounded-lg border border-borda bg-fundo px-2.5 text-[0.86rem] text-forte" />
              </li>
            ))}
          </ul>
          {referencias.length < 5 && (
            <button type="button" onClick={() => setReferencias(prev => [...prev, { tipo: 'gravacao', url: '', titulo: '' }])}
              className="btn-tactil min-h-[44px] rounded-xl border border-dashed border-borda px-3 text-[0.85rem] font-bold text-marca-texto">
              + Adicionar link
            </button>
          )}
        </fieldset>

        {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>}

        <button type="submit" disabled={salvando} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          Salvar perfil
        </button>
        <Link to="/perfil" className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte no-underline">
          Cancelar
        </Link>
      </form>
    </div>
  );
}
