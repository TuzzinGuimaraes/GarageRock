import type { EstadoCandidatura } from '@shared/catalogo';

const ESTILOS_STATUS: Record<EstadoCandidatura, { rotulo: string; classe: string; ponto: string }> = {
  pendente: { rotulo: 'Em análise', classe: 'bg-aviso-tint text-aviso', ponto: 'bg-aviso' },
  aprovado: { rotulo: 'Aprovado', classe: 'bg-ok-tint text-ok', ponto: 'bg-ok' },
  recusado: { rotulo: 'Não selecionado', classe: 'bg-erro-tint text-erro', ponto: 'bg-erro' },
  retirado: { rotulo: 'Candidatura retirada', classe: 'bg-alta text-suave', ponto: 'bg-suave' },
  'vaga-fechada': { rotulo: 'Vaga preenchida', classe: 'bg-alta text-suave', ponto: 'bg-suave' },
  encerrado: { rotulo: 'Contato encerrado', classe: 'bg-alta text-suave', ponto: 'bg-suave' }
};

export function SeloCandidatura({ estado }: { estado: EstadoCandidatura }) {
  const info = ESTILOS_STATUS[estado] || ESTILOS_STATUS.pendente;
  return (
    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.75rem] font-bold ${info.classe}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${info.ponto}`} />
      <span>{info.rotulo}</span>
    </span>
  );
}
