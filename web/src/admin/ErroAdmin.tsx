// Card padrão de erro com botão de nova tentativa nas abas do /admin.
import { erroDe } from '../lib/api.ts';

export function ErroAdmin({ erro, aoTentar }: { erro: unknown; aoTentar: () => void }) {
  return (
    <div className="grid gap-3 rounded-xl border border-borda bg-superficie p-4">
      <p className="text-[0.9rem] font-semibold text-erro">{erroDe(erro)}</p>
      <button
        type="button"
        onClick={aoTentar}
        className="btn-tactil min-h-[44px] w-fit rounded-xl border border-borda bg-fundo px-4 text-[0.86rem] font-bold text-forte hover:bg-alta"
      >
        Tentar de novo
      </button>
    </div>
  );
}
