// Seletor segmentado de aparência (Dispositivo / Claro / Escuro) reutilizado em Perfil e Conta.
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTema, type PreferenciaTema } from '../lib/tema.tsx';

const OPCOES: { id: PreferenciaTema; rotulo: string; icone: typeof Sun }[] = [
  { id: 'sistema', rotulo: 'Dispositivo', icone: Monitor },
  { id: 'claro', rotulo: 'Claro', icone: Sun },
  { id: 'escuro', rotulo: 'Escuro', icone: Moon }
];

export function SeletorTema() {
  const { preferencia, definirPreferencia } = useTema();
  return (
    <section className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-3.5">
      <div>
        <h2 className="text-[0.88rem] font-bold text-forte">Aparência</h2>
        <p className="text-[0.82rem] text-suave">Por padrão segue o tema do seu celular.</p>
      </div>
      <div role="group" aria-label="Escolher tema" className="grid grid-cols-3 gap-1 rounded-xl bg-alta p-1">
        {OPCOES.map(({ id, rotulo, icone: Icone }) => {
          const ativo = preferencia === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={ativo}
              onClick={() => definirPreferencia(id)}
              className={`btn-tactil flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-[0.82rem] font-bold ${
                ativo ? 'bg-superficie text-forte shadow-sm' : 'text-suave'
              }`}
            >
              <Icone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{rotulo}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
