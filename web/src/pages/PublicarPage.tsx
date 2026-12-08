// Publicar e editar anúncio (validação Zod compartilhada com o servidor).
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ESTILOS, INSTRUMENTOS } from '@shared/catalogo';
import { editarAnuncioSchema, publicarAnuncioSchema } from '@shared/schemas';
import type { AnuncioDetalhe, Referencia } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';

export function PublicarPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar, perguntarPush } = useAppUi();

  return (
    <div>
      <Link to="/meus-anuncios" className="mt-1.5 inline-flex min-h-11 items-center font-extrabold text-acento no-underline">‹ Meus anúncios</Link>
      <div className="grid justify-items-start gap-1.5 pb-2 pt-2">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Novo anúncio</h1>
      </div>
      <p className="mb-3 text-[0.92rem] text-suave">
        Começando do zero ou completando sua banda? Conte o som que procura e quais vagas estão abertas.
      </p>
      <FormularioAnuncio
        aoEnviar={async corpo => {
          const { id } = await api.post<{ id: number }>('/api/anuncios', corpo);
          qc.invalidateQueries({ queryKey: qk.meusAnuncios });
          qc.invalidateQueries({ queryKey: ['anuncios'] });
          avisar('Anúncio publicado no mural.');
          navigate(`/meus-anuncios/${id}`, { replace: true });
          perguntarPush('Quando alguém se candidatar ou escrever, o celular avisa você.', usuario?.id);
        }}
      />
    </div>
  );
}

export function EditarAnuncioPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { avisar } = useAppUi();

  const { data: a, isLoading, error } = useQuery({
    queryKey: qk.anuncio(id),
    queryFn: () => api.get<AnuncioDetalhe>('/api/anuncios/' + encodeURIComponent(id))
  });

  if (isLoading) return <SkeletonPagina />;
  if (error || !a || !a.souAutor) {
    return (
      <div className="grid gap-3 pt-4">
        <h1 className="text-[1.9rem] font-extrabold">Algo deu errado</h1>
        <p className="text-suave">{error ? erroDe(error) : 'Só quem publicou pode editar este anúncio.'}</p>
        <Link to="/meus-anuncios" className="font-bold text-acento underline">Voltar</Link>
      </div>
    );
  }

  return (
    <div>
      <Link to={`/meus-anuncios/${a.id}`} className="mt-1.5 inline-flex min-h-11 items-center font-extrabold text-acento no-underline">‹ Meu anúncio</Link>
      <div className="grid justify-items-start gap-1.5 pb-2 pt-2">
        <h1 tabIndex={-1} data-foco="" className="text-[1.9rem] font-extrabold leading-[1.08]">Editar anúncio</h1>
      </div>
      <p className="mb-3 text-[0.92rem] text-suave">
        Vagas e formação são ajustadas na tela do anúncio. Salvar conta como atualização.
      </p>
      <FormularioAnuncio
        anuncio={a}
        aoEnviar={async corpo => {
          await api.put(`/api/anuncios/${a.id}`, corpo);
          qc.invalidateQueries({ queryKey: qk.anuncio(a.id) });
          qc.invalidateQueries({ queryKey: qk.meusAnuncios });
          qc.invalidateQueries({ queryKey: ['anuncios'] });
          avisar('Alterações salvas.');
          navigate(`/meus-anuncios/${a.id}`, { replace: true });
        }}
      />
    </div>
  );
}

function FormularioAnuncio({ anuncio, aoEnviar }: { anuncio?: AnuncioDetalhe; aoEnviar: (corpo: Record<string, unknown>) => Promise<void> }) {
  const novo = !anuncio;
  const { avisar } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);

  const [titulo, setTitulo] = useState(anuncio?.titulo || '');
  const [formacaoAberta, setFormacaoAberta] = useState(anuncio?.formacaoAberta || false);
  const [vagas, setVagas] = useState<string[]>(['']);
  const [formacao, setFormacao] = useState<{ instrumento: string; nome: string }[]>([]);
  const [estilos, setEstilos] = useState<string[]>(anuncio?.estilos || []);
  const [descricao, setDescricao] = useState(anuncio?.descricao || '');
  const [referencias, setReferencias] = useState<Referencia[]>(anuncio?.referencias || []);
  const [objetivo, setObjetivo] = useState(anuncio?.objetivo || '');
  const [frequencia, setFrequencia] = useState(anuncio?.frequencia || '');
  const [horarios, setHorarios] = useState(anuncio?.horarios === 'A combinar' ? '' : (anuncio?.horarios || ''));
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const toggleEstilo = (e: string) => {
    setEstilos(prev => {
      if (prev.includes(e)) return prev.filter(x => x !== e);
      if (prev.length >= 5) { avisar('Escolha no máximo 5.'); return prev; }
      return [...prev, e];
    });
  };

  return (
    <form
      noValidate
      className="grid gap-3.5 pb-3"
      onSubmit={async e => {
        e.preventDefault();
        setErro('');
        const refsLimpas = referencias
          .map(r => ({ tipo: r.tipo, url: r.url.trim(), titulo: r.titulo.trim() }))
          .filter(r => r.url);
        const base = { titulo, estilos, descricao, objetivo, frequencia, horarios, referencias: refsLimpas };
        const corpo = novo
          ? {
              ...base,
              formacaoAberta,
              vagas: formacaoAberta ? [] : vagas.filter(Boolean),
              formacao: formacao.filter(i => i.instrumento || i.nome.trim())
            }
          : base;

        const valid = (novo ? publicarAnuncioSchema : editarAnuncioSchema).safeParse(corpo);
        if (!valid.success) {
          setErro(valid.error.issues[0]?.message || 'Confira os campos.');
          requestAnimationFrame(() => erroRef.current?.focus());
          return;
        }
        setEnviando(true);
        try {
          await aoEnviar(corpo);
        } catch (ex) {
          setErro(erroDe(ex));
          setEnviando(false);
          requestAnimationFrame(() => erroRef.current?.focus());
        }
      }}
    >
      <label className="grid gap-1">
        <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Nome da banda ou título</span>
        <input
          type="text"
          maxLength={80}
          required
          placeholder="Ex.: Trio de garagem"
          value={titulo}
          onChange={e => setTitulo(e.target.value)}
          className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
        />
      </label>

      {novo && (
        <>
          <fieldset className="grid gap-2.5">
            <legend className="mb-1 font-extrabold">Vagas que você procura</legend>
            <label className="flex min-h-12 items-center gap-3 rounded-[10px] border border-borda bg-cartao px-3 py-1.5">
              <input
                type="checkbox"
                checked={formacaoAberta}
                onChange={e => setFormacaoAberta(e.target.checked)}
                className="h-[22px] w-[22px] flex-none accent-acento"
              />
              <span>Formação em aberto (qualquer instrumento serve)</span>
            </label>

            {!formacaoAberta && (
              <div className="grid gap-2">
                <ul className="lista-editavel grid gap-2">
                  {vagas.map((v, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <select
                        aria-label={`Vaga ${idx + 1}`}
                        value={v}
                        onChange={e => setVagas(prev => prev.map((x, i) => i === idx ? e.target.value : x))}
                        className="min-h-[46px] flex-1 rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
                      >
                        <option value="">Escolha o instrumento</option>
                        {INSTRUMENTOS.map(inst => <option key={inst} value={inst}>{inst}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={() => setVagas(prev => prev.filter((_, i) => i !== idx))}
                        className="min-h-11 font-bold text-acento underline"
                      >
                        Remover
                      </button>
                    </li>
                  ))}
                </ul>
                {vagas.length < 10 && (
                  <button
                    type="button"
                    onClick={() => setVagas(prev => [...prev, ''])}
                    className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
                  >
                    + Adicionar vaga
                  </button>
                )}
              </div>
            )}
          </fieldset>

          <fieldset className="grid gap-2.5">
            <legend className="mb-1 font-extrabold">Quem já está (opcional)</legend>
            <p className="text-[0.92rem] text-suave">
              Começando sozinho? Inclua você aqui (e outros integrantes, se já houver). Ninguém precisa ter conta.
            </p>
            <ul className="lista-editavel grid gap-2">
              {formacao.map((f, idx) => (
                <li key={idx} className="flex items-center gap-2">
                  <div className="grid flex-1 grid-cols-2 gap-2">
                    <select
                      aria-label="Instrumento do integrante"
                      value={f.instrumento}
                      onChange={e => setFormacao(prev => prev.map((x, i) => i === idx ? { ...x, instrumento: e.target.value } : x))}
                      className="min-h-[46px] rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
                    >
                      <option value="">Instrumento</option>
                      {INSTRUMENTOS.map(inst => <option key={inst} value={inst}>{inst}</option>)}
                    </select>
                    <input
                      type="text"
                      placeholder="Nome"
                      maxLength={40}
                      aria-label="Nome do integrante"
                      value={f.nome}
                      onChange={e => setFormacao(prev => prev.map((x, i) => i === idx ? { ...x, nome: e.target.value } : x))}
                      className="min-h-[46px] rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormacao(prev => prev.filter((_, i) => i !== idx))}
                    className="min-h-11 font-bold text-acento underline"
                  >
                    Remover
                  </button>
                </li>
              ))}
            </ul>
            {formacao.length < 15 && (
              <button
                type="button"
                onClick={() => setFormacao(prev => [...prev, { instrumento: '', nome: '' }])}
                className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
              >
                + Adicionar integrante
              </button>
            )}
          </fieldset>
        </>
      )}

      <fieldset className="grid gap-2">
        <legend className="mb-1 font-extrabold">Estilos (até 5)</legend>
        <div className="flex flex-wrap gap-1.5">
          {ESTILOS.map(est => {
            const marcado = estilos.includes(est);
            return (
              <label key={est} className="marcador relative cursor-pointer">
                <input type="checkbox" checked={marcado} onChange={() => toggleEstilo(est)} className="sr-only" />
                <span className={`inline-flex min-h-10 items-center rounded-full border px-3 font-semibold ${
                  marcado ? 'border-tinta bg-tinta text-papel' : 'border-[#8b8170] bg-cartao text-tinta'
                }`}>
                  {marcado ? '✓ ' : ''}{est}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <label className="grid gap-1">
        <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">O que querem tocar</span>
        <textarea
          rows={4}
          maxLength={1000}
          required
          value={descricao}
          onChange={e => setDescricao(e.target.value)}
          className="w-full rounded-[10px] border border-[#8b8170] bg-cartao p-2.5"
        />
        <span className="text-[0.9rem] text-suave">Descreva o som com suas palavras: influências, clima, o que já fazem ou querem montar.</span>
      </label>

      <fieldset className="grid gap-2">
        <legend className="mb-1 font-extrabold">Links (opcional)</legend>
        <p className="text-[0.92rem] text-suave">Identifique se é referência musical ou gravação própria.</p>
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
                  inputMode="url"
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
              <button
                type="button"
                onClick={() => setReferencias(prev => prev.filter((_, i) => i !== idx))}
                className="min-h-11 font-bold text-acento underline"
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
        {referencias.length < 5 && (
          <button
            type="button"
            onClick={() => setReferencias(prev => [...prev, { tipo: 'referencia', url: '', titulo: '' }])}
            className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
          >
            + Adicionar link
          </button>
        )}
      </fieldset>

      <label className="grid gap-1">
        <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Objetivo</span>
        <input
          type="text"
          maxLength={120}
          required
          placeholder="Ex.: repertório autoral e shows em bares"
          value={objetivo}
          onChange={e => setObjetivo(e.target.value)}
          className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Frequência pretendida</span>
          <input
            type="text"
            maxLength={60}
            required
            list="frequencias"
            value={frequencia}
            onChange={e => setFrequencia(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">Horários</span>
          <input
            type="text"
            maxLength={120}
            placeholder="A combinar"
            value={horarios}
            onChange={e => setHorarios(e.target.value)}
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
          />
        </label>
      </div>
      <datalist id="frequencias">
        {['Semanal', 'Quinzenal', 'Mensal', 'Duas vezes por semana'].map(f => <option key={f} value={f} />)}
      </datalist>

      {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="font-bold text-[#8a1c1c]">{erro}</p>}

      <button
        type="submit"
        disabled={enviando}
        className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white disabled:bg-[#c9bfb0] disabled:text-[#3a3a3a]"
      >
        {novo ? 'Publicar anúncio' : 'Salvar alterações'}
      </button>
      <Link
        to={novo ? '/meus-anuncios' : `/meus-anuncios/${anuncio!.id}`}
        className="btn-tactil flex min-h-11 items-center justify-center rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta no-underline"
      >
        Cancelar
      </Link>
    </form>
  );
}
