// Decide o que o Início mostra no topo: um único próximo passo para Líder, Integrante e Candidato (ticket 10).
import type { ConversaResumo, Ensaio, MeuAnuncio } from '@shared/tipos';

export type Passo =
  | { tipo: 'responder-presenca'; ensaio: Ensaio }
  | { tipo: 'aprovado'; conversa: ConversaResumo }
  | { tipo: 'triar'; quantidade: number; anuncioId: number | null }
  | { tipo: 'proximo-ensaio'; ensaio: Ensaio }
  | { tipo: 'marcar-ensaio'; banda: MeuAnuncio }
  /** Candidaturas que esperam a decisão da Banda; `conversa` é a mais recente. */
  | { tipo: 'aguardando'; conversa: ConversaResumo; quantidade: number }
  | { tipo: 'comecar' };

interface Entrada {
  ensaios: Ensaio[];
  conversas: ConversaResumo[];
  bandas: MeuAnuncio[];
  agora: number;
}

const fim = (e: Ensaio) => e.dataInicio + e.duracaoMin * 60_000;

/** Próximo Ensaio da pessoa: prioriza os das Bandas que ela gerencia; ignora o que já passou ou ela recusou. */
export function proximoEnsaioDe(ensaios: Ensaio[], agora: number): Ensaio | null {
  const futuros = ensaios.filter(e => fim(e) >= agora);
  return futuros.find(e => e.podeGerir) || futuros.find(e => e.meuStatus !== 'recusado') || null;
}

export function escolherProximoPasso({ ensaios, conversas, bandas, agora }: Entrada): { principal: Passo; outros: Passo[] } {
  const minhasBandas = bandas.filter(b => !b.removido);
  const idsIntegrante = new Set(minhasBandas.filter(b => b.meuPapel === 'integrante').map(b => b.id));
  const proximo = proximoEnsaioDe(ensaios, agora);

  const passos: Passo[] = [];

  if (proximo && proximo.meuStatus === 'pendente') passos.push({ tipo: 'responder-presenca', ensaio: proximo });

  const aprovada = conversas.find(c => !c.souAutor && c.decisao === 'aprovado' && !c.encerrado && !idsIntegrante.has(c.anuncio.id));
  if (aprovada) passos.push({ tipo: 'aprovado', conversa: aprovada });

  const pendentes = conversas.filter(c => c.souAutor && c.decisao === 'pendente' && !c.encerrado);
  if (pendentes.length > 0) {
    const bandasDasPendentes = new Set(pendentes.map(c => c.anuncio.id));
    passos.push({ tipo: 'triar', quantidade: pendentes.length, anuncioId: bandasDasPendentes.size === 1 ? pendentes[0].anuncio.id : null });
  }

  if (proximo && proximo.meuStatus !== 'pendente') passos.push({ tipo: 'proximo-ensaio', ensaio: proximo });

  if (!proximo && minhasBandas.length > 0) passos.push({ tipo: 'marcar-ensaio', banda: minhasBandas[0] });

  const esperando = conversas.filter(c => !c.souAutor && c.estadoCandidatura === 'pendente' && !c.encerrado && !idsIntegrante.has(c.anuncio.id));
  if (esperando.length > 0) passos.push({ tipo: 'aguardando', conversa: esperando[0], quantidade: esperando.length });

  if (passos.length === 0) return { principal: { tipo: 'comecar' }, outros: [] };
  return { principal: passos[0], outros: passos.slice(1).filter(p => p.tipo === 'aprovado' || p.tipo === 'triar') };
}
