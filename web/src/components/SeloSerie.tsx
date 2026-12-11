// Selo "toda semana" da ocorrência de um Ensaio que se repete (ticket 16).
import { Repeat } from 'lucide-react';

export function SeloSerie() {
  return (
    <span className="inline-flex flex-none items-center gap-1 rounded-full bg-azul-tint px-2 py-0.5 text-[0.75rem] font-bold text-azul">
      <Repeat className="h-3 w-3" aria-hidden="true" />
      toda semana
    </span>
  );
}
