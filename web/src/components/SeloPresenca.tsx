// Selo da Presença de alguém num Ensaio: Vou, Não vou ou ainda sem resposta, com o ícone ao lado do texto.
import { Check, Clock, X } from 'lucide-react';
import type { StatusPresenca } from '@shared/tipos';

const SELO = {
  confirmado: { Icone: Check, texto: 'Vou', cor: 'bg-ok-tint text-ok' },
  recusado: { Icone: X, texto: 'Não vou', cor: 'bg-erro-tint text-erro' },
  pendente: { Icone: Clock, texto: 'Aguardando', cor: 'bg-aviso-tint text-aviso' }
} as const;

export function SeloPresenca({ status, compacto = false }: { status: StatusPresenca; compacto?: boolean }) {
  const { Icone, texto, cor } = SELO[status];
  return (
    <span className={`inline-flex flex-none items-center gap-1 rounded-full font-bold ${cor} ${compacto ? 'px-2 py-0.5 text-[0.68rem]' : 'px-2.5 py-0.5 text-[0.72rem]'}`}>
      <Icone className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
      {texto}
    </span>
  );
}
