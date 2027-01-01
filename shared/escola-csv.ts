// Parser e gerador de CSV compartilhado entre servidor e /escola (UTF-8 BOM + proteção contra CSV injection).
import { INSTRUMENTOS, type Instrumento } from './catalogo.js';
import type { LinhaResultadoImportacao, ReservaEscola, VisaoGeralEscola } from './tipos.js';
import { formatarDataHoraCurta, FUSO_BRASILIA } from './tempo.js';

const BOM = '\uFEFF';
const FORMULA_PREFIXO = /^[=+\-@\t\r]/;

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

const MAPA_INSTRUMENTOS = new Map<string, Instrumento>(
  INSTRUMENTOS.map(inst => [semAcento(inst), inst])
);

/** Normaliza um nome de instrumento para o catálogo oficial (tolerando caixa e acento). */
export function normalizarInstrumentoCsv(bruto: string): Instrumento | null {
  const chave = semAcento(bruto);
  return MAPA_INSTRUMENTOS.get(chave) ?? null;
}

/** Escapa uma célula CSV e neutraliza fórmulas (=, +, -, @) contra CSV injection no Excel/Sheets. */
export function escaparCelulaCsv(valor: string | number | null | undefined): string {
  let texto = valor === null || valor === undefined ? '' : String(valor);
  if (FORMULA_PREFIXO.test(texto)) texto = `'${texto}`;
  if (/[",\r\n;]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

/** Gera conteúdo CSV com UTF-8 BOM (abre acentos corretamente no Excel). */
export function gerarCsv(
  cabecalhos: readonly string[],
  linhas: readonly (readonly (string | number | null | undefined)[])[]
): string {
  const todas = [cabecalhos, ...linhas].map(linha => linha.map(escaparCelulaCsv).join(','));
  return BOM + todas.join('\r\n') + '\r\n';
}

export const MODELO_CSV_ALUNOS = gerarCsv(
  ['nome', 'email', 'instrumentos', 'faixa', 'responsavel_nome', 'responsavel_contato', 'autorizacao_lgpd'],
  [
    ['Lia Souza', 'lia.aluna@exemplo.com', 'Guitarra;Voz', 'adulto', '', '', ''],
    ['Enzo Silva', 'enzo.juvenil@exemplo.com', 'Bateria', 'menor', 'Cláudia Silva', '(61) 99999-0000', 'sim']
  ]
);

/** Detecta o delimitador (vírgula ou ponto e vírgula) fora de aspas na linha de cabeçalho. */
function detectarDelimitador(cabecalho: string): ',' | ';' {
  let virgulas = 0;
  let pontoVirgulas = 0;
  let emAspas = false;
  for (let i = 0; i < cabecalho.length; i++) {
    const c = cabecalho[i];
    if (c === '"') emAspas = !emAspas;
    else if (!emAspas && c === ',') virgulas++;
    else if (!emAspas && c === ';') pontoVirgulas++;
  }
  return pontoVirgulas > virgulas ? ';' : ',';
}

/** Parser RFC-4180 simples com suporte a aspas, quebras de linha dentro de aspas e delimitador `,` ou `;`. */
export function parsearCsvLinhas(bruto: string): string[][] {
  const texto = bruto.replace(/^\uFEFF/, '');
  const primeiraQuebra = texto.search(/\r?\n/);
  const primeiraLinha = primeiraQuebra === -1 ? texto : texto.slice(0, primeiraQuebra);
  const sep = detectarDelimitador(primeiraLinha);

  const linhas: string[][] = [];
  let atual: string[] = [];
  let campo = '';
  let emAspas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (emAspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          emAspas = false;
        }
      } else {
        campo += c;
      }
    } else if (c === '"') {
      emAspas = true;
    } else if (c === sep) {
      atual.push(campo.trim());
      campo = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      atual.push(campo.trim());
      if (atual.some(v => v !== '')) linhas.push(atual);
      atual = [];
      campo = '';
    } else {
      campo += c;
    }
  }
  atual.push(campo.trim());
  if (atual.some(v => v !== '')) linhas.push(atual);
  return linhas;
}

export interface EntradaAlunoCsv {
  linha: number;
  nome: string;
  email: string;
  instrumentos: string[];
  /** 'adulto' | 'menor' ou texto bruto inválido para ser rejeitado na validação do servidor (nunca silenciar). */
  faixaEtaria: string;
  responsavelNome: string;
  responsavelContato: string;
  consentimentoResponsavel: boolean;
}

const VERDADEIROS = new Set(['sim', 's', 'true', '1', 'ok', 'x', 'yes']);

function parsearFaixa(bruto: string): string {
  const v = semAcento(bruto);
  if (v === '' || v === 'adulto' || v === '18+' || v === 'maior' || v === 'maior de 18') return 'adulto';
  if (v === 'menor' || v === '-18' || v === 'juvenil' || v === 'menor de 18') return 'menor';
  return bruto.trim();
}

function parsearInstrumentos(bruto: string): string[] {
  return bruto
    .split(/[;|,]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(item => normalizarInstrumentoCsv(item) ?? item);
}

/** Converte um texto CSV em linhas estruturadas prontas para envio à API de importação em lote. */
export function parsearCsvAlunos(texto: string): { linhas: EntradaAlunoCsv[]; erroCabecalho?: string } {
  const matriz = parsearCsvLinhas(texto);
  if (matriz.length < 2) {
    return { linhas: [], erroCabecalho: 'O CSV precisa ter cabeçalho e pelo menos uma linha de aluno.' };
  }

  const cab = matriz[0].map(c => semAcento(c).replace(/\s+/g, '_'));
  const idx = (...nomes: string[]) => cab.findIndex(c => nomes.includes(c));

  const iNome = idx('nome', 'nome_do_aluno', 'aluno');
  const iEmail = idx('email', 'e-mail', 'e_mail');
  const iInst = idx('instrumentos', 'instrumento');
  if (iNome === -1 || iEmail === -1 || iInst === -1) {
    return {
      linhas: [],
      erroCabecalho: 'Cabeçalho inválido. Inclua ao menos as colunas: nome, email e instrumentos.'
    };
  }

  const iFaixa = idx('faixa', 'faixa_etaria', 'tipo');
  const iRespNome = idx('responsavel_nome', 'responsavel', 'nome_responsavel');
  const iRespContato = idx('responsavel_contato', 'contato_responsavel', 'telefone_responsavel');
  const iLgpd = idx('autorizacao_lgpd', 'consentimento_responsavel', 'lgpd', 'autorizacao');

  const linhas: EntradaAlunoCsv[] = [];
  for (let r = 1; r < matriz.length; r++) {
    const col = matriz[r];
    const ler = (i: number) => (i >= 0 && i < col.length ? col[i] : '');
    linhas.push({
      linha: r + 1,
      nome: ler(iNome),
      email: ler(iEmail),
      instrumentos: parsearInstrumentos(ler(iInst)),
      faixaEtaria: parsearFaixa(ler(iFaixa)),
      responsavelNome: ler(iRespNome),
      responsavelContato: ler(iRespContato),
      consentimentoResponsavel: VERDADEIROS.has(semAcento(ler(iLgpd)))
    });
  }
  return { linhas };
}

/** Gera CSV de credenciais apenas para os alunos criados no lote (uso único). */
export function gerarCsvCredenciaisLote(linhas: LinhaResultadoImportacao[]): string {
  const criados = linhas.filter(l => l.status === 'criado' && l.senhaTemporaria);
  return gerarCsv(
    ['Linha', 'Nome', 'E-mail', 'Faixa', 'Senha temporária (válida por 7 dias)'],
    criados.map(l => [
      l.linha,
      l.nome,
      l.email,
      l.faixaEtaria === 'menor' ? 'Juvenil (-18)' : 'Adulto (18+)',
      l.senhaTemporaria ?? ''
    ])
  );
}

/** Gera CSV completo do relatório mensal do /escola (resumo + uso por sala + reservas do mês). */
export function gerarCsvRelatorioMensal(
  itens: { escolaNome: string; visao: VisaoGeralEscola }[],
  agoraMs = Date.now()
): string {
  const linhas: (string | number)[][] = [];
  const mes = itens[0]?.visao.mesReferencia ?? '';

  linhas.push(['RELATÓRIO MENSAL DA ESCOLA', mes, '', '', '', '', '', '', '', '', '']);
  linhas.push([
    'Escola',
    'Alunos totais',
    'Adultos (18+)',
    'Juvenis (-18)',
    'Em bandas',
    'Horas reservadas',
    'Horas efetivas',
    'Ensaios aprovados / pendentes / recusados',
    'Compareceram / Faltas / Sem registro',
    'Taxa de comparecimento',
    ''
  ]);
  for (const { escolaNome, visao } of itens) {
    const m = visao.metricas;
    linhas.push([
      escolaNome,
      m.totalAlunos,
      m.alunosAdultos,
      m.alunosMenores,
      m.alunosEmBandas,
      `${m.horasReservadasMes}h`,
      `${m.horasEfetivasMes}h`,
      `${m.ensaiosAprovadosMes} / ${m.ensaiosPendentesMes} / ${m.ensaiosRecusadosMes}`,
      `${m.ensaiosCompareceramMes} / ${m.ensaiosNaoCompareceramMes} / ${m.ensaiosSemRegistroMes}`,
      m.taxaComparecimentoMes !== null ? `${m.taxaComparecimentoMes}%` : '—',
      ''
    ]);
  }

  linhas.push(['', '', '', '', '', '', '', '', '', '', '']);
  linhas.push(['USO POR SALA', '', '', '', '', '', '', '', '', '', '']);
  linhas.push(['Escola', 'Sala', 'Situação', 'Ensaios aprovados', 'Horas reservadas', 'Horas efetivas', 'Compareceram', 'Faltas', '', '', '']);
  for (const { escolaNome, visao } of itens) {
    for (const s of visao.usoPorSala) {
      linhas.push([
        escolaNome,
        s.nome,
        s.ativa ? 'Ativa' : 'Inativa',
        s.ensaiosMes,
        `${s.horasMes}h`,
        `${s.horasEfetivasMes}h`,
        s.compareceramMes,
        s.faltasMes,
        '',
        '',
        ''
      ]);
    }
  }

  linhas.push(['', '', '', '', '', '', '', '', '', '', '']);
  linhas.push(['RESERVAS DO MÊS', '', '', '', '', '', '', '', '', '', '']);
  linhas.push(['Escola', 'Data/Hora (Brasília)', 'Sala', 'Banda', 'Ensaio', 'Duração (min)', 'Situação', 'Comparecimento', 'Observação', '', '']);
  const todasReservas: { escolaNome: string; r: ReservaEscola }[] = itens
    .flatMap(({ escolaNome, visao }) => visao.reservasMes.map(r => ({ escolaNome, r })))
    .sort((a, b) => a.r.dataInicio - b.r.dataInicio);

  for (const { escolaNome, r } of todasReservas) {
    const rotuloStatus = r.status === 'aprovada' ? 'Aprovada' : r.status === 'recusada' ? 'Recusada' : 'Aguardando aprovação';
    const rotuloComp = r.comparecimento === 'compareceu'
      ? 'Compareceu'
      : r.comparecimento === 'nao_compareceu'
        ? 'Não compareceu'
        : r.status !== 'aprovada'
          ? '—'
          : (r.dataInicio + r.duracaoMin * 60_000 <= agoraMs ? 'Sem registro' : 'Previsto');
    linhas.push([
      escolaNome,
      formatarDataHoraCurta(r.dataInicio, { fuso: FUSO_BRASILIA }),
      r.salaNome,
      r.bandaTitulo,
      r.titulo,
      r.duracaoMin,
      rotuloStatus,
      rotuloComp,
      r.comparecimentoObs ?? '',
      '',
      ''
    ]);
  }

  return BOM + linhas.map(l => l.map(escaparCelulaCsv).join(',')).join('\r\n') + '\r\n';
}
