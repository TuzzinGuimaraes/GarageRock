// Folha inferior acessível baseada em <dialog>, com botão Fechar (44x44) e backdrop clicável.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface FolhaProps {
  titulo: string;
  compacta?: boolean;
  aoFechar: () => void;
  children: ReactNode;
}

export function Folha({ titulo, compacta = false, aoFechar, children }: FolhaProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const tituloId = useId();

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const onCancel = (e: Event) => { e.preventDefault(); aoFechar(); };
    d.addEventListener('cancel', onCancel);
    return () => {
      d.removeEventListener('cancel', onCancel);
      if (d.open) d.close();
    };
  }, [aoFechar]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={tituloId}
      className={`folha-dialog ${compacta ? 'compacta' : ''}`}
      onClick={e => { if (e.target === dialogRef.current) aoFechar(); }}
    >
      <div className="folha-corpo grid gap-3">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-borda bg-papel pb-2 pt-3.5">
          <h2 id={tituloId} className="font-condensada text-[1.3rem] font-extrabold leading-tight">
            {titulo}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={aoFechar}
            className="btn-tactil grid h-11 w-11 flex-none place-items-center rounded-full border border-borda bg-cartao text-tinta"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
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
    <Folha titulo={titulo} compacta aoFechar={aoCancelar}>
      <p>{mensagem}</p>
      <div className="grid gap-2.5">
        <button
          type="button"
          disabled={carregando}
          onClick={aoConfirmar}
          className={`btn-tactil min-h-12 rounded-[10px] px-4 font-extrabold ${
            perigo ? 'border-2 border-acento bg-cartao text-acento' : 'bg-acento text-white'
          }`}
        >
          {textoConfirmar}
        </button>
        <button
          type="button"
          onClick={aoCancelar}
          className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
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
  textoConfirmar?: string;
  max?: number;
  aoConfirmar: (texto: string) => void;
  aoCancelar: () => void;
}

export function FolhaPedirTexto({
  titulo, rotulo, inicial = '', textoConfirmar = 'Salvar', max = 300, aoConfirmar, aoCancelar
}: PedirTextoProps) {
  const [valor, setValor] = useState(inicial);
  return (
    <Folha titulo={titulo} compacta aoFechar={aoCancelar}>
      <form
        className="grid gap-3"
        onSubmit={e => {
          e.preventDefault();
          const v = valor.trim();
          if (v) aoConfirmar(v);
        }}
      >
        <label className="grid gap-1">
          <span className="text-[0.74rem] font-extrabold uppercase tracking-widest text-suave">{rotulo}</span>
          <input
            type="text"
            value={valor}
            onChange={e => setValor(e.target.value)}
            maxLength={max}
            required
            autoFocus
            className="min-h-[46px] w-full rounded-[10px] border border-[#8b8170] bg-cartao px-2.5 py-2"
          />
        </label>
        <button type="submit" className="btn-tactil min-h-12 rounded-[10px] bg-acento px-4 font-extrabold text-white">
          {textoConfirmar}
        </button>
        <button
          type="button"
          onClick={aoCancelar}
          className="btn-tactil min-h-11 rounded-[10px] border-2 border-tinta bg-cartao px-4 font-extrabold text-tinta"
        >
          Cancelar
        </button>
      </form>
    </Folha>
  );
}
