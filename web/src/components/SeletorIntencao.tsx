// Mudar o que a pessoa veio fazer (achar, completar ou organizar) no perfil; a escolha vale na hora.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { INTENCOES, ROTULOS_INTENCAO, type Intencao } from '@shared/catalogo';
import type { RespostaSessao } from '@shared/tipos';
import { api, erroDe, qk } from '../lib/api.ts';
import { useSessao } from '../lib/sessao.ts';
import { useAppUi } from '../lib/toast.tsx';

export function SeletorIntencao() {
  const { usuario } = useSessao();
  const qc = useQueryClient();
  const { avisar } = useAppUi();
  const [salvando, setSalvando] = useState(false);

  const escolher = async (intencao: Intencao) => {
    if (salvando || usuario?.intencao === intencao) return;
    setSalvando(true);
    try {
      await api.put('/api/perfil/intencao', { intencao });
      qc.setQueryData<RespostaSessao>(qk.sessao, atual => atual && atual.usuario ? { ...atual, usuario: { ...atual.usuario, intencao } } : atual);
      void qc.invalidateQueries({ queryKey: qk.meuPerfil });
      avisar('Pronto, anotei o que você veio fazer.');
    } catch (ex) {
      avisar(erroDe(ex), true);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <fieldset className="grid gap-2.5 rounded-xl border border-borda bg-superficie p-3.5">
      <legend className="sr-only">O que você veio fazer</legend>
      <div>
        <h2 className="text-[0.88rem] font-bold text-forte">O que você veio fazer</h2>
        <p className="text-[0.82rem] text-suave">Muda o primeiro caminho que o app sugere. Dá para trocar quando quiser.</p>
      </div>
      <div className="grid gap-1.5">
        {INTENCOES.map(i => {
          const ativo = usuario?.intencao === i;
          return (
            <label
              key={i}
              className={`btn-tactil flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-[0.88rem] font-semibold ${
                ativo ? 'border-marca bg-marca-tint text-forte' : 'border-borda bg-fundo text-texto'
              }`}
            >
              <input type="radio" name="intencao-perfil" checked={ativo} disabled={salvando} onChange={() => { void escolher(i); }} className="h-4 w-4 accent-marca" />
              <span>{ROTULOS_INTENCAO[i].titulo}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
