// Região numa lista fechada, com busca. A lista é um <select> nativo (bom no celular); a busca só reduz as opções.
import { useId, useState } from 'react';
import type { Regiao } from '@shared/catalogo';
import { buscarRegioes } from '../lib/regiao.ts';

export function SeletorRegiao({ rotulo = 'Região', valor, aoMudar, vazio = 'Escolha a Região', desabilitado = false, ajuda }: {
  rotulo?: string;
  valor: Regiao | '';
  aoMudar: (regiao: Regiao | '') => void;
  vazio?: string;
  desabilitado?: boolean;
  ajuda?: string;
}) {
  const id = useId();
  const [busca, setBusca] = useState('');
  const opcoes = buscarRegioes(busca);
  // A Região já escolhida não some da lista quando a busca não a inclui.
  const lista = valor && !opcoes.includes(valor) ? [valor, ...opcoes] : opcoes;

  return (
    <div className="grid gap-1.5">
      <label htmlFor={`${id}-lista`} className="text-[0.78rem] font-bold uppercase tracking-wider text-suave">{rotulo}</label>
      <input
        type="search"
        aria-label={`Buscar ${rotulo}`}
        placeholder="Buscar Região"
        value={busca}
        disabled={desabilitado}
        onChange={e => setBusca(e.target.value)}
        className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-[0.92rem] text-forte placeholder:text-suave/70"
      />
      <select
        id={`${id}-lista`}
        value={valor}
        disabled={desabilitado}
        onChange={e => { aoMudar(e.target.value as Regiao | ''); }}
        className="min-h-[44px] w-full rounded-xl border border-borda bg-superficie px-3 text-[0.95rem] text-forte"
      >
        <option value="">{vazio}</option>
        {lista.map(r => <option key={r} value={r}>{r}</option>)}
      </select>
      {busca && opcoes.length === 0 && <p className="text-[0.82rem] text-suave">Nenhuma Região com esse nome. Veja a lista completa apagando a busca.</p>}
      {ajuda && <p className="text-[0.8rem] text-suave">{ajuda}</p>}
    </div>
  );
}
