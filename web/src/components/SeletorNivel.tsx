// Nível da pessoa (Iniciante, Intermediário, Experiente) ou da Vaga (com Qualquer nível), em botões de escolha única.
import { useId } from 'react';
import { NIVEIS, NIVEIS_VAGA } from '@shared/catalogo';

export function SeletorNivel({ rotulo = 'Nível', valor, aoMudar, daVaga = false, desabilitado = false }: {
  rotulo?: string;
  valor: string;
  aoMudar: (nivel: string) => void;
  daVaga?: boolean;
  desabilitado?: boolean;
}) {
  const nome = useId();
  const opcoes: readonly string[] = daVaga ? NIVEIS_VAGA : NIVEIS;
  return (
    <fieldset className="grid gap-1.5" disabled={desabilitado}>
      <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">{rotulo}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map(n => {
          const ativo = valor === n;
          return (
            <label key={n} className="relative cursor-pointer">
              <input type="radio" name={nome} value={n} checked={ativo} onChange={() => aoMudar(n)} className="peer sr-only" />
              <span className={`btn-tactil inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-[0.88rem] font-semibold peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-marca ${
                ativo ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
              }`}>
                {n}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
