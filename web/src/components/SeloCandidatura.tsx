import type { EstadoCandidatura } from '@shared/catalogo';

const ESTILOS_STATUS: Record<EstadoCandidatura, { simbolo: string; rotulo: string; classe: string }> = {
  pendente: { simbolo: '●', rotulo: 'Em análise', classe: 'bg-[#fff4d6] text-[#6e4700]' },
  aprovado: { simbolo: '✓', rotulo: 'Aprovado', classe: 'bg-[#e3f5ea] text-[#14522b]' },
  recusado: { simbolo: '✕', rotulo: 'Não selecionado', classe: 'bg-[#fbe8eb] text-[#8a1c1c]' },
  retirado: { simbolo: '↩', rotulo: 'Candidatura retirada', classe: 'bg-casa text-suave' },
  'vaga-fechada': { simbolo: '○', rotulo: 'Vaga preenchida', classe: 'bg-casa text-suave' },
  encerrado: { simbolo: '○', rotulo: 'Contato encerrado', classe: 'bg-casa text-suave' }
};

export function SeloCandidatura({ estado }: { estado: EstadoCandidatura }) {
  const info = ESTILOS_STATUS[estado] || ESTILOS_STATUS.pendente;
  return (
    <span className={`inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.78rem] font-extrabold ${info.classe}`}>
      <span aria-hidden="true">{info.simbolo}</span>
      <span>{info.rotulo}</span>
    </span>
  );
}
