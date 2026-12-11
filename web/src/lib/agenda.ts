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

function formatarUtcIcs(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escaparIcs(texto: string): string {
  return texto
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function octetosUtf8(ch: string): number {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp <= 0x7f) return 1;
  if (cp <= 0x7ff) return 2;
  if (cp <= 0xffff) return 3;
  return 4;
}

/** Quebra linhas acima de 75 octetos UTF-8 conforme RFC 5545 §3.1 (`\r\n `), sem partir caracteres multibyte. */
function dobrarLinhaIcs(linha: string): string {
  const partes: string[] = [];
  let atual = '';
  let bytes = 0;
  for (const ch of linha) {
    const tam = octetosUtf8(ch);
    if (bytes + tam > 75 && atual.length > 0) {
      partes.push(atual);
      atual = ` ${ch}`;
      bytes = 1 + tam;
    } else {
      atual += ch;
      bytes += tam;
    }
  }
  partes.push(atual);
  return partes.join('\r\n');
}

function tituloAgenda(ensaio: Ensaio): string {
  return `${ensaio.banda.titulo} — ${ensaio.titulo}`;
}

function detalhesAgenda(ensaio: Ensaio, origem: string): string {
  const linhas: string[] = [];
  const itens = pautaPendente(ensaio);
  if (itens.length > 0) {
    linhas.push('Pauta:');
    for (const item of itens) linhas.push(`- ${item}`);
    linhas.push('');
  }
  linhas.push(`Confirmar presença: ${urlDoEnsaio(ensaio.id, origem)}`);
  return linhas.join('\n');
}

/** Link para abrir o Ensaio preenchido no Google Agenda (com RRULE semanal se repetir). */
export function urlGoogleAgenda(ensaio: Ensaio, origem: string): string {
  const inicio = formatarUtcIcs(ensaio.dataInicio);
  const fim = formatarUtcIcs(ensaio.dataInicio + ensaio.duracaoMin * 60_000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: tituloAgenda(ensaio),
    dates: `${inicio}/${fim}`,
    details: detalhesAgenda(ensaio, origem)
  });
  const local = ensaio.localTexto.trim();
  if (local) params.set('location', local);
  if (ensaio.repete) params.set('recur', 'RRULE:FREQ=WEEKLY');
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Conteúdo RFC 5545 (.ics) válido com CRLF, datas em UTC e RRULE semanal quando o Ensaio se repete. */
export function gerarIcsEnsaio(ensaio: Ensaio, origem: string, agoraMs = Date.now()): string {
  const inicio = formatarUtcIcs(ensaio.dataInicio);
  const fim = formatarUtcIcs(ensaio.dataInicio + ensaio.duracaoMin * 60_000);
  const local = ensaio.localTexto.trim();
  const url = urlDoEnsaio(ensaio.id, origem);

  const linhas: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Garage Rock//Ensaios//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:ensaio-${ensaio.id}@garage-rock`,
    `DTSTAMP:${formatarUtcIcs(agoraMs)}`,
    `DTSTART:${inicio}`,
    `DTEND:${fim}`,
    `SUMMARY:${escaparIcs(tituloAgenda(ensaio))}`
  ];
  if (local) linhas.push(`LOCATION:${escaparIcs(local)}`);
  linhas.push(`DESCRIPTION:${escaparIcs(detalhesAgenda(ensaio, origem))}`);
  linhas.push(`URL:${url}`);
  if (ensaio.repete) linhas.push('RRULE:FREQ=WEEKLY');
  linhas.push('END:VEVENT', 'END:VCALENDAR');
  return `${linhas.map(dobrarLinhaIcs).join('\r\n')}\r\n`;
}

/** Dispara o download do arquivo .ics do Ensaio no navegador. */
export function baixarIcsEnsaio(ensaio: Ensaio, origem: string, agoraMs = Date.now()): void {
  const conteudo = gerarIcsEnsaio(ensaio, origem, agoraMs);
  const blob = new Blob([conteudo], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = `ensaio-${ensaio.id}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
