// Tela Início: ação imediata acima da dobra — Próximo passo → Pós-ensaio sob demanda → Próximo ensaio enxuto → resumo Estou disponível.
import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, ChevronRight, Compass, MapPin, Plus, X } from 'lucide-react';
import type { Intencao } from '@shared/catalogo';
import type { ConversaResumo, Ensaio, MeuAnuncio, StatusPresenca } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { intencaoAdiada } from '../lib/intencao.ts';
import { escolherProximoPasso, proximoEnsaioDe, type Passo } from '../lib/proximoPasso.ts';
import { useAppUi } from '../lib/toast.tsx';
import { useEstouDisponivel } from '../components/CartaoEstouDisponivel.tsx';
import { EstadoErro } from '../components/Estados.tsx';
import { FolhaAgendarEnsaio } from '../components/FolhaAgendarEnsaio.tsx';
import { SeloPresenca } from '../components/SeloPresenca.tsx';
import { SeloSerie } from '../components/SeloSerie.tsx';
import { SkeletonPagina } from '../components/Skeleton.tsx';
import { formatarDataHora, formatarDiaDaSemana, formatarDuracao } from '@shared/tempo';
import { MuralPage } from './MuralPage.tsx';

const JANELA_POS_MS = 4 * 86_400_000;

function dispensadosSalvos(): number[] {
  try { return JSON.parse(localStorage.getItem('bandify_pos_dispensados') || '[]') as number[]; } catch { return []; }
}

export function InicioPage() {
  const { usuario, carregando } = useSessao();
  if (carregando) return <SkeletonPagina />;
  if (!usuario) return <MuralPage />;
  // Conta antiga, sem intenção: a pergunta aparece uma vez por conta neste aparelho (ticket 10). Contas -18 vão direto para Início.
  if (usuario.faixaEtaria !== 'menor' && !usuario.intencao && !intencaoAdiada(usuario.id)) return <Navigate to="/bem-vindo" replace />;
  return <InicioAutenticado intencao={usuario.intencao} ehMenor={usuario.faixaEtaria === 'menor'} />;
}

function InicioAutenticado({ intencao, ehMenor }: { intencao: Intencao | null; ehMenor: boolean }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [abrirAgendar, setAbrirAgendar] = useState(false);
  const [dispensados, setDispensados] = useState<number[]>(dispensadosSalvos);
  const [posAberto, setPosAberto] = useState(false);
  const [textoPos, setTextoPos] = useState('');

  const ensaiosQuery = useQuery({
    queryKey: qk.ensaios,
    queryFn: () => api.get<Ensaio[]>('/api/ensaios'),
    staleTime: 15_000
  });

  const bandasQuery = useQuery({
    queryKey: qk.meusAnuncios,
    queryFn: () => api.get<MeuAnuncio[]>('/api/meus-anuncios'),
    staleTime: 15_000
  });

  const conversasQuery = useQuery({
    queryKey: qk.conversas,
    queryFn: () => api.get<ConversaResumo[]>('/api/conversas'),
    enabled: !ehMenor,
    staleTime: 15_000
  });

  const agoraMs = Date.now();
  const dadosEnsaios = ensaiosQuery.data;
  const lista = useMemo(() => dadosEnsaios || [], [dadosEnsaios]);
  const bandas = (bandasQuery.data || []).filter(b => !b.removido);

  // 1. Último ensaio passado da minha banda dentro da janela de 4 dias
  const ultimoPassado = useMemo(() => {
    return lista
      .filter(e => {
        const fim = e.dataInicio + e.duracaoMin * 60_000;
        return e.podeGerir && fim < agoraMs && (agoraMs - fim) <= JANELA_POS_MS && !dispensados.includes(e.id);
      })
      .sort((a, b) => b.dataInicio - a.dataInicio)[0] || null;
  }, [lista, agoraMs, dispensados]);

  // 2. Próximo ensaio futuro (prioriza ensaio das minhas bandas; senão qualquer futuro confirmado)
  const proximoEnsaio = useMemo(() => proximoEnsaioDe(lista, agoraMs), [lista, agoraMs]);

  const dadosConversas = useMemo(() => (ehMenor ? [] : conversasQuery.data || []), [ehMenor, conversasQuery.data]);
  const ofertaQuery = useEstouDisponivel(!ehMenor);
  const ofertaAtiva = !ehMenor && !ofertaQuery.isLoading ? (ofertaQuery.data ?? null) : null;
  const convidarDisponivel = !ehMenor && !bandasQuery.isLoading && !ofertaQuery.isLoading && !ofertaAtiva && intencao === 'achar' && bandas.length === 0;
  const passos = useMemo(() => escolherProximoPasso({
    ensaios: lista,
    conversas: dadosConversas,
    bandas: bandasQuery.data || [],
    agora: agoraMs
  }), [lista, dadosConversas, bandasQuery.data, agoraMs]);
  const ensaioJaNoPasso = (passos.principal.tipo === 'proximo-ensaio' || passos.principal.tipo === 'responder-presenca')
    && passos.principal.ensaio.id === proximoEnsaio?.id;

  const consultasDoPasso = [ensaiosQuery, bandasQuery, conversasQuery];
  const erroDoPasso = consultasDoPasso.find(q => q.error)?.error ?? null;
  const tentarDeNovo = () => { for (const q of consultasDoPasso) if (q.error) void q.refetch(); };

  const dispensarPos = (id: number) => {
    const novos = [...new Set([...dispensados, id])];
    setDispensados(novos);
    try { localStorage.setItem('bandify_pos_dispensados', JSON.stringify(novos)); } catch { /* noop */ }
  };

  const notaMut = useMutation({
    mutationFn: ({ ensaioId, texto }: { ensaioId: number; texto: string }) =>
      api.post(`/api/ensaios/${ensaioId}/notas`, { momento: 'pos_ensaio', texto }),
    onSuccess: () => {
      setTextoPos('');
      setPosAberto(false);
      avisar('Pós-ensaio salvo em Ensaios → Histórico!');
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const presencaMut = useMutation({
    mutationFn: ({ ensaioId, status }: { ensaioId: number; status: StatusPresenca }) =>
      api.post(`/api/ensaios/${ensaioId}/presenca`, { status }),
    onSuccess: (_d, { status }) => {
      avisar(status === 'confirmado' ? 'Presença confirmada!' : 'Marcado como "Não vou".');
      qc.invalidateQueries({ queryKey: qk.ensaios });
      qc.invalidateQueries({ queryKey: qk.contagens });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const pautaProximo = proximoEnsaio ? proximoEnsaio.notas.filter(n => n.momento === 'pauta') : [];

  return (
    <div className="grid gap-3.5 pt-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 tabIndex={-1} data-foco="" className="text-[1.45rem] font-extrabold leading-tight text-forte">Início</h1>
          <p className="text-[0.8rem] text-suave">
            {bandas.length > 0 ? bandas.map(b => b.titulo).slice(0, 2).join(' · ') : 'Sua agenda e rotina musical'}
          </p>
        </div>
        {bandas.length > 0 && (
          <button
            type="button"
            onClick={() => setAbrirAgendar(true)}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-marca px-3.5 text-[0.84rem] font-bold text-sobre-marca"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Ensaio</span>
          </button>
        )}
      </div>

      {/* Sem Ensaios, Bandas ou Conversas, o próximo passo seria inventado: o erro aparece no lugar dele. */}
      {erroDoPasso ? (
        <EstadoErro mensagem={erroDe(erroDoPasso)} aoTentar={tentarDeNovo} />
      ) : (<>
        <ProximoPasso
          passo={passos.principal}
          carregando={ensaiosQuery.isLoading || conversasQuery.isLoading || bandasQuery.isLoading}
          intencao={intencao}
          ehMenor={ehMenor}
          enviando={presencaMut.isPending}
          aoResponder={(ensaioId, status) => presencaMut.mutate({ ensaioId, status })}
          aoAgendar={() => setAbrirAgendar(true)}
        />
        <OutrosPassos passos={passos.outros} />
      </>)}

      {/* Cartão enxuto do próximo ensaio (quando ainda não foi exibido no Próximo passo) */}
      {proximoEnsaio && !ensaioJaNoPasso && (() => {
        const confirmados = proximoEnsaio.participantes.filter(p => p.status === 'confirmado').length;
        return (
        <article className="card-compativel grid gap-3 rounded-2xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-marca-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-marca-texto">
              Próximo ensaio · {proximoEnsaio.banda.titulo}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {proximoEnsaio.salaId && proximoEnsaio.reservaStatus && (
                <span className={`rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${
                  proximoEnsaio.reservaStatus === 'aprovada'
                    ? 'bg-ok-tint text-ok'
                    : proximoEnsaio.reservaStatus === 'recusada'
                      ? 'bg-erro-tint text-erro'
                      : 'bg-aviso-tint text-aviso'
                }`}>
                  {proximoEnsaio.reservaStatus === 'aprovada' ? 'Sala aprovada' : proximoEnsaio.reservaStatus === 'recusada' ? 'Sala recusada' : 'Aguardando escola'}
                </span>
              )}
              <SeloPresenca status={proximoEnsaio.meuStatus} />
            </div>
          </div>

          <div>
            <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[1.02rem] font-bold text-forte">
              {proximoEnsaio.titulo}
              {proximoEnsaio.repete && <SeloSerie />}
            </h2>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem] text-suave">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {formatarDataHora(proximoEnsaio.dataInicio)} ({formatarDuracao(proximoEnsaio.duracaoMin)})
              </span>
              {proximoEnsaio.localTexto && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {proximoEnsaio.localTexto}
                </span>
              )}
              <span>{confirmados}/{proximoEnsaio.participantes.length} confirmados</span>
              {pautaProximo.length > 0 && (
                <span>{pautaProximo.length} {pautaProximo.length === 1 ? 'item' : 'itens'} na pauta</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={proximoEnsaio.meuStatus === 'confirmado'}
              onClick={() => presencaMut.mutate({ ensaioId: proximoEnsaio.id, status: 'confirmado' })}
              className={`btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg border px-3 text-[0.78rem] font-bold ${
                proximoEnsaio.meuStatus === 'confirmado'
                  ? 'border-ok bg-ok-tint text-ok'
                  : 'border-borda bg-fundo text-forte'
              }`}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              Vou
            </button>
            <button
              type="button"
              aria-pressed={proximoEnsaio.meuStatus === 'recusado'}
              onClick={() => presencaMut.mutate({ ensaioId: proximoEnsaio.id, status: 'recusado' })}
              className={`btn-tactil inline-flex min-h-[44px] items-center gap-1 rounded-lg border px-3 text-[0.78rem] font-bold ${
                proximoEnsaio.meuStatus === 'recusado'
                  ? 'border-erro bg-erro-tint text-erro'
                  : 'border-borda bg-fundo text-suave'
              }`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Não vou
            </button>
            <Link
              to={`/ensaios?ensaio=${proximoEnsaio.id}`}
              className="btn-tactil ml-auto inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-borda bg-fundo px-3 text-[0.78rem] font-bold text-forte no-underline"
            >
              <span>Abrir ensaio</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </article>
        );
      })()}

      {/* Pós-ensaio compacto (expande o campo só quando o músico clica em Anotar pós-ensaio) */}
      {ultimoPassado && (
        <article className="grid gap-2.5 rounded-2xl border border-ok bg-ok-tint/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-tint px-2.5 py-0.5 text-[0.75rem] font-bold text-ok">
                Como foi em {formatarDiaDaSemana(ultimoPassado.dataInicio)}?
              </span>
              <p className="mt-1 text-[0.82rem] text-suave">
                Pós-ensaio de <strong className="text-forte">{ultimoPassado.banda.titulo}</strong> (salvo em Ensaios).
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-expanded={posAberto}
                onClick={() => setPosAberto(v => !v)}
                className="btn-tactil min-h-[44px] rounded-xl border border-ok bg-superficie px-3 text-[0.8rem] font-bold text-ok"
              >
                {posAberto ? 'Fechar' : 'Anotar pós-ensaio'}
              </button>
              <button
                type="button"
                onClick={() => dispensarPos(ultimoPassado.id)}
                className="inline-flex min-h-[44px] items-center px-2 text-[0.8rem] font-semibold text-suave hover:text-forte"
              >
                Dispensar
              </button>
            </div>
          </div>
          {posAberto && (
            <form
              className="flex gap-2"
              onSubmit={e => {
                e.preventDefault();
                if (!textoPos.trim()) return;
                notaMut.mutate({ ensaioId: ultimoPassado.id, texto: textoPos.trim() });
              }}
            >
              <input
                type="text"
                aria-label="Anotação pós-ensaio"
                maxLength={300}
                value={textoPos}
                onChange={e => setTextoPos(e.target.value)}
                placeholder="Ex.: Ajustar virada na faixa 2..."
                className="min-h-[44px] flex-1 rounded-xl border border-borda bg-superficie px-3 text-[0.84rem] text-forte"
              />
              <button
                type="submit"
                disabled={notaMut.isPending || !textoPos.trim()}
                className="btn-tactil min-h-[44px] rounded-xl border border-ok bg-ok-tint px-3 text-[0.8rem] font-bold text-ok disabled:opacity-50"
              >
                Salvar
              </button>
            </form>
          )}
        </article>
      )}

      {/* Resumo compacto de 1 linha de Estou disponível (gestão completa fica em /perfil/preferencias) */}
      {ofertaAtiva && (
        <section
          aria-label="Estou disponível"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borda bg-superficie px-3.5 py-2.5"
        >
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-[0.86rem] font-bold text-forte">
              <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${ofertaAtiva.pausado ? 'bg-aviso' : 'bg-ok'}`} />
              <span>{ofertaAtiva.pausado ? 'Estou disponível (pausado)' : 'Você está disponível'}</span>
            </h2>
            <p className="truncate text-[0.8rem] text-suave">
              {ofertaAtiva.instrumentos.join(', ')} · {ofertaAtiva.regiao} · {ofertaAtiva.nivel}
            </p>
          </div>
          <Link
            to="/perfil/preferencias"
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1 text-[0.84rem] font-bold text-marca-texto no-underline"
          >
            <span>Gerenciar</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      )}

      {convidarDisponivel && (
        <Link
          to="/estou-disponivel"
          className="btn-tactil flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-dashed border-borda bg-superficie px-3.5 py-2.5 text-[0.86rem] text-suave no-underline hover:bg-alta"
        >
          <span>Quer receber convites de bandas? Ative <strong className="text-forte">Estou disponível</strong>.</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-marca-texto" aria-hidden="true" />
        </Link>
      )}

      <FolhaAgendarEnsaio aberto={abrirAgendar} aoFechar={() => setAbrirAgendar(false)} />
    </div>
  );
}

const FORMATO_CARTAO = 'cartaz grid gap-3 rounded-lg p-4';

function ProximoPasso({ passo, carregando, intencao, ehMenor, enviando, aoResponder, aoAgendar }: {
  passo: Passo;
  carregando: boolean;
  intencao: Intencao | null;
  ehMenor: boolean;
  enviando: boolean;
  aoResponder: (ensaioId: number, status: StatusPresenca) => void;
  aoAgendar: () => void;
}) {
  if (carregando) {
    return <div aria-hidden="true" className="h-[148px] animate-pulse rounded-lg border-2 border-borda bg-superficie" />;
  }
  const botaoPrimario = 'btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-marca px-4 text-[0.92rem] font-bold text-sobre-marca no-underline disabled:opacity-50';
  const botaoSecundario = 'btn-tactil inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border-2 border-forte bg-transparent px-4 text-[0.92rem] font-bold text-forte no-underline';
  const rotulo = <span className="selo-estado w-fit text-marca-texto">Próximo passo</span>;

  switch (passo.tipo) {
    case 'responder-presenca': {
      const e = passo.ensaio;
      return (
        <section aria-label="Próximo passo" className={FORMATO_CARTAO}>
          {rotulo}
          <div>
            <h2 className="font-display text-[1.25rem] font-semibold leading-tight text-forte">Você vai ao ensaio de {formatarDiaDaSemana(e.dataInicio)}?</h2>
            <p className="mt-1 text-[0.86rem] text-suave">
              {e.banda.titulo} · {formatarDataHora(e.dataInicio)}{e.localTexto ? ` · ${e.localTexto}` : ''}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={enviando} onClick={() => aoResponder(e.id, 'confirmado')} className={botaoPrimario}>
              <Check className="h-4 w-4" aria-hidden="true" /><span>Vou</span>
            </button>
            <button type="button" disabled={enviando} onClick={() => aoResponder(e.id, 'recusado')} className={botaoSecundario}>
              <X className="h-4 w-4" aria-hidden="true" /><span>Não vou</span>
            </button>
          </div>
        </section>
      );
    }
    case 'aprovado': {
      const convite = passo.conversa.origem === 'convite';
      return (
        <section aria-label="Próximo passo" className={FORMATO_CARTAO}>
          {rotulo}
          <div>
            <h2 className="font-display text-[1.25rem] font-semibold leading-tight text-forte">
              {passo.conversa.anuncio.titulo} {convite ? 'convidou você' : 'aprovou você'}
            </h2>
            <p className="mt-1 text-[0.86rem] text-suave">
              {convite
                ? 'A banda viu seu Estou disponível. Responda na Conversa ou diga que não tem interesse.'
                : 'Combine o próximo passo, como um tryout, na Conversa com a banda.'}
            </p>
          </div>
          <Link to={`/conversa/${passo.conversa.id}`} className={botaoPrimario}>Abrir conversa</Link>
        </section>
      );
    }
    case 'triar':
      return (
        <section aria-label="Próximo passo" className={FORMATO_CARTAO}>
          {rotulo}
          <div>
            <h2 className="font-display text-[1.25rem] font-semibold leading-tight text-forte">
              {passo.quantidade === 1 ? '1 candidatura espera você' : `${passo.quantidade} candidaturas esperam você`}
            </h2>
            <p className="mt-1 text-[0.86rem] text-suave">Aprove quem você quer ouvir tocar com a banda.</p>
          </div>
          <Link to={passo.anuncioId ? `/meus-anuncios/${passo.anuncioId}` : '/meus-anuncios'} className={botaoPrimario}>Ver candidatos</Link>
        </section>
      );
    case 'proximo-ensaio': {
      const e = passo.ensaio;
      const estaConfirmado = e.meuStatus === 'confirmado';
      return (
        <section aria-label="Próximo passo" className={FORMATO_CARTAO}>
          {rotulo}
          <div>
            <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-[1.25rem] font-semibold leading-tight text-forte">
              {e.titulo}
              {e.repete && <SeloSerie />}
            </h2>
            <p className="mt-1 text-[0.86rem] text-suave">
              {e.banda.titulo} · {formatarDataHora(e.dataInicio)}{e.localTexto ? ` · ${e.localTexto}` : ''}
              {estaConfirmado ? ' · Você vai' : ' · Você disse que não vai'}
            </p>
          </div>
          <Link to={`/ensaios?ensaio=${e.id}`} className={botaoPrimario}>Abrir ensaio</Link>
        </section>
      );
    }
    case 'marcar-ensaio':
      return (
        <section aria-label="Próximo passo" className={FORMATO_CARTAO}>
          {rotulo}
          <div>
            <h2 className="font-display text-[1.25rem] font-semibold leading-tight text-forte">Marque o próximo ensaio</h2>
            <p className="mt-1 text-[0.86rem] text-suave">{passo.banda.titulo} ainda não tem ensaio marcado. Quando marcar, todo mundo da banda recebe um aviso.</p>
          </div>
          <button type="button" onClick={aoAgendar} className={botaoPrimario}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Agendar ensaio</span>
          </button>
        </section>
      );
    case 'aguardando': {
      const outras = passo.quantidade - 1;
      return (
        <section aria-label="Próximo passo" className={FORMATO_CARTAO}>
          {rotulo}
          <div>
            <h2 className="font-display text-[1.25rem] font-semibold leading-tight text-forte">Aguardando a resposta de {passo.conversa.anuncio.titulo}</h2>
            <p className="mt-1 text-[0.86rem] text-suave">
              {outras > 0 ? `E de mais ${outras === 1 ? '1 banda' : `${outras} bandas`}. ` : ''}
              A banda decide se quer ouvir você tocar. Enquanto isso, veja outras bandas perto de você.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link to="/mural" className={botaoPrimario}><Compass className="h-4 w-4" aria-hidden="true" /><span>Ver o Mural</span></Link>
            <Link to={`/conversa/${passo.conversa.id}`} className={botaoSecundario}>Abrir conversa</Link>
          </div>
        </section>
      );
    }
    case 'comecar':
      return (
        <section aria-label="Próximo passo" className={FORMATO_CARTAO}>
          {rotulo}
          <div>
            <h2 className="font-display text-[1.25rem] font-semibold leading-tight text-forte">
              {ehMenor ? 'Comece pela sua banda na escola' : 'Comece pela sua banda ou pelo Mural'}
            </h2>
            <p className="mt-1 text-[0.86rem] text-suave">
              {ehMenor
                ? 'Monte uma banda fechada com colegas da escola para organizar ensaios e reservar salas.'
                : 'Monte uma banda para organizar ensaios, ou veja quem procura músicos perto de você.'}
            </p>
          </div>
          {ehMenor ? (
            <Link to="/publicar?modo=fechada" className={botaoPrimario}><Plus className="h-4 w-4" aria-hidden="true" /><span>Nova banda</span></Link>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {intencao === 'achar' ? (
                <>
                  <Link to="/mural" className={botaoPrimario}><Compass className="h-4 w-4" aria-hidden="true" /><span>Ver o Mural</span></Link>
                  <Link to="/publicar" className={botaoSecundario}><Plus className="h-4 w-4" aria-hidden="true" /><span>Nova banda</span></Link>
                </>
              ) : (
                <>
                  <Link to={intencao === 'organizar' ? '/publicar?modo=fechada' : '/publicar'} className={botaoPrimario}><Plus className="h-4 w-4" aria-hidden="true" /><span>Nova banda</span></Link>
                  <Link to="/mural" className={botaoSecundario}><Compass className="h-4 w-4" aria-hidden="true" /><span>Ver o Mural</span></Link>
                </>
              )}
            </div>
          )}
        </section>
      );
  }
}

// Demais pendências que não coube no cartão principal, em linhas compactas.
function OutrosPassos({ passos }: { passos: Passo[] }) {
  if (passos.length === 0) return null;
  return (
    <ul className="grid gap-2" aria-label="Outras pendências">
      {passos.map((p, i) => {
        if (p.tipo === 'aprovado') {
          return <LinhaPasso key={i} to={`/conversa/${p.conversa.id}`} texto={`${p.conversa.anuncio.titulo} ${p.conversa.origem === 'convite' ? 'convidou' : 'aprovou'} você`} acao="Abrir conversa" />;
        }
        if (p.tipo === 'triar') {
          return <LinhaPasso key={i} to={p.anuncioId ? `/meus-anuncios/${p.anuncioId}` : '/meus-anuncios'} texto={p.quantidade === 1 ? '1 candidatura espera você' : `${p.quantidade} candidaturas esperam você`} acao="Ver candidatos" />;
        }
        return null;
      })}
    </ul>
  );
}

function LinhaPasso({ to, texto, acao }: { to: string; texto: string; acao: string }) {
  return (
    <li>
      <Link to={to} className="btn-tactil flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-borda bg-superficie px-3.5 text-[0.88rem] font-semibold text-forte no-underline">
        <span className="truncate">{texto}</span>
        <span className="inline-flex flex-none items-center gap-1 text-marca-texto">{acao}<ChevronRight className="h-4 w-4" aria-hidden="true" /></span>
      </Link>
    </li>
  );
}
