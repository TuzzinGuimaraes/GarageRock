// Nível da pessoa (Iniciante, Intermediário, Experiente) ou da Vaga (com Qualquer nível), em botões de escolha única.
// Com `vazio`, a primeira opção volta para nenhum Nível (valor '').
import { useId } from 'react';
import { NIVEIS, NIVEIS_VAGA } from '@shared/catalogo';

export function SeletorNivel({ rotulo = 'Nível', valor, aoMudar, daVaga = false, desabilitado = false, vazio }: {
  rotulo?: string;
  valor: string;
  aoMudar: (nivel: string) => void;
  daVaga?: boolean;
  desabilitado?: boolean;
  vazio?: string;
}) {
  const nome = useId();
  const opcoes: { valor: string; texto: string }[] = [
    ...(vazio ? [{ valor: '', texto: vazio }] : []),
    ...(daVaga ? NIVEIS_VAGA : NIVEIS).map(n => ({ valor: n, texto: n }))
  ];
  return (
    <fieldset className="grid gap-1.5" disabled={desabilitado}>
      <legend className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">{rotulo}</legend>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map(o => {
          const ativo = valor === o.valor;
          return (
            <label key={o.valor || 'vazio'} className="relative cursor-pointer">
              <input type="radio" name={nome} value={o.valor} checked={ativo} onChange={() => aoMudar(o.valor)} className="peer sr-only" />
              <span className={`btn-tactil inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-[0.88rem] font-semibold peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-marca ${
                ativo ? 'border-marca bg-marca text-sobre-marca' : 'border-borda bg-superficie text-texto'
              }`}>
                {o.texto}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
