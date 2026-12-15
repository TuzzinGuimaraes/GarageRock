// Filtro multi-escola exclusivo do Admin (popover acessível no desktop + Folha no celular) e seletor de escola destino.
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Filter } from 'lucide-react';
import type { EscolaResumo } from '@shared/tipos';
import { Folha } from '../components/Folha.tsx';

export type ComEscola<T> = T & { _escolaId: number; _escolaNome: string };

export function FiltroMultiEscolas({
  todas,
  selecionadasIds,
  aoMudar
}: {
  todas: EscolaResumo[];
  selecionadasIds: number[];
  aoMudar: (ids: number[]) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [folhaMob, setFolhaMob] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!aberto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false);
        triggerRef.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [aberto]);

  const idsAtivos = selecionadasIds.length > 0 ? selecionadasIds : todas.map(e => e.id);
  const todasMarcadas = idsAtivos.length === todas.length;

  const rotulo = todasMarcadas
    ? `Todas as escolas (${todas.length})`
    : idsAtivos.length === 1
      ? todas.find(e => e.id === idsAtivos[0])?.nome || '1 escola'
      : `${idsAtivos.length} escolas`;

  const toggleTodas = (marcar: boolean) => {
    if (marcar) aoMudar(todas.map(e => e.id));
    else if (todas[0]) aoMudar([todas[0].id]);
  };

  const toggleUma = (id: number, marcar: boolean) => {
    if (marcar) {
      if (!idsAtivos.includes(id)) aoMudar([...idsAtivos, id]);
    } else if (idsAtivos.length > 1) {
      aoMudar(idsAtivos.filter(x => x !== id));
    }
  };

  const conteudo = (fechar: () => void) => (
    <div className="grid gap-1">
      <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[0.86rem] font-bold text-forte hover:bg-alta">
        <input
          type="checkbox"
          checked={todasMarcadas}
          onChange={e => toggleTodas(e.target.checked)}
          className="h-4 w-4 accent-marca"
        />
        <span>Todas as escolas ({todas.length})</span>
      </label>
      <div className="my-1 h-px bg-borda" />
      <div className="grid max-h-[260px] gap-0.5 overflow-y-auto">
        {todas.map(e => {
          const marcada = idsAtivos.includes(e.id);
          return (
            <div key={e.id} className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg px-2 hover:bg-alta">
              <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2.5 text-[0.85rem] font-semibold text-forte">
                <input
                  type="checkbox"
                  checked={marcada}
                  disabled={marcada && idsAtivos.length === 1}
                  onChange={ev => toggleUma(e.id, ev.target.checked)}
                  className="h-4 w-4 shrink-0 accent-marca disabled:opacity-50"
                />
                <span className="truncate">{e.nome}</span>
              </label>
              <button
                type="button"
                aria-label={`Filtrar só ${e.nome}`}
                onClick={() => { aoMudar([e.id]); fechar(); }}
                className="btn-tactil min-h-[44px] shrink-0 rounded-lg border border-borda bg-superficie px-2.5 text-[0.76rem] font-bold text-suave hover:border-marca hover:text-marca-texto"
              >
                Só esta
              </button>
            </div>
          );
        })}
      </div>
      <div className="mt-1 border-t border-borda pt-2">
        <button
          type="button"
          onClick={fechar}
          className="btn-tactil min-h-[44px] w-full rounded-lg bg-marca px-3 text-[0.86rem] font-bold text-sobre-marca hover:bg-marca-forte"
        >
          Fechar
        </button>
      </div>
    </div>
  );

  return (
    <div className="grid gap-1">
      <span className="text-[0.75rem] font-bold uppercase tracking-wider text-suave">Escolas filtradas</span>

      {/* Desktop: popover */}
      <div ref={wrapRef} className="relative hidden lg:block">
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Filtrar escolas: ${rotulo}`}
          aria-expanded={aberto}
          aria-controls={popoverId}
          onClick={() => setAberto(v => !v)}
          className="btn-tactil flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-borda bg-superficie px-2.5 text-left text-[0.84rem] font-bold text-forte hover:bg-alta"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Filter className="h-4 w-4 shrink-0 text-marca-texto" aria-hidden="true" />
            <span className="truncate">{rotulo}</span>
          </span>
          <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {aberto && (
          <div
            id={popoverId}
            role="group"
            aria-label="Selecionar escolas"
            className="absolute left-0 top-[calc(100%+6px)] z-40 w-[300px] rounded-xl border-2 border-borda bg-superficie p-2.5 shadow-xl"
          >
            {conteudo(() => setAberto(false))}
          </div>
        )}
      </div>

      {/* Celular/tablet: folha acessível */}
      <button
        type="button"
        aria-label={`Filtrar escolas: ${rotulo}`}
        aria-haspopup="dialog"
        aria-expanded={folhaMob}
        onClick={() => setFolhaMob(true)}
        className="btn-tactil flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-borda bg-superficie px-3 text-left text-[0.86rem] font-bold text-forte hover:bg-alta lg:hidden"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Filter className="h-4 w-4 shrink-0 text-marca-texto" aria-hidden="true" />
          <span className="truncate">{rotulo}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>

      {folhaMob && (
        <Folha titulo="Filtrar escolas" aoFechar={() => setFolhaMob(false)}>
          {conteudo(() => setFolhaMob(false))}
        </Folha>
      )}
    </div>
  );
}

/** Seletor obrigatório de escola destino usado nos modais quando >1 escola está filtrada. */
export function SeletorEscolaDestino({
  escolas,
  valor,
  aoMudar
}: {
  escolas: EscolaResumo[];
  valor: number | '';
  aoMudar: (id: number | '') => void;
}) {
  if (escolas.length <= 1) return null;
  return (
    <label className="grid gap-1.5 text-[0.84rem] font-bold text-forte">
      <span>Escola destino</span>
      <select
        required
        value={valor}
        onChange={e => aoMudar(e.target.value ? Number(e.target.value) : '')}
        className="min-h-[44px] rounded-lg border border-borda bg-fundo px-3 text-[0.9rem] font-normal text-forte"
      >
        <option value="">Selecione a escola...</option>
        {escolas.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}
      </select>
    </label>
  );
}
