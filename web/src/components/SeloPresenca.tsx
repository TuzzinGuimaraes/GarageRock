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
    <span className={`inline-flex flex-none items-center gap-1 rounded-full text-[0.75rem] font-bold ${cor} ${compacto ? 'px-2 py-0.5' : 'px-2.5 py-0.5'}`}>
      <Icone className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
      {texto}
    </span>
  );
}
