// Números da semana do piloto: só leitura, sem efeito colateral. Semana de segunda 00:00 a
// domingo 23:59 na hora de Brasília (ADR 0003), mesmo com o servidor em UTC.
import { and, eq, gte, inArray, isNull, min } from 'drizzle-orm';
import type { Banco } from '../db/index.js';
import { anuncios, contatos, ensaioNotas, ensaios, integrantes, mensagens, usuarios } from '../db/schema.js';

const DIA = 86_400_000;
const SEMANA = 7 * DIA;
// Brasília é UTC-3 o ano todo (sem horário de verão desde 2019; ADR 0003).
const DESLOCAMENTO_BRASILIA = 3 * 3_600_000;

export interface NumerosDaSemana {
  /** Segunda-feira 00:00 de Brasília, em ms. */
  inicio: number;
  /** Segunda-feira de Brasília como AAAA-MM-DD. */
  segunda: string;
  /** Semana ainda em andamento. */
  parcial: boolean;
  bandasAtivas: number;
  cadastros: number;
  bandasCriadas: number;
  anunciosComConversaDosDoisLados: number;
  ensaiosRealizados: number;
}

/** Início (segunda 00:00 de Brasília) da semana que contém o instante `ms`. */
export function inicioDaSemana(ms: number): number {
  const local = ms - DESLOCAMENTO_BRASILIA;
  const diasDesdeSegunda = (new Date(local).getUTCDay() + 6) % 7;
  const meiaNoite = Math.floor(local / DIA) * DIA;
  return meiaNoite - diasDesdeSegunda * DIA + DESLOCAMENTO_BRASILIA;
}

const dataBrasilia = (ms: number) => new Date(ms - DESLOCAMENTO_BRASILIA).toISOString().slice(0, 10);

export async function numerosDaSemana(db: Banco, agora: number, semanas = 8): Promise<NumerosDaSemana[]> {
  const atual = inicioDaSemana(agora);
  const desde = atual - (semanas - 1) * SEMANA;
  const orm = db.orm;
  // Índice da semana (0 = mais antiga) de um instante; fora da janela devolve -1.
  const semanaDe = (ms: number) => {
    const i = Math.floor((ms - desde) / SEMANA);
    return i >= 0 && i < semanas ? i : -1;
  };
  const linhas = Array.from({ length: semanas }, (_, i): NumerosDaSemana => ({
    inicio: desde + i * SEMANA,
    segunda: dataBrasilia(desde + i * SEMANA),
    parcial: desde + i * SEMANA === atual,
    bandasAtivas: 0, cadastros: 0, bandasCriadas: 0, anunciosComConversaDosDoisLados: 0, ensaiosRealizados: 0
  }));
  const somar = (ms: number, campo: 'cadastros' | 'bandasCriadas' | 'anunciosComConversaDosDoisLados' | 'ensaiosRealizados') => {
    const i = semanaDe(ms);
    if (i >= 0) linhas[i][campo]++;
  };

  for (const u of await orm.select({ criadoEm: usuarios.criadoEm }).from(usuarios).where(gte(usuarios.criadoEm, desde))) {
    somar(u.criadoEm, 'cadastros');
  }
  for (const a of await orm.select({ publicadoEm: anuncios.publicadoEm }).from(anuncios).where(gte(anuncios.publicadoEm, desde))) {
    somar(a.publicadoEm, 'bandasCriadas');
  }

  const ensaiosDaJanela = await orm
    .select({ anuncioId: ensaios.anuncioId, dataInicio: ensaios.dataInicio })
    .from(ensaios)
    .where(and(isNull(ensaios.canceladoEm), gte(ensaios.dataInicio, desde)));
  for (const e of ensaiosDaJanela) if (e.dataInicio < agora) somar(e.dataInicio, 'ensaiosRealizados');

  // Bandas ativas: com dois ou mais Integrantes (Líder + vinculados, contados hoje) e, na semana,
  // um Ensaio não cancelado ou uma anotação de Ensaio criada.
  const atividade: Set<number>[] = linhas.map(() => new Set<number>());
  for (const e of ensaiosDaJanela) {
    const i = semanaDe(e.dataInicio);
    if (i >= 0) atividade[i].add(e.anuncioId);
  }
  const notas = await orm
    .select({ anuncioId: ensaios.anuncioId, criadoEm: ensaioNotas.criadoEm })
    .from(ensaioNotas)
    .innerJoin(ensaios, eq(ensaios.id, ensaioNotas.ensaioId))
    .where(gte(ensaioNotas.criadoEm, desde));
  for (const n of notas) {
    const i = semanaDe(n.criadoEm);
    if (i >= 0) atividade[i].add(n.anuncioId);
  }
  const candidatos = [...new Set(atividade.flatMap(s => [...s]))];
  const comVinculados = new Set<number>();
  if (candidatos.length) {
    const vinc = await orm
      .select({ anuncioId: integrantes.anuncioId })
      .from(integrantes)
      .innerJoin(anuncios, eq(anuncios.id, integrantes.anuncioId))
      .where(and(inArray(integrantes.anuncioId, candidatos), eq(integrantes.estado, 'vinculado'), isNull(anuncios.removidoEm)));
    for (const v of vinc) comVinculados.add(v.anuncioId);
  }
  atividade.forEach((s, i) => { linhas[i].bandasAtivas = [...s].filter(id => comVinculados.has(id)).length; });

  // Conversa dos dois lados: semana da primeira mensagem do lado que respondeu por último.
  // Por Anúncio, vale a primeira semana em que alguma Conversa chegou a esse ponto.
  const primeiras = await orm
    .select({
      contatoId: mensagens.contatoId, autorId: mensagens.autorId, anuncioId: contatos.anuncioId,
      donoId: anuncios.autorId, interessadoId: contatos.interessadoId, primeira: min(mensagens.criadaEm)
    })
    .from(mensagens)
    .innerJoin(contatos, eq(contatos.id, mensagens.contatoId))
    .innerJoin(anuncios, eq(anuncios.id, contatos.anuncioId))
    .groupBy(mensagens.contatoId, mensagens.autorId, contatos.anuncioId, anuncios.autorId, contatos.interessadoId);
  const porConversa = new Map<number, { anuncioId: number; dono?: number; interessado?: number }>();
  for (const p of primeiras) {
    const c = porConversa.get(p.contatoId) ?? { anuncioId: p.anuncioId };
    if (p.autorId === p.donoId) c.dono = Number(p.primeira);
    else if (p.autorId === p.interessadoId) c.interessado = Number(p.primeira);
    porConversa.set(p.contatoId, c);
  }
  const dosDoisLados = new Map<number, number>();
  for (const c of porConversa.values()) {
    if (c.dono === undefined || c.interessado === undefined) continue;
    const quando = Math.max(c.dono, c.interessado);
    const antes = dosDoisLados.get(c.anuncioId);
    if (antes === undefined || quando < antes) dosDoisLados.set(c.anuncioId, quando);
  }
  for (const quando of dosDoisLados.values()) somar(quando, 'anunciosComConversaDosDoisLados');

  return linhas.reverse();
}

const COLUNAS: [string, (n: NumerosDaSemana) => string][] = [
  ['Semana (segunda)', n => n.segunda + (n.parcial ? ' (parcial)' : '')],
  ['Bandas ativas', n => String(n.bandasAtivas)],
  ['Cadastros', n => String(n.cadastros)],
  ['Bandas criadas', n => String(n.bandasCriadas)],
  ['Anúncios com Conversa dos dois lados', n => String(n.anunciosComConversaDosDoisLados)],
  ['Ensaios realizados', n => String(n.ensaiosRealizados)]
];

/** Tabela de texto, da semana mais recente para a mais antiga. */
export function imprimirNumeros(linhas: NumerosDaSemana[]): string {
  const celulas = [COLUNAS.map(([t]) => t), ...linhas.map(l => COLUNAS.map(([, f]) => f(l)))];
  const largura = COLUNAS.map((_, c) => Math.max(...celulas.map(l => l[c].length)));
  return celulas
    .map(l => l.map((v, c) => (c === 0 ? v.padEnd(largura[c]) : v.padStart(largura[c]))).join('  '))
    .join('\n');
}
