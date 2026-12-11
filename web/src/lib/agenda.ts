// Formatação de resumo para compartilhamento no WhatsApp e exportação de Ensaio para agenda.
import { formatarDataHora, formatarDuracao, type OpcoesTempo } from '@shared/tempo';
import type { Ensaio } from '@shared/tipos';

export function urlDoEnsaio(ensaioId: number, origem: string): string {
  const base = origem.replace(/\/+$/, '');
  return `${base}/ensaios?ensaio=${ensaioId}`;
}

export function pautaPendente(ensaio: Ensaio): string[] {
  return ensaio.notas
    .filter(n => n.momento === 'pauta' && !n.concluido)
    .map(n => n.texto.trim())
    .filter(Boolean);
}

/** Resumo limpo do Ensaio (Banda, título, data/hora, duração, local, Pauta pendente e link). Nunca inclui Pós-ensaio. */
export function resumoEnsaioParaCompartilhar(ensaio: Ensaio, origem: string, op: OpcoesTempo = {}): string {
  const linhas: string[] = [
    `${ensaio.banda.titulo} — ${ensaio.titulo}`,
    `Quando: ${formatarDataHora(ensaio.dataInicio, op)} (${formatarDuracao(ensaio.duracaoMin)})`
  ];
  const local = ensaio.localTexto.trim();
  if (local) linhas.push(`Local: ${local}`);

  const itens = pautaPendente(ensaio);
  if (itens.length > 0) {
    linhas.push('', 'Pauta:');
    for (const item of itens) linhas.push(`- ${item}`);
  }

  linhas.push('', `Confirmar presença: ${urlDoEnsaio(ensaio.id, origem)}`);
  return linhas.join('\n');
}

export function urlWhatsApp(texto: string): string {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
