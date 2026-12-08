// Perfil próprio, visualização de outros perfis (com bloqueio direto) e edição de perfil/foto.
import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { INSTRUMENTOS } from '@shared/catalogo';
import { editarPerfilSchema } from '@shared/schemas';
import type { ConversaResumo, PerfilMeu, PerfilPublico, Referencia } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAtualizarSessao, useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { prepararFoto } from '../lib/formato.ts';
import { Avatar } from '../components/Avatar.tsx';
import { SeloCandidatura } from '../components/SeloCandidatura.tsx';
import { FolhaConfirmar } from '../components/Folha.tsx';
import { FolhaDenuncia } from '../components/FolhaDenuncia.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';
import { ListaReferencias } from './AnuncioPage.tsx';

function CorpoPerfil({ p }: { p: PerfilPublico }) {
  return (
    <>
      <div className="grid justify-items-center gap-1.5 pb-1 pt-3 text-center">
        <Avatar pessoa={p} tamanho="grande" />
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">{p.nome}</h1>
        <div className="flex flex-wrap justify-center gap-1.5">
          {p.instrumentos.map(i => (
            <span key={i} className="rounded-md bg-tinta px-2.5 py-0.5 font-bold text-papel">{i}</span>
          ))}
        </div>
      </div>

      <h2 className="mb-1.5 mt-5 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Experiência</h2>
      <p className="whitespace-pre-wrap break-words">{p.experiencia || 'Não informada.'}</p>

      <h2 className="mb-1.5 mt-5 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Sobre</h2>
      <p className="whitespace-pre-wrap break-words">{p.descricao || 'Não informado.'}</p>

      {p.referencias.length > 0 && (
        <>
          <h2 className="mb-1.5 mt-5 text-[0.78rem] font-extrabold uppercase tracking-[0.14em] text-suave">Referências e gravações</h2>
          <ListaReferencias lista={p.referencias} />
        </>
      )}
    </>
  );
}

export function MeuPerfilPage() {
  const { usuario } = useSessao();
  const { data: p, isLoading } = useQuery({
    queryKey: qk.meuPerfil,
    queryFn: () => api.get<PerfilMeu>('/api/perfil'),
    staleTime: 30_000
  });

  if (isLoading || !p) return <SkeletonPagina />;
  return (
    <div className="grid gap-2">
      <CorpoPerfil p={p} />
      <p className="mt-3 rounded border-l-4 border-fita bg-cartao px-3 py-2">
        É assim que as bandas veem você quando você se candidata. Quem tem conta também vê seu perfil a partir dos seus anúncios. Não existe lista pública de pessoas.
      </p>
      <div className="mt-3 grid gap-2.5">
        <Link to="/perfil/editar" className="btn-tactil flex min-h-12 items-center justify-center rounded-[10px] bg-acento px-4 font-extrabold text-white no-underline">
          Editar perfil
        </Link>
        <Link to="/conta" className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
          Conta e notificações
        </Link>
        {usuario?.papel === 'admin' && (
          <Link to="/admin" className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
            Moderação
          </Link>
        )}
      </div>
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
      <div className="grid gap-3 pt-4">
        <h1 className="text-[1.9rem] font-extrabold">Não encontrado</h1>
        <p className="text-suave">{erroDe(perfilQuery.error)}</p>
        <Link to="/" className="font-bold text-acento underline">Voltar ao mural</Link>
      </div>
    );
  }

  const p = perfilQuery.data;
  const comEla = (convsQuery.data || []).filter(c => c.outro.id === p.id);

  return (
    <div className="grid gap-2">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mt-1.5 inline-flex min-h-11 w-fit items-center font-extrabold text-acento"
      >
        ‹ Voltar
      </button>

      <CorpoPerfil p={p} />

      {comEla.map(c => (
        <div key={c.id} className="mt-3 grid gap-2.5 rounded-[10px] border-2 border-tinta bg-cartao p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{c.anuncio.titulo}</strong>
            <SeloCandidatura estado={c.estadoCandidatura} />
          </div>
          <Link to={`/conversa/${c.id}`} className="btn-tactil flex min-h-12 items-center justify-center rounded-[10px] bg-acento px-4 font-extrabold text-white no-underline">
            Abrir conversa
          </Link>
        </div>
      ))}

      <p className="mt-2 text-[0.92rem] text-suave">Os perfis não ficam num diretório público.</p>

      <div className="flex flex-wrap items-center gap-2.5">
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
            className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
          >
            Desbloquear
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmarBloq(true)}
            className="btn-tactil min-h-11 rounded-[10px] border-2 border-acento bg-cartao px-4 font-extrabold text-acento"
          >
            Bloquear
          </button>
        )}
        <button
          type="button"
          onClick={() => setDenunciarAberto(true)}
          className="min-h-11 font-bold text-acento underline"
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
    <div>
      <Link to="/perfil" className="mt-1.5 inline-flex min-h-11 items-center font-extrabold text-acento no-underline">‹ Meu perfil</Link>
      <div className="grid justify-items-start gap-1 pb-2 pt-1">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Editar perfil</h1>
      </div>

      <form
        className="grid gap-3.5 pb-4"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          const refs = referencias.map(r => ({ tipo: r.tipo, url: r.url.trim(), titulo: r.titulo.trim() })).filter(r => r.url);
          const corpo = { nome, instrumentos, descricao, experiencia, referencias: refs };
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
        <fieldset className="grid gap-2.5">
          <legend className="mb-1 font-extrabold">Foto (opcional)</legend>
          <div className="flex items-center gap-3">
            <Avatar pessoa={{ ...p, temFoto }} tamanho="grande" srcOverride={previaSrc} />
          </div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Escolher foto"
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
              className="inline-flex min-h-11 w-fit items-center font-bold text-acento underline"
            >
              Remover foto
            </button>
          )}
        </fieldset>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Nome de exibição</span>
          <input
            type="text"
            maxLength={40}
            required
            value={nome}
            onChange={e => setNome(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
          />
        </label>

        <fieldset className="grid gap-2">
          <legend className="mb-1 font-extrabold">Instrumentos (inclusive voz)</legend>
          <div className="flex flex-wrap gap-1.5">
            {INSTRUMENTOS.map(i => {
              const marcado = instrumentos.includes(i);
              return (
                <label key={i} className="marcador relative cursor-pointer">
                  <input type="checkbox" checked={marcado} onChange={() => toggleInst(i)} className="sr-only" />
                  <span className={`inline-flex min-h-10 items-center rounded-full border px-3 font-semibold ${
                    marcado ? 'border-tinta bg-tinta text-papel' : 'border-[#8b8170] bg-cartao text-tinta'
                  }`}>
                    {marcado ? '✓ ' : ''}{i}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Experiência (opcional)</span>
          <textarea
            rows={3}
            maxLength={600}
            value={experiencia}
            onChange={e => setExperiencia(e.target.value)}
            className="w-full rounded-[10px] border border-[#8b8170] bg-cartao p-2.5"
          />
        </label>

        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Sobre você (opcional)</span>
          <textarea
            rows={3}
            maxLength={600}
            value={descricao}
            onChange={e => setDescricao(e.target.value)}
            className="w-full rounded-[10px] border border-[#8b8170] bg-cartao p-2.5"
          />
        </label>

        <fieldset className="grid gap-2">
          <legend className="mb-1 font-extrabold">Links (opcional)</legend>
          <p className="text-[0.92rem] text-suave">Não precisa ter gravações nem banda.</p>
          <ul className="grid gap-2">
            {referencias.map((r, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <div className="grid flex-1 gap-2">
                  <select
                    aria-label="Tipo do link"
                    value={r.tipo}
                    onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, tipo: e.target.value as 'referencia' | 'gravacao' } : x))}
                    className="min-h-[46px] rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
                  >
                    <option value="referencia">Referência musical</option>
                    <option value="gravacao">Gravação própria</option>
                  </select>
                  <input
                    type="url"
                    placeholder="https://…"
                    aria-label="Link"
                    value={r.url}
                    onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, url: e.target.value } : x))}
                    className="min-h-[46px] rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
                  />
                  <input
                    type="text"
                    placeholder="Descrição (opcional)"
                    maxLength={80}
                    aria-label="Descrição do link"
                    value={r.titulo}
                    onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, titulo: e.target.value } : x))}
                    className="min-h-[46px] rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
                  />
                </div>
                <button type="button" onClick={() => setReferencias(prev => prev.filter((_, i) => i !== idx))} className="min-h-11 font-bold text-acento underline">
                  Remover
                </button>
              </li>
            ))}
          </ul>
          {referencias.length < 5 && (
            <button
              type="button"
              onClick={() => setReferencias(prev => [...prev, { tipo: 'gravacao', url: '', titulo: '' }])}
              className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
            >
              + Adicionar link
            </button>
          )}
        </fieldset>

        {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="font-bold text-[#8a1c1c]">{erro}</p>}

        <button type="submit" disabled={salvando} className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white">
          Salvar perfil
        </button>
        <Link to="/perfil" className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline">
          Cancelar
        </Link>
      </form>
    </div>
  );
}
