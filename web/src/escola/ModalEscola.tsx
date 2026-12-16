// Modal desktop acessível do Painel da Escola: cabeçalho fixo, corpo rolável e rodapé sempre visível.
import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function ModalEscola({
  titulo,
  aoFechar,
  rodape,
  children,
  onSubmit,
  bloquearFecharFora = false
}: {
  titulo: string;
  aoFechar: () => void;
  rodape: ReactNode;
  children: ReactNode;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  bloquearFecharFora?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (!bloquearFecharFora && e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aoFechar, bloquearFecharFora]);

  const conteudo = (
    <>
      <div className="flex flex-none items-center justify-between gap-3 border-b border-borda px-5 py-3.5">
        <h2 className="font-display text-[1.15rem] font-bold text-forte">{titulo}</h2>
        {!bloquearFecharFora && (
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar"
            className="btn-tactil grid h-[44px] w-[44px] flex-none place-items-center rounded-lg border border-borda bg-superficie text-forte hover:bg-alta"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="grid flex-1 content-start gap-3.5 overflow-y-auto px-5 py-4">
        {children}
      </div>
      <div className="flex flex-none flex-wrap justify-end gap-2 border-t border-borda bg-alta px-5 py-3">
        {rodape}
      </div>
    </>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      className="fixed inset-0 z-50 grid place-items-center bg-sombra/60 p-3 backdrop-blur-[1px]"
      onMouseDown={e => { if (!bloquearFecharFora && e.target === e.currentTarget) aoFechar(); }}
    >
      {onSubmit ? (
        <form
          onSubmit={onSubmit}
          className="flex max-h-[85vh] w-full max-w-[640px] flex-col overflow-hidden rounded-xl border border-borda bg-superficie text-texto shadow-2xl"
        >
          {conteudo}
        </form>
      ) : (
        <div className="flex max-h-[85vh] w-full max-w-[640px] flex-col overflow-hidden rounded-xl border border-borda bg-superficie text-texto shadow-2xl">
          {conteudo}
        </div>
      )}
    </div>
  );
}

export function ModalConfirmacaoEscola({
  titulo,
  mensagem,
  aviso,
  textoConfirmar,
  perigo = false,
  carregando = false,
  aoConfirmar,
  aoCancelar
}: {
  titulo: string;
  mensagem: string;
  aviso?: string;
  textoConfirmar: string;
  perigo?: boolean;
  carregando?: boolean;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}) {
  return (
    <ModalEscola
      titulo={titulo}
      aoFechar={aoCancelar}
      rodape={
        <>
          <button
            type="button"
            onClick={aoCancelar}
            className="btn-tactil min-h-[44px] rounded-lg border border-borda bg-superficie px-4 text-[0.86rem] font-bold text-forte hover:bg-alta"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={carregando}
            onClick={aoConfirmar}
            className={`btn-tactil min-h-[44px] rounded-lg px-4 text-[0.86rem] font-bold disabled:opacity-50 ${
              perigo
                ? 'border border-erro/40 bg-erro-tint text-erro hover:bg-erro/20'
                : 'bg-marca text-sobre-marca hover:bg-marca-forte'
            }`}
          >
            {carregando ? 'Processando...' : textoConfirmar}
          </button>
        </>
      }
    >
      <p className="m-0 text-[0.92rem] text-texto">{mensagem}</p>
      {aviso && (
        <div className="rounded-lg border border-erro/40 bg-erro-tint px-3 py-2.5 text-[0.84rem] font-semibold text-erro">
          {aviso}
        </div>
      )}
    </ModalEscola>
  );
}
