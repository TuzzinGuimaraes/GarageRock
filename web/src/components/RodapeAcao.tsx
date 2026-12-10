// Rodapé de ação fixo dos formulários (cadastro, entrar, criar Banda): a barra de abas sai e o botão principal fica sempre à vista.
import type { ReactNode } from 'react';

export function RodapeAcao({ children }: { children: ReactNode }) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-borda bg-nav px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:left-[var(--lateral)]">
      <div className="mx-auto grid max-w-[520px] gap-2 lg:max-w-[760px]">{children}</div>
    </div>
  );
}
