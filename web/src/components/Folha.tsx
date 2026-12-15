// Folha inferior acessível baseada em <dialog>, com puxador, botão Fechar (40x40) e backdrop clicável.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface FolhaProps {
  titulo: string;
  compacta?: boolean;
  bloquearFecharFora?: boolean;
  aoFechar: () => void;
  children: ReactNode;
}

export function Folha({ titulo, compacta = false, bloquearFecharFora = false, aoFechar, children }: FolhaProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tituloId = useId();

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const onCancel = (e: Event) => {
      e.preventDefault();
      if (!bloquearFecharFora) aoFechar();
    };
    d.addEventListener('cancel', onCancel);
    return () => {
      d.removeEventListener('cancel', onCancel);
      if (d.open) d.close();
    };
  }, [aoFechar, bloquearFecharFora]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={tituloId}
      className={`folha-dialog ${compacta ? 'compacta' : ''}`}
      onClick={e => { if (!bloquearFecharFora && e.target === dialogRef.current) aoFechar(); }}
    >
      <div className="folha-corpo grid gap-3.5">
        <div className="sticky top-0 z-10 grid gap-2 border-b border-borda bg-superficie pb-2.5 pt-2.5">
          <div className="mx-auto h-1 w-10 rounded-full bg-suave/30" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <h2 id={tituloId} className="text-[1.05rem] font-bold leading-tight text-forte">
              {titulo}
            </h2>
            {!bloquearFecharFora && (
              <button
                type="button"
                aria-label="Fechar"
                onClick={aoFechar}
                className="btn-tactil grid h-[44px] w-[44px] flex-none place-items-center rounded-full bg-alta text-texto"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {children}
      </div>
    </dialog>
  );
}

interface ConfirmarProps {
  titulo: string;
  mensagem: string;
  textoConfirmar?: string;
  perigo?: boolean;
  carregando?: boolean;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}

export function FolhaConfirmar({
  titulo, mensagem, textoConfirmar = 'Confirmar', perigo = false, carregando = false, aoConfirmar, aoCancelar
}: ConfirmarProps) {
  return (
    <Folha titulo={titulo} compacta bloquearFecharFora={carregando} aoFechar={aoCancelar}>
      <p className="text-[0.93rem] text-suave">{mensagem}</p>
      <div className="grid gap-2">
        <button
          type="button"
          disabled={carregando}
          onClick={aoConfirmar}
          className={`btn-tactil min-h-[44px] rounded-xl px-4 font-bold disabled:opacity-50 ${
            perigo ? 'bg-erro-tint text-erro border border-erro/40' : 'bg-marca text-sobre-marca'
          }`}
        >
          {textoConfirmar}
        </button>
        <button
          type="button"
          disabled={carregando}
          onClick={aoCancelar}
          className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </Folha>
  );
}

interface PedirTextoProps {
  titulo: string;
  rotulo: string;
  inicial?: string;
  tipo?: 'text' | 'email';
  textoConfirmar?: string;
  carregando?: boolean;
  max?: number;
  aoConfirmar: (texto: string) => void;
  aoCancelar: () => void;
}

export function FolhaPedirTexto({
  titulo, rotulo, inicial = '', tipo = 'text', textoConfirmar = 'Salvar', carregando = false, max = 300, aoConfirmar, aoCancelar
}: PedirTextoProps) {
  const [valor, setValor] = useState(inicial);
  return (
    <Folha titulo={titulo} compacta aoFechar={aoCancelar}>
      <form
        className="grid gap-3"
        onSubmit={e => {
          e.preventDefault();
          const v = valor.trim();
          if (v && !carregando) aoConfirmar(v);
        }}
      >
        <label className="grid gap-1.5">
          <span className="text-[0.78rem] font-semibold uppercase tracking-wider text-suave">{rotulo}</span>
          <input
            type={tipo}
            value={valor}
            onChange={e => setValor(e.target.value)}
            maxLength={max}
            required
            autoFocus
            className="min-h-[44px] w-full rounded-xl border border-borda bg-fundo px-3 py-2 text-forte"
          />
        </label>
        <button type="submit" disabled={carregando} className="btn-tactil min-h-[44px] rounded-xl bg-marca px-4 font-bold text-sobre-marca disabled:opacity-50">
          {textoConfirmar}
        </button>
        <button
          type="button"
          onClick={aoCancelar}
          className="btn-tactil min-h-[44px] rounded-xl border border-borda bg-transparent px-4 font-semibold text-forte"
        >
          Cancelar
        </button>
      </form>
    </Folha>
  );
}
