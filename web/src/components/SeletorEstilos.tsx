// Estilos da Banda, até 5, em botões de marcar: o mesmo seletor na Banda fechada, no wizard e em editar o Anúncio.
import { Check } from 'lucide-react';
import { ESTILOS } from '@shared/catalogo';
import { useAppUi } from '../lib/toast.tsx';

const MAXIMO = 5;

export function SeletorEstilos({ valor, aoMudar }: { valor: string[]; aoMudar: (estilos: string[]) => void }) {
  const { avisar } = useAppUi();
  const alternar = (estilo: string) => {
    if (valor.includes(estilo)) return aoMudar(valor.filter(x => x !== estilo));
    if (valor.length >= MAXIMO) return avisar(`Escolha no máximo ${MAXIMO} estilos.`);
    aoMudar([...valor, estilo]);
  };
  return (
    <fieldset className="grid gap-2.5">
      <div className="flex items-center justify-between">
        <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">Estilos (até {MAXIMO})</legend>
        <span className="text-[0.78rem] text-suave">{valor.length}/{MAXIMO}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {ESTILOS.map(estilo => {
          const marcado = valor.includes(estilo);
          return (
            <label key={estilo} className="marcador relative cursor-pointer">
              <input type="checkbox" checked={marcado} onChange={() => alternar(estilo)} className="sr-only" />
              <span className={`btn-tactil inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-[0.88rem] font-semibold ${
                marcado ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
              }`}>
                {marcado && <Check className="mr-1 h-3.5 w-3.5 flex-none" aria-hidden="true" />}
                {estilo}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
