// Repertório leve da Banda: lista com status, links externos (YouTube/Cifra Club/Spotify) e ponte 1-toque para a Pauta.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { Ensaio, LinkMusica, MusicaRepertorio, RespostaRepertorio, StatusMusica } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useAppUi } from '../lib/toast.tsx';
import { detectarPlataforma, rotuloReferencia } from '../lib/referencias.ts';
import { Folha, FolhaConfirmar } from './Folha.tsx';
import { MenuAcoes, type ItemMenu } from './MenuAcoes.tsx';
import { SkeletonLista } from './Skeleton.tsx';
import { EstadoErro, EstadoVazio } from './Estados.tsx';

export const ROTULO_STATUS_MUSICA: Record<StatusMusica, string> = {
  para_tirar: 'Para tirar',
  ensaiando: 'Ensaiando',
  pronta: 'Pronta'
};

export const CLASSE_STATUS_MUSICA: Record<StatusMusica, string> = {
  para_tirar: 'bg-alta text-suave',
  ensaiando: 'bg-aviso-tint text-aviso',
  pronta: 'bg-ok-tint text-ok'
};

type FiltroStatus = 'todas' | StatusMusica;

const FILTROS: { id: FiltroStatus; rotulo: string }[] = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'ensaiando', rotulo: 'Ensaiando' },
  { id: 'para_tirar', rotulo: 'Para tirar' },
  { id: 'pronta', rotulo: 'Prontas' }
];

function FiltrosStatusRepertorio({
  valor,
  aoMudar,
  rotuloAria
}: {
  valor: FiltroStatus;
  aoMudar: (novo: FiltroStatus) => void;
  rotuloAria: string;
}) {
  return (
    <div role="group" aria-label={rotuloAria} className="flex flex-wrap gap-1.5">
      {FILTROS.map(f => (
        <button
          key={f.id}
          type="button"
          aria-pressed={valor === f.id}
          onClick={() => aoMudar(f.id)}
          className={`btn-tactil min-h-[44px] rounded-xl border px-3 text-[0.82rem] font-bold transition-colors ${
            valor === f.id
              ? 'border-marca bg-marca-tint text-marca-texto'
              : 'border-borda bg-superficie text-suave hover:bg-alta hover:text-forte'
          }`}
        >
          {f.rotulo}
        </button>
      ))}
    </div>
  );
}

export function LinksMusicaChips({ links }: { links: LinkMusica[] }) {
  if (!links.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 pt-0.5">
      {links.map((link, i) => {
        const plataforma = detectarPlataforma(link.url);
        const rotulo = link.rotulo.trim()
          ? `${plataforma}: ${link.rotulo.trim()}`
          : (plataforma !== 'Link' ? plataforma : rotuloReferencia(link.url, ''));
        return (
          <a
            key={`${link.url}-${i}`}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-borda bg-superficie px-3 text-[0.8rem] font-semibold text-marca-texto no-underline hover:bg-alta"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-[200px] truncate">{rotulo}</span>
          </a>
        );
      })}
    </div>
  );
}

export function SecaoRepertorioBanda({ bandaId }: { bandaId: number }) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [filtro, setFiltro] = useState<FiltroStatus>('todas');
  const [modalForm, setModalForm] = useState<'nova' | MusicaRepertorio | null>(null);
  const [removerAlvo, setRemoverAlvo] = useState<MusicaRepertorio | null>(null);

  const repQuery = useQuery({
    queryKey: qk.repertorio(bandaId),
    queryFn: () => api.get<RespostaRepertorio>(`/api/anuncios/${bandaId}/repertorio`),
    staleTime: 10_000
  });

  const ensaiosQuery = useQuery({
    queryKey: qk.ensaios,
    queryFn: () => api.get<Ensaio[]>('/api/ensaios'),
    staleTime: 15_000
  });

  const proximoEnsaio = (() => {
    const agoraMs = Date.now();
    return (ensaiosQuery.data || [])
      .filter(e => e.banda.id === bandaId && e.dataInicio + e.duracaoMin * 60_000 > agoraMs)
      .sort((a, b) => a.dataInicio - b.dataInicio)[0] ?? null;
  })();

  const statusMut = useMutation({
    mutationFn: ({ musicaId, status }: { musicaId: number; status: StatusMusica }) =>
      api.patch<MusicaRepertorio>(`/api/anuncios/${bandaId}/repertorio/${musicaId}`, { status }),
    onSuccess: m => {
      avisar(`"${m.titulo}" marcada como ${ROTULO_STATUS_MUSICA[m.status]}.`);
      qc.invalidateQueries({ queryKey: qk.repertorio(bandaId) });
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const removerMut = useMutation({
    mutationFn: (musicaId: number) => api.del(`/api/anuncios/${bandaId}/repertorio/${musicaId}`),
    onSuccess: () => {
      avisar('Música removida do repertório.');
      setRemoverAlvo(null);
      qc.invalidateQueries({ queryKey: qk.repertorio(bandaId) });
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const levarPautaMut = useMutation({
    mutationFn: ({ ensaioId, musicaId }: { ensaioId: number; musicaId: number }) =>
      api.post<{ id: number; jaExistia?: boolean }>(`/api/ensaios/${ensaioId}/notas`, { momento: 'pauta', musicaId }),
    onSuccess: res => {
      avisar(res.jaExistia ? 'Essa música já está na pauta do próximo ensaio.' : 'Música levada para a pauta do próximo ensaio.');
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  if (repQuery.isLoading) return <SkeletonLista n={2} />;
  if (repQuery.isError || !repQuery.data) {
    return (
      <EstadoErro
        mensagem={erroDe(repQuery.error)}
        aoTentar={() => void repQuery.refetch()}
      />
    );
  }

  const { musicas, resumo } = repQuery.data;
  const filtradas = filtro === 'todas' ? musicas : musicas.filter(m => m.status === filtro);

  return (
    <section aria-label="Repertório da banda" className="grid gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[1rem] font-bold text-forte">Repertório ({resumo.total})</h2>
          <p className="text-[0.82rem] text-suave">
            {resumo.prontas} pronta(s) · {resumo.ensaiando} ensaiando · {resumo.paraTirar} para tirar
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalForm('nova')}
          className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-marca px-3.5 text-[0.86rem] font-bold text-sobre-marca"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Adicionar música
        </button>
      </div>

      {musicas.length > 0 && (
        <FiltrosStatusRepertorio valor={filtro} aoMudar={setFiltro} rotuloAria="Filtrar repertório" />
      )}

      {musicas.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma música no repertório"
          texto="Cadastre as músicas que a banda vai tirar ou ensaiar (com links do YouTube ou Cifra Club) para levar à pauta em 1 toque."
        >
          <button
            type="button"
            onClick={() => setModalForm('nova')}
            className="btn-tactil inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-marca px-4 text-[0.88rem] font-bold text-sobre-marca"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Adicionar primeira música
          </button>
        </EstadoVazio>
      ) : filtradas.length === 0 ? (
        <div className="grid gap-2 rounded-xl border border-borda bg-superficie p-4 text-[0.88rem] text-suave">
          <p>Nenhuma música neste filtro.</p>
          <button
            type="button"
            onClick={() => setFiltro('todas')}
            className="btn-tactil min-h-[44px] w-fit rounded-xl border border-borda bg-fundo px-3.5 text-[0.82rem] font-bold text-forte"
          >
            Ver todas
          </button>
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {filtradas.map(m => {
            const outrosStatus = (['para_tirar', 'ensaiando', 'pronta'] as StatusMusica[]).filter(s => s !== m.status);
            const itensMenu: ItemMenu[] = [
              ...outrosStatus.map(s => ({
                rotulo: `Marcar como ${ROTULO_STATUS_MUSICA[s]}`,
                aoEscolher: () => statusMut.mutate({ musicaId: m.id, status: s })
              })),
              ...(proximoEnsaio ? [{
                rotulo: 'Levar pro próximo ensaio',
                aoEscolher: () => levarPautaMut.mutate({ ensaioId: proximoEnsaio.id, musicaId: m.id })
              }] : []),
              { rotulo: 'Editar música', aoEscolher: () => setModalForm(m) },
              ...(m.podeRemover ? [{ rotulo: 'Remover música', aoEscolher: () => setRemoverAlvo(m), perigo: true }] : [])
            ];

            return (
              <li key={m.id} className="grid gap-2 rounded-xl border border-borda bg-superficie p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="grid min-w-0 gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[0.98rem] text-forte">{m.titulo}</strong>
                      <span className={`rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${CLASSE_STATUS_MUSICA[m.status]}`}>
                        {ROTULO_STATUS_MUSICA[m.status]}
                      </span>
                    </div>
                    {m.artista && <p className="text-[0.84rem] text-suave">{m.artista}</p>}
                  </div>
                  <MenuAcoes rotulo={`Ações para ${m.titulo}`} itens={itensMenu} />
                </div>

                {m.tom && (
                  <p className="rounded-lg bg-alta px-3 py-1.5 text-[0.82rem] text-texto">{m.tom}</p>
                )}

                <LinksMusicaChips links={m.links} />
              </li>
            );
          })}
        </ul>
      )}

      {modalForm && (
        <FolhaMusicaRepertorio
          bandaId={bandaId}
          musica={modalForm === 'nova' ? null : modalForm}
          aoFechar={() => setModalForm(null)}
        />
      )}

      {removerAlvo && (
        <FolhaConfirmar
          titulo={`Remover "${removerAlvo.titulo}"?`}
          mensagem="A música sai do repertório. Itens já colocados na pauta de ensaios mantêm o texto."
          textoConfirmar={removerMut.isPending ? 'Removendo...' : 'Remover música'}
          perigo
          carregando={removerMut.isPending}
          aoConfirmar={() => removerMut.mutate(removerAlvo.id)}
          aoCancelar={() => setRemoverAlvo(null)}
        />
      )}
    </section>
  );
}

function FolhaMusicaRepertorio({
  bandaId,
  musica,
  aoFechar
}: {
  bandaId: number;
  musica: MusicaRepertorio | null;
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [titulo, setTitulo] = useState(musica?.titulo ?? '');
  const [artista, setArtista] = useState(musica?.artista ?? '');
  const [status, setStatus] = useState<StatusMusica>(musica?.status ?? 'para_tirar');
  const [tom, setTom] = useState(musica?.tom ?? '');
  const [links, setLinks] = useState<LinkMusica[]>(musica?.links.length ? musica.links : [{ url: '', rotulo: '' }]);

  const salvarMut = useMutation({
    mutationFn: () => {
      const linksLimpos = links
        .map(l => ({ url: l.url.trim(), rotulo: l.rotulo.trim() }))
        .filter(l => l.url !== '');
      const corpo = { titulo, artista, status, tom, links: linksLimpos };
      return musica
        ? api.patch<MusicaRepertorio>(`/api/anuncios/${bandaId}/repertorio/${musica.id}`, corpo)
        : api.post<MusicaRepertorio>(`/api/anuncios/${bandaId}/repertorio`, corpo);
    },
    onSuccess: m => {
      avisar(musica ? `"${m.titulo}" atualizada.` : `"${m.titulo}" adicionada ao repertório.`);
      qc.invalidateQueries({ queryKey: qk.repertorio(bandaId) });
      qc.invalidateQueries({ queryKey: qk.ensaios });
      aoFechar();
    },
    onError: e => avisar(erroDe(e), true)
  });

  const atualizarLink = (i: number, campo: keyof LinkMusica, valor: string) => {
    setLinks(prev => prev.map((l, idx) => (idx === i ? { ...l, [campo]: valor } : l)));
  };

  return (
    <Folha titulo={musica ? 'Editar música' : 'Nova música no repertório'} aoFechar={aoFechar}>
      <form
        className="grid gap-3"
        onSubmit={e => {
          e.preventDefault();
          if (!salvarMut.isPending) salvarMut.mutate();
        }}
      >
        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>Nome da música</span>
          <input
            type="text"
            required
            maxLength={100}
            autoFocus
            value={titulo}
            onChange={e => setTitulo(e.target.value)}
            placeholder="Ex.: Tempo Perdido"
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          />
        </label>

        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>Artista (opcional)</span>
          <input
            type="text"
            maxLength={80}
            value={artista}
            onChange={e => setArtista(e.target.value)}
            placeholder="Ex.: Legião Urbana"
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          />
        </label>

        <div className="grid gap-1.5">
          <span className="text-[0.8rem] font-bold text-forte">Status</span>
          <div role="group" aria-label="Status da música" className="grid grid-cols-3 gap-1.5">
            {(['para_tirar', 'ensaiando', 'pronta'] as StatusMusica[]).map(s => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => setStatus(s)}
                className={`btn-tactil min-h-[44px] rounded-xl border px-2 text-[0.8rem] font-bold ${
                  status === s
                    ? 'border-marca bg-marca-tint text-marca-texto'
                    : 'border-borda bg-fundo text-suave hover:bg-alta'
                }`}
              >
                {ROTULO_STATUS_MUSICA[s]}
              </button>
            ))}
          </div>
        </div>

        <label className="grid gap-1 text-[0.8rem] font-bold text-forte">
          <span>Tom ou observação (opcional)</span>
          <input
            type="text"
            maxLength={200}
            value={tom}
            onChange={e => setTom(e.target.value)}
            placeholder="Ex.: Em · entrar na virada da bateria"
            className="min-h-[44px] rounded-xl border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
          />
        </label>

        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[0.8rem] font-bold text-forte">Links (YouTube, Cifra Club, Spotify · até 2)</span>
            {links.length < 2 && (
              <button
                type="button"
                onClick={() => setLinks(prev => [...prev, { url: '', rotulo: '' }])}
                className="btn-tactil min-h-[44px] px-2 text-[0.8rem] font-bold text-marca-texto"
              >
                + 2º link
              </button>
            )}
          </div>
          {links.map((l, i) => (
            <div key={i} className="grid gap-1.5 rounded-xl border border-borda bg-alta p-2.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  aria-label={`URL do link ${i + 1}`}
                  maxLength={500}
                  value={l.url}
                  onChange={e => atualizarLink(i, 'url', e.target.value)}
                  placeholder="https://www.cifraclub.com.br/..."
                  className="min-h-[44px] flex-1 rounded-lg border border-borda bg-superficie px-3 text-[0.85rem] text-forte"
                />
                {links.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remover link ${i + 1}`}
                    onClick={() => setLinks(prev => prev.filter((_, idx) => idx !== i))}
                    className="btn-tactil grid h-[44px] w-[44px] flex-none place-items-center rounded-lg border border-borda bg-superficie text-erro"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <input
                type="text"
                aria-label={`Descrição do link ${i + 1}`}
                maxLength={60}
                value={l.rotulo}
                onChange={e => atualizarLink(i, 'rotulo', e.target.value)}
                placeholder="Descrição opcional (ex.: Cifra, Áudio ao vivo)"
                className="min-h-[44px] rounded-lg border border-borda bg-superficie px-3 text-[0.84rem] text-forte"
              />
            </div>
          ))}
        </div>

        <div className="grid gap-2 pt-1">
          <button
            type="submit"
            disabled={salvarMut.isPending}
            className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50"
          >
            {salvarMut.isPending ? 'Salvando...' : (musica ? 'Salvar alterações' : 'Adicionar música')}
          </button>
          <button
            type="button"
            onClick={aoFechar}
            className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
          >
            Cancelar
          </button>
        </div>
      </form>
    </Folha>
  );
}

export function FolhaEscolherMusicaRepertorio({
  bandaId,
  ensaioId,
  jaNaPautaIds,
  aoFechar
}: {
  bandaId: number;
  ensaioId: number;
  jaNaPautaIds: Set<number>;
  aoFechar: () => void;
}) {
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [filtro, setFiltro] = useState<FiltroStatus>('todas');
  const [adicionadas, setAdicionadas] = useState<Set<number>>(() => new Set());

  const repQuery = useQuery({
    queryKey: qk.repertorio(bandaId),
    queryFn: () => api.get<RespostaRepertorio>(`/api/anuncios/${bandaId}/repertorio`)
  });

  const addMut = useMutation({
    mutationFn: (m: MusicaRepertorio) =>
      api.post(`/api/ensaios/${ensaioId}/notas`, { momento: 'pauta', musicaId: m.id }),
    onSuccess: (_res, m) => {
      setAdicionadas(prev => new Set([...prev, m.id]));
      avisar(`"${m.titulo}" adicionada à pauta.`);
      qc.invalidateQueries({ queryKey: qk.ensaios });
    },
    onError: e => avisar(erroDe(e), true)
  });

  const musicas = repQuery.data?.musicas || [];
  const filtradas = filtro === 'todas' ? musicas : musicas.filter(m => m.status === filtro);

  return (
    <Folha titulo="Adicionar do repertório" aoFechar={aoFechar}>
      {repQuery.isLoading ? (
        <SkeletonLista n={2} />
      ) : repQuery.isError ? (
        <EstadoErro mensagem={erroDe(repQuery.error)} aoTentar={() => void repQuery.refetch()} />
      ) : musicas.length === 0 ? (
        <div className="grid gap-3 py-2 text-[0.88rem] text-suave">
          <p>Esta banda ainda não tem músicas no repertório.</p>
          <Link
            to={`/meus-anuncios/${bandaId}?aba=repertorio`}
            onClick={aoFechar}
            className="btn-tactil inline-flex min-h-[44px] w-fit items-center rounded-xl bg-marca px-4 text-[0.86rem] font-bold text-sobre-marca no-underline"
          >
            Abrir Repertório da banda
          </Link>
        </div>
      ) : (
        <div className="grid gap-3">
          <FiltrosStatusRepertorio valor={filtro} aoMudar={setFiltro} rotuloAria="Filtrar músicas" />

          {filtradas.length === 0 ? (
            <div className="grid gap-2 rounded-xl border border-borda bg-fundo p-4 text-[0.86rem] text-suave">
              <p>Nenhuma música neste filtro.</p>
              <button
                type="button"
                onClick={() => setFiltro('todas')}
                className="btn-tactil min-h-[44px] w-fit rounded-xl border border-borda bg-superficie px-3.5 text-[0.82rem] font-bold text-forte"
              >
                Ver todas
              </button>
            </div>
          ) : (
            <ul className="grid gap-2">
              {filtradas.map(m => {
                const naPauta = jaNaPautaIds.has(m.id) || adicionadas.has(m.id);
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      disabled={naPauta || addMut.isPending}
                      onClick={() => addMut.mutate(m)}
                      className="btn-tactil flex min-h-[52px] w-full items-center justify-between gap-2 rounded-xl border border-borda bg-fundo px-3.5 py-2.5 text-left disabled:opacity-60"
                    >
                      <span className="grid min-w-0 gap-0.5">
                        <span className="truncate font-bold text-forte">
                          {m.titulo}{m.artista ? ` — ${m.artista}` : ''}
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5 text-[0.76rem] text-suave">
                          <span className={`rounded-full px-2 py-0.5 text-[0.75rem] font-bold ${CLASSE_STATUS_MUSICA[m.status]}`}>
                            {ROTULO_STATUS_MUSICA[m.status]}
                          </span>
                          {m.tom && <span className="truncate">{m.tom}</span>}
                        </span>
                      </span>
                      <span className="inline-flex flex-none items-center gap-1 text-[0.8rem] font-bold text-marca-texto">
                        {naPauta ? (
                          <>
                            <Check className="h-4 w-4 text-ok" aria-hidden="true" />
                            <span className="text-ok">Na pauta</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            <span>Adicionar</span>
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Folha>
  );
}
