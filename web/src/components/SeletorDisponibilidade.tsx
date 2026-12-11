// Seletor e chips de Disponibilidade (4 turnos fixos, opcionais e não excludentes).
import { Check, Clock } from 'lucide-react';
import { TURNOS_DISPONIBILIDADE, type TurnoDisponibilidade } from '@shared/catalogo';

export function SeletorDisponibilidade({
  valor,
  aoMudar,
  rotulo = 'Disponibilidade (opcional)',
  ajuda = 'Escolha os turnos em que costuma poder ensaiar. Ajuda a combinar agendas sem esconder nenhuma banda.'
}: {
  valor: TurnoDisponibilidade[];
  aoMudar: (novo: TurnoDisponibilidade[]) => void;
  rotulo?: string;
  ajuda?: string;
}) {
  const alternar = (turno: TurnoDisponibilidade) => {
    aoMudar(valor.includes(turno) ? valor.filter(t => t !== turno) : [...valor, turno]);
  };

  return (
    <fieldset className="grid gap-2">
      <legend className="text-[0.76rem] font-bold uppercase tracking-wider text-suave">{rotulo}</legend>
      {ajuda && <p className="text-[0.82rem] text-suave">{ajuda}</p>}
      <div className="flex flex-wrap gap-2">
        {TURNOS_DISPONIBILIDADE.map(turno => {
          const marcado = valor.includes(turno);
          return (
            <label key={turno} className="marcador relative cursor-pointer">
              <input
                type="checkbox"
                checked={marcado}
                onChange={() => alternar(turno)}
                className="peer sr-only"
              />
              <span
                className={`btn-tactil inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-[0.86rem] font-semibold peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-marca ${
                  marcado
                    ? 'border-marca bg-marca text-sobre-marca'
                    : 'border-borda bg-superficie text-texto'
                }`}
              >
                {marcado && <Check className="mr-1.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />}
                {turno}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ChipsDisponibilidade({
  turnos,
  emComumCom,
  rotuloComum = 'em comum'
}: {
  turnos: readonly TurnoDisponibilidade[];
  emComumCom?: readonly TurnoDisponibilidade[];
  rotuloComum?: string;
}) {
  if (!turnos.length) return null;
  const comuns = emComumCom && emComumCom.length > 0 ? new Set(emComumCom) : null;
  return (
    <span className="flex flex-wrap items-center gap-1.5" aria-label="Disponibilidade">
      {turnos.map(turno => {
        const bate = Boolean(comuns?.has(turno));
        return (
          <span
            key={turno}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.75rem] font-semibold ${
              bate
                ? 'border-marca/40 bg-marca-tint text-marca-texto'
                : 'border-borda bg-alta text-texto'
            }`}
          >
            <Clock className="h-3 w-3 flex-none" aria-hidden="true" />
            <span>{turno}</span>
            {bate && <span className="sr-only"> ({rotuloComum})</span>}
          </span>
        );
      })}
    </span>
  );
}
