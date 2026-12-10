// Estados de lista com o mesmo cuidado do caminho feliz: vazio (com o próximo passo) e erro (com nova tentativa).
import type { ReactNode } from 'react';
import { AlertTriangle, Music } from 'lucide-react';

export function EstadoVazio({ titulo, texto, children }: { titulo: string; texto?: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border-2 border-dashed border-borda bg-superficie px-5 py-7 text-center">
      <span aria-hidden="true" className="grid h-[44px] w-[44px] place-items-center rounded-full bg-marca-tint text-marca-texto">
        <Music className="h-5 w-5" strokeWidth={2} />
      </span>
      <p className="font-display text-[1.1rem] font-semibold text-forte">{titulo}</p>
      {texto && <p className="max-w-[44ch] text-[0.88rem] text-suave">{texto}</p>}
      {children}
    </div>
  );
}

export function EstadoErro({ mensagem, aoTentar }: { mensagem: string; aoTentar?: () => void }) {
  return (
    <div role="alert" className="grid justify-items-center gap-2 rounded-xl border-2 border-erro/50 bg-erro-tint px-5 py-6 text-center">
      <AlertTriangle className="h-6 w-6 text-erro" strokeWidth={2} aria-hidden="true" />
      <p className="font-display text-[1.05rem] font-semibold text-forte">Não deu para carregar</p>
      <p className="max-w-[44ch] text-[0.88rem] text-texto">{mensagem}</p>
      {aoTentar && (
        <button type="button" onClick={aoTentar} className="btn-tactil mt-1 min-h-[44px] rounded-lg border-2 border-forte bg-superficie px-5 text-[0.9rem] font-bold text-forte">
          Tentar de novo
        </button>
      )}
    </div>
  );
}
