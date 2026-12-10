// Publicar anúncio em Wizard guiado de 3 passos (Fluxo A) e Editar anúncio enxuto, com Zod compartilhado.
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { ESTILOS, INSTRUMENTOS, NIVEIS_VAGA, NIVEL_QUALQUER, type NivelVaga, type Regiao } from '@shared/catalogo';
import { editarAnuncioSchema, publicarAnuncioSchema } from '@shared/schemas';
import type { AnuncioDetalhe, Referencia } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';
import { RodapeAcao } from '../components/RodapeAcao.tsx';
import { SeletorRegiao } from '../components/SeletorRegiao.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';
import { CriarBandaFechada } from './CriarBandaFechadaPage.tsx';

const FREQUENCIAS_RAPIDAS = ['Semanal', 'Quinzenal', 'Fins de semana', 'A combinar'];
const OBJETIVOS_RAPIDOS = ['Tocar por diversão', 'Shows em bares', 'Projeto autoral', 'Cover / Tributo'];

// `?modo=fechada` é o caminho de quem veio "organizar a minha" (ticket 10); sem ele, o wizard completo com Vagas.
export function PublicarPage() {
  const [params] = useSearchParams();
  return params.get('modo') === 'fechada' ? <CriarBandaFechada /> : <PublicarVagas />;
}

function PublicarVagas() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { usuario } = useSessao();
  const { avisar, perguntarPush } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);

  const [passo, setPasso] = useState<1 | 2 | 3>(1);
  const [titulo, setTitulo] = useState('');
  const [estilos, setEstilos] = useState<string[]>([]);
  const [fechada, setFechada] = useState(false);
  const [formacaoAberta, setFormacaoAberta] = useState(false);
  const [regiao, setRegiao] = useState<Regiao | ''>(usuario?.regiao ?? '');
  const [vagas, setVagas] = useState<{ instrumento: string; nivel: NivelVaga }[]>([]);
  const [mostrarFormacao, setMostrarFormacao] = useState(false);
  const [formacao, setFormacao] = useState<{ instrumento: string; nome: string }[]>([]);
  const [frequencia, setFrequencia] = useState('Semanal');
  const [objetivo, setObjetivo] = useState('');
  const [horarios, setHorarios] = useState('');
  const [descricao, setDescricao] = useState('');
  const [mostrarLinks, setMostrarLinks] = useState(false);
  const [referencias, setReferencias] = useState<Referencia[]>([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const toggleEstilo = (e: string) => {
    setEstilos(prev => {
      if (prev.includes(e)) return prev.filter(x => x !== e);
      if (prev.length >= 5) { avisar('Escolha no máximo 5 estilos.'); return prev; }
      return [...prev, e];
    });
  };

  const toggleVaga = (inst: string) => {
    setVagas(prev => {
      if (prev.some(v => v.instrumento === inst)) return prev.filter(x => x.instrumento !== inst);
      if (prev.length >= 10) { avisar('Máximo de 10 vagas.'); return prev; }
      return [...prev, { instrumento: inst, nivel: NIVEL_QUALQUER }];
    });
  };

  const mudarNivelDaVaga = (inst: string, nivel: NivelVaga) => {
    setVagas(prev => prev.map(v => v.instrumento === inst ? { ...v, nivel } : v));
  };

  const avancar = () => {
    setErro('');
    if (passo === 1) {
      if (!titulo.trim()) {
        setErro('Dê um nome para a banda ou toque em "Ainda sem nome".');
        requestAnimationFrame(() => erroRef.current?.focus());
        return;
      }
      if (estilos.length === 0) {
        setErro('Escolha ao menos um estilo musical.');
        requestAnimationFrame(() => erroRef.current?.focus());
        return;
      }
      if (!regiao) {
        setErro('Escolha a Região onde a banda ensaia.');
        requestAnimationFrame(() => erroRef.current?.focus());
        return;
      }
      setPasso(2);
      window.scrollTo(0, 0);
      return;
    }
    if (passo === 2) {
      if (!fechada && !formacaoAberta && vagas.length === 0) {
        setErro('Escolha ao menos um instrumento, marque "Formação em aberto" ou escolha "Só gerenciar ensaios".');
        requestAnimationFrame(() => erroRef.current?.focus());
        return;
      }
      setPasso(3);
      window.scrollTo(0, 0);
    }
  };

  const publicar = async () => {
    setErro('');
    const refsLimpas = referencias
      .map(r => ({ tipo: r.tipo, url: r.url.trim(), titulo: r.titulo.trim() }))
      .filter(r => r.url);
    const corpo = {
      titulo,
      estilos,
      regiao: regiao || null,
      fechada,
      formacaoAberta: fechada ? false : formacaoAberta,
      vagas: (fechada || formacaoAberta) ? [] : vagas,
      formacao: formacao.filter(i => i.instrumento || i.nome.trim()),
      descricao,
      objetivo,
      frequencia,
      horarios,
      referencias: refsLimpas
    };
    const valid = publicarAnuncioSchema.safeParse(corpo);
    if (!valid.success) {
      setErro(valid.error.issues[0]?.message || 'Confira os campos.');
      requestAnimationFrame(() => erroRef.current?.focus());
      return;
    }
    setEnviando(true);
    try {
      const { id } = await api.post<{ id: number }>('/api/anuncios', corpo);
      qc.invalidateQueries({ queryKey: qk.meusAnuncios });
      qc.invalidateQueries({ queryKey: ['anuncios'] });
      avisar(fechada ? 'Banda criada! Agora você pode convidar integrantes e agendar ensaios.' : 'Anúncio publicado no mural.');
      navigate(`/meus-anuncios/${id}`, { replace: true });
      perguntarPush('Quando alguém se candidatar, confirmar presença ou escrever, o celular avisa você.', usuario?.id);
    } catch (ex) {
      setErro(erroDe(ex));
      setEnviando(false);
      requestAnimationFrame(() => erroRef.current?.focus());
    }
  };

  const titulosPasso = ['Sua banda e estilo', 'Quem você procura', 'Combinados e conferir'];
  const subtitulosPasso = [
    'Pode começar sem nome definido — dá pra editar depois.',
    'Toque nos instrumentos que faltam na banda.',
    'Escolha como pretendem ensaiar e veja como vai ficar.'
  ];

  return (
    <div className="grid gap-4 pb-6">
      {/* Topo do Wizard */}
      <div className="grid gap-2.5 pt-2">
        <div className="flex items-center justify-between">
          {passo > 1 ? (
            <button
              type="button"
              onClick={() => { setErro(''); setPasso(p => (p === 3 ? 2 : 1)); }}
              className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Voltar</span>
            </button>
          ) : (
            <Link to="/meus-anuncios" className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Cancelar</span>
            </Link>
          )}
          <span className="text-[0.8rem] font-bold text-suave">Passo {passo} de 3</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
          {[1, 2, 3].map(n => (
            <div key={n} className={`h-1.5 rounded-full transition-colors ${n <= passo ? 'bg-marca' : 'bg-alta'}`} />
          ))}
        </div>

        <div className="flex items-end gap-3 pt-1">
          <span aria-hidden="true" className="numero-passo">{passo}</span>
          <div className="min-w-0">
            <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-bold leading-tight text-forte">
              {titulosPasso[passo - 1]}
            </h1>
            <p className="mt-0.5 text-[0.86rem] text-suave">{subtitulosPasso[passo - 1]}</p>
          </div>
        </div>
      </div>

      {/* PASSO 1: Nome e Estilos */}
      {passo === 1 && (
        <div className="grid gap-5">
          <div className="grid gap-2">
            <label className="grid gap-1.5">
              <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Nome da banda ou título</span>
              <input
                type="text"
                maxLength={80}
                placeholder="Ex.: Trio de garagem"
                value={titulo}
                onChange={e => setTitulo(e.target.value)}
                className="min-h-12 w-full rounded-xl border border-borda bg-superficie px-3.5 py-2 text-[0.98rem] text-forte placeholder:text-suave/70"
              />
            </label>
            <button
              type="button"
              onClick={() => setTitulo('Ainda sem nome')}
              className="btn-tactil inline-flex min-h-[44px] w-fit items-center rounded-lg border border-borda bg-alta px-3 text-[0.82rem] font-semibold text-texto"
            >
              Usar “Ainda sem nome”
            </button>
          </div>

          <fieldset className="grid gap-2.5">
            <div className="flex items-center justify-between">
              <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Estilos (até 5)</legend>
              <span className="text-[0.78rem] text-suave">{estilos.length}/5</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {ESTILOS.map(est => {
                const marcado = estilos.includes(est);
                return (
                  <label key={est} className="marcador relative cursor-pointer">
                    <input type="checkbox" checked={marcado} onChange={() => toggleEstilo(est)} className="sr-only" />
                    <span className={`btn-tactil inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-[0.88rem] font-semibold ${
                      marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
                    }`}>
                      {marcado ? '✓ ' : ''}{est}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <SeletorRegiao rotulo="Região da banda" valor={regiao} aoMudar={setRegiao} vazio="Escolha a Região" ajuda="Onde vocês ensaiam. Aparece no anúncio e ajuda quem é da mesma Região a achar vocês." />
        </div>
      )}

      {/* PASSO 2: Como a banda começa (Vagas no Mural vs Banda fechada só para ensaios) */}
      {passo === 2 && (
        <div className="grid gap-5">
          <div className="grid gap-2">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={!fechada && !formacaoAberta}
                onClick={() => { setFechada(false); setFormacaoAberta(false); }}
                className={`btn-tactil grid gap-0.5 rounded-xl border p-3.5 text-left ${
                  !fechada && !formacaoAberta ? 'border-marca bg-marca-tint' : 'border-borda bg-superficie'
                }`}
              >
                <span className="text-[0.88rem] font-bold text-forte">Vagas específicas</span>
                <span className="text-[0.76rem] text-suave">Abrir vagas no Mural</span>
              </button>
              <button
                type="button"
                aria-pressed={!fechada && formacaoAberta}
                onClick={() => { setFechada(false); setFormacaoAberta(true); }}
                className={`btn-tactil grid gap-0.5 rounded-xl border p-3.5 text-left ${
                  !fechada && formacaoAberta ? 'border-marca bg-marca-tint' : 'border-borda bg-superficie'
                }`}
              >
                <span className="text-[0.88rem] font-bold text-forte">Formação em aberto</span>
                <span className="text-[0.76rem] text-suave">Qualquer instrumento</span>
              </button>
            </div>
            <button
              type="button"
              aria-pressed={fechada}
              onClick={() => { setFechada(true); setFormacaoAberta(false); }}
              className={`btn-tactil grid gap-0.5 rounded-xl border p-3.5 text-left ${
                fechada ? 'border-marca bg-marca-tint' : 'border-borda bg-superficie'
              }`}
            >
              <span className="text-[0.88rem] font-bold text-forte">Só gerenciar ensaios (banda fechada)</span>
              <span className="text-[0.76rem] text-suave">Não aparece no Mural agora — convide integrantes e use o calendário.</span>
            </button>
          </div>

          {fechada ? (
            <p className="rounded-xl border border-borda bg-superficie p-3.5 text-[0.86rem] text-suave">
              A banda fica pronta para convidar integrantes por link e agendar ensaios. Se precisar de músicos depois, basta abrir vagas na aba Bandas.
            </p>
          ) : !formacaoAberta ? (
            <fieldset className="grid gap-2">
              <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">
                Toque nas vagas abertas
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {INSTRUMENTOS.map(inst => {
                  const marcado = vagas.some(v => v.instrumento === inst);
                  return (
                    <button
                      key={inst}
                      type="button"
                      aria-pressed={marcado}
                      onClick={() => toggleVaga(inst)}
                      className={`btn-tactil flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[0.88rem] font-semibold ${
                        marcado ? 'border-marca bg-marca-tint text-forte' : 'border-borda bg-superficie text-texto'
                      }`}
                    >
                      <span className="truncate">{inst}</span>
                      <span className={`grid h-5 w-5 flex-none place-items-center rounded-full ${
                        marcado ? 'bg-marca text-sobre-marca' : 'bg-alta text-suave'
                      }`}>
                        {marcado ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
              {vagas.length > 0 && (
                <ul aria-label="Nível de cada vaga" className="grid gap-2 pt-2">
                  {vagas.map(v => (
                    <li key={v.instrumento} className="flex items-center justify-between gap-3 rounded-xl border border-borda bg-superficie px-3 py-1.5">
                      <span className="text-[0.88rem] font-semibold text-forte">{v.instrumento}</span>
                      <select
                        aria-label={`Nível da vaga de ${v.instrumento}`}
                        value={v.nivel}
                        onChange={e => mudarNivelDaVaga(v.instrumento, e.target.value as NivelVaga)}
                        className="min-h-[44px] rounded-xl border border-borda bg-fundo px-2.5 text-[0.88rem] text-forte"
                      >
                        {NIVEIS_VAGA.map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          ) : (
            <p className="rounded-xl border border-borda bg-superficie p-3.5 text-[0.88rem] text-suave">
              Quem se candidatar informa quais instrumentos toca, e você decide com quem conversar.
            </p>
          )}

          {/* Quem já está (opcional recolhível) */}
          <div className="rounded-xl border border-borda bg-superficie">
            <button
              type="button"
              aria-expanded={mostrarFormacao}
              onClick={() => setMostrarFormacao(v => !v)}
              className="flex min-h-12 w-full items-center justify-between px-3.5 text-[0.88rem] font-semibold text-forte"
            >
              <span>Quem já está na banda (opcional){formacao.length > 0 ? ` · ${formacao.length}` : ''}</span>
              <ChevronDown className={`h-4 w-4 text-suave transition-transform ${mostrarFormacao ? 'rotate-180' : ''}`} />
            </button>
            {mostrarFormacao && (
              <div className="grid gap-2.5 border-t border-borda p-3.5">
                <p className="text-[0.82rem] text-suave">
                  Inclua você ou quem já toca com você. Ninguém precisa ter conta.
                </p>
                <ul className="lista-editavel grid gap-2">
                  {formacao.map((f, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <div className="grid flex-1 grid-cols-2 gap-2">
                        <select
                          aria-label="Instrumento do integrante"
                          value={f.instrumento}
                          onChange={e => setFormacao(prev => prev.map((x, i) => i === idx ? { ...x, instrumento: e.target.value } : x))}
                          className="min-h-[44px] rounded-xl border border-borda bg-fundo px-2.5 text-[0.88rem] text-forte"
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
                          className="min-h-[44px] rounded-xl border border-borda bg-fundo px-2.5 text-[0.88rem] text-forte"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label="Remover integrante"
                        onClick={() => setFormacao(prev => prev.filter((_, i) => i !== idx))}
                        className="grid h-[44px] w-[44px] flex-none place-items-center rounded-lg text-erro"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                {formacao.length < 15 && (
                  <button
                    type="button"
                    onClick={() => setFormacao(prev => [...prev, { instrumento: usuario?.instrumentos[0] || '', nome: formacao.length === 0 ? (usuario?.nome || '') : '' }])}
                    className="btn-tactil min-h-[44px] rounded-xl border border-dashed border-borda px-3 text-[0.85rem] font-bold text-marca-texto"
                  >
                    + Adicionar integrante
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PASSO 3: Combinados, Descrição e Prévia */}
      {passo === 3 && (
        <div className="grid gap-4">
          <div className="grid gap-2">
            <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Frequência de ensaios</span>
            <div className="flex flex-wrap gap-1.5">
              {FREQUENCIAS_RAPIDAS.map(f => {
                const ativo = frequencia === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFrequencia(f)}
                    className={`btn-tactil min-h-[44px] rounded-lg border px-3 text-[0.84rem] font-semibold ${
                      ativo ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
                    }`}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              aria-label="Frequência pretendida"
              maxLength={60}
              placeholder="Ou digite outra frequência"
              value={frequencia}
              onChange={e => setFrequencia(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-[0.9rem] text-forte"
            />
          </div>

          <div className="grid gap-2">
            <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Objetivo principal</span>
            <div className="flex flex-wrap gap-1.5">
              {OBJETIVOS_RAPIDOS.map(o => {
                const ativo = objetivo === o;
                return (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setObjetivo(o)}
                    className={`btn-tactil min-h-[44px] rounded-lg border px-3 text-[0.84rem] font-semibold ${
                      ativo ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
                    }`}
                  >
                    {o}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              aria-label="Objetivo"
              maxLength={120}
              placeholder="Ex.: repertório autoral e shows em bares"
              value={objetivo}
              onChange={e => setObjetivo(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-[0.9rem] text-forte"
            />
          </div>

          <label className="grid gap-1.5">
            <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Horários (opcional)</span>
            <input
              type="text"
              maxLength={120}
              placeholder="A combinar (ex.: sábados à tarde)"
              value={horarios}
              onChange={e => setHorarios(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-[0.9rem] text-forte"
            />
          </label>

          <label className="grid gap-1.5">
            <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">O que querem tocar</span>
            <textarea
              rows={3}
              maxLength={1000}
              placeholder="Conte influências, clima dos ensaios e o som que querem montar..."
              value={descricao}
              onChange={e => setDescricao(e.target.value)}
              className="w-full rounded-xl border border-borda bg-superficie p-3 text-[0.9rem] text-forte"
            />
          </label>

          {/* Links opcionais recolhíveis */}
          <div className="rounded-xl border border-borda bg-superficie">
            <button
              type="button"
              aria-expanded={mostrarLinks}
              onClick={() => setMostrarLinks(v => !v)}
              className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-[0.86rem] font-semibold text-forte"
            >
              <span>Links e referências (opcional){referencias.length > 0 ? ` · ${referencias.length}` : ''}</span>
              <ChevronDown className={`h-4 w-4 text-suave transition-transform ${mostrarLinks ? 'rotate-180' : ''}`} />
            </button>
            {mostrarLinks && (
              <div className="grid gap-2.5 border-t border-borda p-3.5">
                <EditorReferencias referencias={referencias} setReferencias={setReferencias} />
              </div>
            )}
          </div>

          {/* Prévia ao vivo do card no mural */}
          <div className="grid gap-1.5 pt-1">
            <span className="text-[0.72rem] font-bold uppercase tracking-wider text-suave">Prévia no mural</span>
            <div className="grid gap-2 rounded-xl border border-marca/60 bg-superficie p-3.5">
              <div className="text-[1rem] font-bold text-forte">{titulo.trim() || 'Ainda sem nome'}</div>
              <div className="truncate text-[0.82rem] text-suave">
                {[estilos.join(', '), frequencia, objetivo || 'Objetivo'].filter(Boolean).join(' · ')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(formacaoAberta ? ['Qualquer instrumento'] : vagas.map(v => v.nivel === NIVEL_QUALQUER ? v.instrumento : `${v.instrumento} · ${v.nivel}`)).map((v, i) => (
                  <span key={i} className="rounded-md bg-marca-tint px-2 py-0.5 text-[0.78rem] font-semibold text-marca-texto">
                    + {v}
                  </span>
                ))}
              </div>
              {regiao && <div className="text-[0.8rem] text-suave">{regiao}</div>}
            </div>
          </div>
        </div>
      )}

      {erro && (
        <p ref={erroRef} tabIndex={-1} role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">
          {erro}
        </p>
      )}

      <RodapeAcao>
        {passo < 3 ? (
          <button
            type="button"
            onClick={avancar}
            className="btn-tactil min-h-12 w-full rounded-xl bg-marca px-4 font-bold text-sobre-marca"
          >
            Continuar
          </button>
        ) : (
          <button
            type="button"
            disabled={enviando}
            onClick={publicar}
            className="btn-tactil min-h-12 w-full rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50"
          >
            {enviando ? 'Publicando…' : 'Publicar anúncio'}
          </button>
        )}
      </RodapeAcao>
    </div>
  );
}

export function EditarAnuncioPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const erroRef = useRef<HTMLParagraphElement>(null);

  const { data: a, isLoading, error } = useQuery({
    queryKey: qk.anuncio(id),
    queryFn: () => api.get<AnuncioDetalhe>('/api/anuncios/' + encodeURIComponent(id))
  });

  if (isLoading) return <SkeletonPagina />;
  if (error || !a || !a.souAutor) {
    return (
      <div className="grid gap-3 pt-6">
        <h1 className="text-2xl font-bold text-forte">Algo deu errado</h1>
        <p className="text-suave">{error ? erroDe(error) : 'Só quem publicou pode editar este anúncio.'}</p>
        <Link to="/meus-anuncios" className="font-semibold text-marca-texto underline">Voltar</Link>
      </div>
    );
  }

  return (
    <FormularioEditar
      anuncio={a}
      erroRef={erroRef}
      aoSalvar={async corpo => {
        await api.put(`/api/anuncios/${a.id}`, corpo);
        qc.invalidateQueries({ queryKey: qk.anuncio(a.id) });
        qc.invalidateQueries({ queryKey: qk.meusAnuncios });
        qc.invalidateQueries({ queryKey: ['anuncios'] });
        avisar('Alterações salvas.');
        navigate(`/meus-anuncios/${a.id}`, { replace: true });
      }}
    />
  );
}

function FormularioEditar({
  anuncio: a, erroRef, aoSalvar
}: {
  anuncio: AnuncioDetalhe;
  erroRef: React.RefObject<HTMLParagraphElement | null>;
  aoSalvar: (corpo: Record<string, unknown>) => Promise<void>;
}) {
  const { avisar } = useAppUi();
  const [titulo, setTitulo] = useState(a.titulo);
  const [estilos, setEstilos] = useState<string[]>(a.estilos);
  const [descricao, setDescricao] = useState(a.descricao);
  const [referencias, setReferencias] = useState<Referencia[]>(a.referencias);
  const [regiao, setRegiao] = useState<Regiao | ''>(a.regiao ?? '');
  const [objetivo, setObjetivo] = useState(a.objetivo);
  const [frequencia, setFrequencia] = useState(a.frequencia);
  const [horarios, setHorarios] = useState(a.horarios === 'A combinar' ? '' : a.horarios);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const toggleEstilo = (e: string) => {
    setEstilos(prev => {
      if (prev.includes(e)) return prev.filter(x => x !== e);
      if (prev.length >= 5) { avisar('Escolha no máximo 5.'); return prev; }
      return [...prev, e];
    });
  };

  return (
    <div className="grid gap-4 pb-6">
      <div className="pt-2">
        <Link to={`/meus-anuncios/${a.id}`} className="inline-flex min-h-[44px] items-center gap-1 text-[0.9rem] font-semibold text-forte no-underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Meu anúncio</span>
        </Link>
        <h1 tabIndex={-1} data-foco="" className="mt-1 text-[1.45rem] font-bold text-forte">Editar anúncio</h1>
        <p className="mt-0.5 text-[0.84rem] text-suave">Vagas e integrantes ficam nas abas de Minha banda.</p>
      </div>

      <form
        noValidate
        className="grid gap-4"
        onSubmit={async e => {
          e.preventDefault();
          setErro('');
          const refsLimpas = referencias.map(r => ({ tipo: r.tipo, url: r.url.trim(), titulo: r.titulo.trim() })).filter(r => r.url);
          const corpo = { titulo, estilos, regiao: regiao || null, descricao, objetivo, frequencia, horarios, referencias: refsLimpas };
          const valid = editarAnuncioSchema.safeParse(corpo);
          if (!valid.success) {
            setErro(valid.error.issues[0]?.message || 'Confira os campos.');
            requestAnimationFrame(() => erroRef.current?.focus());
            return;
          }
          setSalvando(true);
          try { await aoSalvar(corpo); } catch (ex) {
            setErro(erroDe(ex));
            setSalvando(false);
            requestAnimationFrame(() => erroRef.current?.focus());
          }
        }}
      >
        <label className="grid gap-1.5">
          <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Nome da banda ou título</span>
          <input type="text" maxLength={80} required value={titulo} onChange={e => setTitulo(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        <fieldset className="grid gap-2">
          <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Estilos (até 5)</legend>
          <div className="flex flex-wrap gap-1.5">
            {ESTILOS.map(est => {
              const marcado = estilos.includes(est);
              return (
                <label key={est} className="marcador relative cursor-pointer">
                  <input type="checkbox" checked={marcado} onChange={() => toggleEstilo(est)} className="sr-only" />
                  <span className={`inline-flex min-h-[44px] items-center rounded-lg border px-3 text-[0.85rem] font-semibold ${
                    marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
                  }`}>
                    {marcado ? '✓ ' : ''}{est}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <SeletorRegiao rotulo="Região da banda" valor={regiao} aoMudar={setRegiao} vazio="Sem Região" />

        <label className="grid gap-1.5">
          <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">O que querem tocar</span>
          <textarea rows={4} maxLength={1000} required value={descricao} onChange={e => setDescricao(e.target.value)}
            className="w-full rounded-xl border border-borda bg-superficie p-3 text-forte" />
        </label>

        <label className="grid gap-1.5">
          <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Objetivo</span>
          <input type="text" maxLength={120} required value={objetivo} onChange={e => setObjetivo(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="grid gap-1.5">
            <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Frequência</span>
            <input type="text" maxLength={60} required value={frequencia} onChange={e => setFrequencia(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
          </label>
          <label className="grid gap-1.5">
            <span className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Horários</span>
            <input type="text" maxLength={120} placeholder="A combinar" value={horarios} onChange={e => setHorarios(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-forte" />
          </label>
        </div>

        <fieldset className="grid gap-2">
          <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Links (opcional)</legend>
          <EditorReferencias referencias={referencias} setReferencias={setReferencias} />
        </fieldset>

        {erro && <p ref={erroRef} tabIndex={-1} role="alert" className="rounded-xl bg-erro-tint px-3.5 py-2.5 text-[0.88rem] font-semibold text-erro">{erro}</p>}

        <button type="submit" disabled={salvando} className="btn-tactil min-h-12 rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          Salvar alterações
        </button>
        <Link to={`/meus-anuncios/${a.id}`} className="btn-tactil flex min-h-[44px] items-center justify-center rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte no-underline">
          Cancelar
        </Link>
      </form>
    </div>
  );
}

function EditorReferencias({
  referencias, setReferencias
}: {
  referencias: Referencia[];
  setReferencias: React.Dispatch<React.SetStateAction<Referencia[]>>;
}) {
  return (
    <div className="grid gap-2.5">
      <ul className="grid gap-2.5">
        {referencias.map((r, idx) => (
          <li key={idx} className="grid gap-2 rounded-xl border border-borda bg-fundo p-3">
            <div className="flex items-center justify-between gap-2">
              <select
                aria-label="Tipo do link"
                value={r.tipo}
                onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, tipo: e.target.value as 'referencia' | 'gravacao' } : x))}
                className="min-h-[44px] flex-1 rounded-lg border border-borda bg-superficie px-2.5 text-[0.86rem] text-forte"
              >
                <option value="referencia">Referência musical</option>
                <option value="gravacao">Gravação própria</option>
              </select>
              <button
                type="button"
                aria-label="Remover link"
                onClick={() => setReferencias(prev => prev.filter((_, i) => i !== idx))}
                className="grid h-[44px] w-[44px] place-items-center rounded-lg text-erro"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <input
              type="url"
              inputMode="url"
              placeholder="https://…"
              aria-label="Link"
              value={r.url}
              onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, url: e.target.value } : x))}
              className="min-h-[44px] rounded-lg border border-borda bg-superficie px-2.5 text-[0.86rem] text-forte"
            />
            <input
              type="text"
              placeholder="Descrição (opcional)"
              maxLength={80}
              aria-label="Descrição do link"
              value={r.titulo}
              onChange={e => setReferencias(prev => prev.map((x, i) => i === idx ? { ...x, titulo: e.target.value } : x))}
              className="min-h-[44px] rounded-lg border border-borda bg-superficie px-2.5 text-[0.86rem] text-forte"
            />
          </li>
        ))}
      </ul>
      {referencias.length < 5 && (
        <button
          type="button"
          onClick={() => setReferencias(prev => [...prev, { tipo: 'referencia', url: '', titulo: '' }])}
          className="btn-tactil min-h-[44px] rounded-xl border border-dashed border-borda px-3 text-[0.85rem] font-bold text-marca-texto"
        >
          + Adicionar link
        </button>
      )}
    </div>
  );
}
