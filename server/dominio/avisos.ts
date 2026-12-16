// Módulo Avisos (ticket 15): emitir um Aviso grava a linha na transação em curso e agenda o push para depois do
// commit (`db.depois`; rollback não manda push). O Aviso guarda o evento e as referências (Candidatura, Banda, Ensaio,
// Vaga); título, resumo e URL saem na leitura, sempre na hora de Brasília (ADR 0003). Avisos gravados antes do módulo,
// sem evento, mostram o `resumo` que ficou no banco; os novos gravam lá também o texto da emissão, para o código anterior.
import { and, desc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { anuncios, avisos, contatos, ensaioParticipantes, ensaioSeries, ensaios, usuarios, vagas } from '../db/schema.js';
import { json, juntar } from './comum.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { CargaPush } from '../push.js';
import { FUSO_BRASILIA, formatarDataCurta, formatarDataHoraCurta, formatarDataHoraRelativa, formatarRepeticao } from '../../shared/tempo.js';
import { REGIOES } from '../../shared/catalogo.js';
import type { Aviso, EventoAviso, NivelVaga, ProximoEnsaioResumo, StatusPresenca, TipoAviso } from '../../shared/tipos.js';

/** O que cada evento guarda além das referências. */
interface DadosDoEvento {
  candidatura: { porVaga: boolean; instrumentos: string[] };
  'convite-estou-disponivel': { instrumento: string };
  'candidatura-aprovada': object;
  'candidatura-recusada': object;
  'candidatura-reaberta': object;
  'convite-de-formacao-aceito': { instrumento: string };
  'entrou-pelo-link-da-banda': { instrumento: string };
  efetivado: { instrumento: string };
  'vaga-nova': object;
  'ensaio-marcado': object;
  tryout: { instrumentos: string[] };
  'ensaio-cancelado': object;
  presenca: { status: 'confirmado' | 'recusado' };
  lembrete: object;
  'serie-marcada': object;
  'serie-cancelada': object;
  'enquete-aberta': { tituloEnquete: string; opcoes: number[] };
  'enquete-confirmada': object;
  'enquete-cancelada': { tituloEnquete: string };
  'reserva-solicitada': { salaNome: string };
  'reserva-aprovada': { salaNome: string };
  'reserva-recusada': { salaNome: string; justificativa: string; qtdSugestoes: number };
  'reserva-sugestao-aceita': { salaNome: string };
  'banda-criada-escola': { escolaNome: string; instrumento: string; ehLider: boolean };
  'lideranca-transferida': { novoLiderNome: string; souNovoLider: boolean; escolaNome?: string };
}

interface Referencias {
  /** Quem recebe o Aviso. */
  para: number;
  /** Quem causou o Aviso (para o lembrete, quem marcou o Ensaio). */
  de: number;
  anuncioId: number;
  contatoId?: number | null;
  ensaioId?: number;
  vagaId?: number;
}

/** Um Aviso a emitir: o evento, as referências e os dados do evento. */
export type Emissao = { [E in EventoAviso]: { evento: E } & Referencias & DadosDoEvento[E] }[EventoAviso];

const TIPO: Record<EventoAviso, TipoAviso> = {
  candidatura: 'interesse',
  'convite-estou-disponivel': 'decisao',
  'candidatura-aprovada': 'decisao',
  'candidatura-recusada': 'decisao',
  'candidatura-reaberta': 'decisao',
  'convite-de-formacao-aceito': 'convite',
  'entrou-pelo-link-da-banda': 'convite',
  efetivado: 'convite',
  'vaga-nova': 'vaga',
  'ensaio-marcado': 'ensaio',
  tryout: 'ensaio',
  'ensaio-cancelado': 'ensaio',
  presenca: 'ensaio',
  lembrete: 'ensaio',
  'serie-marcada': 'ensaio',
  'serie-cancelada': 'ensaio',
  'enquete-aberta': 'ensaio',
  'enquete-confirmada': 'ensaio',
  'enquete-cancelada': 'ensaio',
  'reserva-solicitada': 'ensaio',
  'reserva-aprovada': 'ensaio',
  'reserva-recusada': 'ensaio',
  'reserva-sugestao-aceita': 'ensaio',
  'banda-criada-escola': 'convite',
  'lideranca-transferida': 'convite'
};

/** O que a leitura de um Aviso traz do banco para montar o texto. */
interface Contexto {
  /** Quando o texto é montado: o lembrete diz "hoje" ou "amanhã" a partir daqui. */
  agora: number;
  tipo: TipoAviso;
  resumo: string;
  de: string;
  banda: string;
  anuncioId: number | null;
  contatoId: number | null;
  /** `serieInicio`: a primeira ocorrência da série, de onde saem o dia da semana e a hora (Ensaio que se repete). */
  ensaio: { id: number; titulo: string; dataInicio: number; meuStatus: StatusPresenca | null; serieInicio: number | null } | null;
  vaga: { instrumento: string } | null;
}

interface Texto { resumo: string; url: string; push: CargaPush | null }

const quando = (ms: number) => formatarDataHoraCurta(ms, { fuso: FUSO_BRASILIA });
/** "toda sexta às 19:00" e "04/12" de uma ocorrência de série. */
const regraDe = (e: NonNullable<Contexto['ensaio']>) => formatarRepeticao(e.serieInicio ?? e.dataInicio, { fuso: FUSO_BRASILIA });
const diaDe = (ms: number) => formatarDataCurta(ms, { fuso: FUSO_BRASILIA });

const conversa = (c: Contexto) => (c.contatoId ? `/conversa/${c.contatoId}` : '/avisos');
const minhaBanda = (c: Contexto) => (c.anuncioId ? `/meus-anuncios/${c.anuncioId}` : '/avisos');

/** Destino de um Aviso antigo, pelo tipo, como a tela de Avisos já fazia. */
function urlPorTipo(c: Contexto): string {
  switch (c.tipo) {
    case 'interesse':
    case 'decisao': return conversa(c);
    case 'convite': return minhaBanda(c);
    case 'ensaio': return '/ensaios';
    case 'vaga': return c.anuncioId ? `/anuncio/${c.anuncioId}` : '/mural';
  }
}

const decisao = (resumo: string, titulo: (banda: string) => string, corpo: string) => (c: Contexto): Texto => {
  const url = conversa(c);
  return { resumo, url, push: { titulo: titulo(c.banda), corpo, url } };
};

/** Texto de cada evento. `null` quando falta a referência de que o texto depende: vale o resumo gravado. */
const TEXTOS: { [E in EventoAviso]: (c: Contexto, d: DadosDoEvento[E]) => Texto | null } = {
  candidatura: (c, d) => {
    const instrumentos = d.instrumentos ?? [];
    const sobre = d.porVaga ? `em ${juntar(instrumentos)}` : (instrumentos.length ? `oferecendo ${juntar(instrumentos)}` : 'na formação em aberto');
    const url = conversa(c);
    return { resumo: sobre, url, push: { titulo: `Nova candidatura · ${c.banda}`, corpo: `${c.de} se candidatou ${sobre}`, url } };
  },
  'convite-estou-disponivel': (c, d) => decisao('convidado', b => `Convite · ${b}`,
    `${c.de} viu que você está disponível e convidou você para tocar ${d.instrumento}. Responda na Conversa.`)(c),
  'candidatura-aprovada': decisao('aprovado', b => `Candidatura aprovada · ${b}`, 'A banda aprovou sua candidatura para avançar.'),
  'candidatura-recusada': decisao('recusado', b => `Atualização · ${b}`, 'A banda seguiu com outro perfil desta vez.'),
  'candidatura-reaberta': decisao('reaberto', b => `Candidatura reaberta · ${b}`, 'A banda colocou sua candidatura de volta em análise.'),
  'convite-de-formacao-aceito': (c, d) => ({
    resumo: `aceitou o convite como ${d.instrumento}`,
    url: minhaBanda(c),
    push: { titulo: 'Convite de formação aceito', corpo: `${c.de} aceitou aparecer como ${d.instrumento} em ${c.banda}. Confirme o vínculo.`, url: minhaBanda(c) }
  }),
  'entrou-pelo-link-da-banda': (c, d) => ({
    resumo: `entrou na banda como ${d.instrumento}`,
    url: minhaBanda(c),
    push: { titulo: `Novo integrante em ${c.banda}`, corpo: `${c.de} entrou na banda como ${d.instrumento}.`, url: minhaBanda(c) }
  }),
  efetivado: (c, d) => ({
    resumo: `adicionou você como integrante (${d.instrumento})`,
    url: minhaBanda(c),
    push: {
      titulo: `Você entrou em ${c.banda}!`,
      corpo: `${c.de} adicionou você como integrante (${d.instrumento}). Agora você vê a agenda e os ensaios da banda.`,
      url: minhaBanda(c)
    }
  }),
  // O push de vagas é um só por dia, montado pelo Alerta de vaga.
  'vaga-nova': c => (c.vaga ? { resumo: c.vaga.instrumento, url: urlPorTipo(c), push: null } : null),
  'ensaio-marcado': ({ ensaio: e, ...c }) => e && {
    resumo: `marcou "${e.titulo}" em ${quando(e.dataInicio)}`,
    url: '/ensaios',
    push: { titulo: `Novo ensaio · ${c.banda}`, corpo: `${c.de} marcou "${e.titulo}" em ${quando(e.dataInicio)}.`, url: '/ensaios' }
  },
  tryout: ({ ensaio: e, ...c }, d) => e && {
    resumo: `convidou você para um tryout (${(d.instrumentos ?? []).join(', ')}) em ${quando(e.dataInicio)}`,
    url: '/avisos',
    push: {
      titulo: `Convite de tryout · ${c.banda}`,
      corpo: `${c.banda} convidou você para testar ${(d.instrumentos ?? []).join(', ')} em ${quando(e.dataInicio)}.`,
      url: '/avisos'
    }
  },
  'ensaio-cancelado': ({ ensaio: e, ...c }) => e && {
    resumo: `cancelou "${e.titulo}" de ${quando(e.dataInicio)}`,
    url: '/ensaios',
    push: { titulo: `Ensaio cancelado · ${c.banda}`, corpo: `${c.de} cancelou "${e.titulo}" (${quando(e.dataInicio)}).`, url: '/ensaios' }
  },
  presenca: ({ ensaio: e, ...c }, d) => {
    if (!e) return null;
    const verbo = d.status === 'confirmado' ? 'confirmou presença' : 'avisou que não poderá ir';
    return {
      resumo: `${verbo} em "${e.titulo}" (${quando(e.dataInicio)})`,
      url: '/ensaios',
      push: { titulo: `${c.de} ${verbo}`, corpo: `${c.banda} · ${e.titulo} (${quando(e.dataInicio)})`, url: '/ensaios' }
    };
  },
  // O lembrete leva ao Ensaio, onde dá para responder a Presença; quem ainda não respondeu recebe a pergunta.
  lembrete: ({ ensaio: e, ...c }) => {
    if (!e) return null;
    const resumo = `"${e.titulo}" começa ${formatarDataHoraRelativa(e.dataInicio, c.agora, { fuso: FUSO_BRASILIA })}`;
    const url = `/ensaios?ensaio=${e.id}`;
    return { resumo, url, push: { titulo: `Lembrete · ${c.banda}`, corpo: `${resumo}.${e.meuStatus === 'pendente' ? ' Você vai?' : ''}`, url } };
  },
  // Ensaio que se repete (ticket 16): um Aviso para a série inteira, que leva à primeira ocorrência.
  'serie-marcada': ({ ensaio: e, ...c }) => {
    if (!e) return null;
    const resumo = `marcou "${e.titulo}" ${regraDe(e)}, a partir de ${diaDe(e.dataInicio)}`;
    const url = `/ensaios?ensaio=${e.id}`;
    return { resumo, url, push: { titulo: `Novo ensaio · ${c.banda}`, corpo: `${c.de} ${resumo}.`, url } };
  },
  'serie-cancelada': ({ ensaio: e, ...c }) => {
    if (!e) return null;
    const resumo = `cancelou "${e.titulo}" (${regraDe(e)}) a partir de ${diaDe(e.dataInicio)}`;
    return { resumo, url: '/ensaios', push: { titulo: `Ensaio cancelado · ${c.banda}`, corpo: `${c.de} ${resumo}.`, url: '/ensaios' } };
  },
  'enquete-aberta': (c, d) => {
    const datas = (d.opcoes ?? []).slice().sort((a, b) => a - b).map(quando);
    const resumo = datas.length
      ? `abriu enquete para "${d.tituloEnquete}" (${datas.length} opções, a partir de ${datas[0]})`
      : `abriu enquete para "${d.tituloEnquete}"`;
    return {
      resumo,
      url: '/ensaios',
      push: {
        titulo: `Combinar horário · ${c.banda}`,
        corpo: datas.length
          ? `${c.de} abriu enquete para "${d.tituloEnquete}" (${datas.join(', ')}).`
          : `${c.de} abriu enquete para "${d.tituloEnquete}".`,
        url: '/ensaios'
      }
    };
  },
  'enquete-confirmada': ({ ensaio: e, ...c }) => {
    if (!e) return null;
    const resumo = `Horário confirmado para "${e.titulo}" (${quando(e.dataInicio)})`;
    const url = `/ensaios?ensaio=${e.id}`;
    return {
      resumo,
      url,
      push: {
        titulo: `Horário confirmado · ${c.banda}`,
        corpo: `${resumo}.`,
        url
      }
    };
  },
  'enquete-cancelada': (c, d) => ({
    resumo: `cancelou a enquete "${d.tituloEnquete}"`,
    url: '/ensaios',
    push: {
      titulo: `Enquete cancelada · ${c.banda}`,
      corpo: `${c.de} cancelou a enquete "${d.tituloEnquete}".`,
      url: '/ensaios'
    }
  }),
  'reserva-solicitada': ({ ensaio: e, ...c }, d) => (e ? {
    resumo: `pediu reserva da ${d.salaNome} em ${quando(e.dataInicio)}`,
    url: '/escola?secao=reservas',
    push: { titulo: `Nova reserva · ${d.salaNome}`, corpo: `${c.banda} pediu ${d.salaNome} para ${quando(e.dataInicio)}.`, url: '/escola?secao=reservas' }
  } : null),
  'reserva-aprovada': ({ ensaio: e, ...c }, d) => (e ? {
    resumo: `aprovou a sala ${d.salaNome} para "${e.titulo}" em ${quando(e.dataInicio)}`,
    url: `/ensaios?ensaio=${e.id}`,
    push: { titulo: `Sala aprovada · ${c.banda}`, corpo: `${d.salaNome} confirmada para "${e.titulo}" em ${quando(e.dataInicio)}.`, url: `/ensaios?ensaio=${e.id}` }
  } : null),
  'reserva-recusada': ({ ensaio: e, ...c }, d) => (e ? {
    resumo: `recusou a sala ${d.salaNome} (${d.justificativa})${d.qtdSugestoes ? ` e sugeriu ${d.qtdSugestoes} horário(s)` : ''}`,
    url: `/ensaios?ensaio=${e.id}`,
    push: {
      titulo: `Sala recusada · ${c.banda}`,
      corpo: `${d.salaNome}: ${d.justificativa}${d.qtdSugestoes ? ` Veja ${d.qtdSugestoes} sugestão(ões) no app.` : ''}`,
      url: `/ensaios?ensaio=${e.id}`
    }
  } : null),
  'reserva-sugestao-aceita': ({ ensaio: e, ...c }, d) => (e ? {
    resumo: `aceitou o horário sugerido para ${d.salaNome} em ${quando(e.dataInicio)}`,
    url: '/escola?secao=agenda',
    push: {
      titulo: `Sugestão aceita · ${d.salaNome}`,
      corpo: `${c.banda} confirmou ${d.salaNome} para ${quando(e.dataInicio)}.`,
      url: '/escola?secao=agenda'
    }
  } : null),
  'banda-criada-escola': (c, d) => ({
    resumo: d.ehLider
      ? `montou a banda "${c.banda}" pela ${d.escolaNome} com você na liderança (${d.instrumento})`
      : `adicionou você à banda "${c.banda}" pela ${d.escolaNome} (${d.instrumento})`,
    url: minhaBanda(c),
    push: {
      titulo: `Nova banda · ${c.banda}`,
      corpo: `A ${d.escolaNome} montou a banda "${c.banda}" com você (${d.instrumento}).`,
      url: minhaBanda(c)
    }
  }),
  'lideranca-transferida': (c, d) => {
    const url = minhaBanda(c);
    const titulo = d.souNovoLider ? `Você é líder · ${c.banda}` : `Nova liderança · ${c.banda}`;
    const resumo = d.escolaNome
      ? (d.souNovoLider
        ? `definiu você como líder da banda pela ${d.escolaNome}`
        : `definiu ${d.novoLiderNome} como novo líder da banda pela ${d.escolaNome}`)
      : (d.souNovoLider
        ? 'passou a liderança da banda para você'
        : `passou a liderança da banda para ${d.novoLiderNome}`);
    const corpo = d.escolaNome
      ? (d.souNovoLider
        ? `A ${d.escolaNome} definiu você como líder de "${c.banda}".`
        : `A ${d.escolaNome} definiu ${d.novoLiderNome} como novo líder de "${c.banda}".`)
      : (d.souNovoLider
        ? `${c.de} passou a liderança de "${c.banda}" para você.`
        : `${c.de} passou a liderança de "${c.banda}" para ${d.novoLiderNome}.`);
    return { resumo, url, push: { titulo, corpo, url } };
  }
};

const EVENTOS = new Set(Object.keys(TIPO));
const eventoDe = (s: string | null): EventoAviso | null => (s && EVENTOS.has(s) ? (s as EventoAviso) : null);

function textoDo(evento: EventoAviso | null, dados: string, c: Contexto): Texto {
  const texto = evento ? (TEXTOS[evento] as (c: Contexto, d: unknown) => Texto | null)(c, json<object>(dados, {})) : null;
  return texto ?? { resumo: c.resumo, url: urlPorTipo(c), push: null };
}

export function criarAvisos({
  db,
  agora,
  notificar = () => {}
}: {
  db: Banco;
  agora: () => number;
  notificar?: (usuarioId: number, carga: CargaPush) => void;
}) {
  /** Avisos com tudo o que o texto precisa, na transação em curso quando houver. */
  async function ler(onde: SQL, limite?: number) {
    const consulta = db.orm.select({
      id: avisos.id,
      para: avisos.usuarioId,
      tipo: avisos.tipo,
      evento: avisos.evento,
      dados: avisos.dados,
      resumo: avisos.resumo,
      contatoId: avisos.contatoId,
      anuncioId: sql<number | null>`COALESCE(${avisos.anuncioId}, ${contatos.anuncioId})`,
      ensaioId: avisos.ensaioId,
      lido: avisos.lido,
      em: avisos.criadoEm,
      titulo: anuncios.titulo,
      regiao: anuncios.regiao,
      vagaId: vagas.id,
      vagaInstrumento: vagas.instrumento,
      vagaNivel: vagas.nivel,
      vagaAberta: vagas.aberta,
      ensaioTitulo: ensaios.titulo,
      ensaioInicio: ensaios.dataInicio,
      ensaioDuracao: ensaios.duracaoMin,
      ensaioLocal: ensaios.localTexto,
      ensaioCancelado: ensaios.canceladoEm,
      serieInicio: ensaioSeries.inicio,
      partInstrumentos: ensaioParticipantes.instrumentos,
      partStatus: ensaioParticipantes.status,
      deId: usuarios.id,
      deNome: usuarios.nome,
      deInstrumentos: usuarios.instrumentos,
      deTemFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
      deFotoVersao: usuarios.fotoAtualizadaEm
    })
      .from(avisos)
      .innerJoin(usuarios, eq(usuarios.id, avisos.deId))
      .leftJoin(contatos, eq(contatos.id, avisos.contatoId))
      .leftJoin(anuncios, eq(anuncios.id, sql`COALESCE(${avisos.anuncioId}, ${contatos.anuncioId})`))
      .leftJoin(vagas, eq(vagas.id, avisos.vagaId))
      .leftJoin(ensaios, eq(ensaios.id, avisos.ensaioId))
      .leftJoin(ensaioSeries, eq(ensaioSeries.id, ensaios.serieId))
      .leftJoin(ensaioParticipantes, and(eq(ensaioParticipantes.ensaioId, avisos.ensaioId), eq(ensaioParticipantes.usuarioId, avisos.usuarioId)))
      .where(onde)
      .orderBy(desc(avisos.id));
    const linhas = limite ? await consulta.limit(limite) : await consulta;
    const t = agora();
    return linhas.map(n => {
      const tipo = n.tipo as TipoAviso;
      const evento = eventoDe(n.evento);
      const status = (n.partStatus ?? null) as StatusPresenca | null;
      const texto = textoDo(evento, n.dados, {
        agora: t,
        tipo,
        resumo: n.resumo,
        de: n.deNome,
        banda: n.titulo || '',
        anuncioId: n.anuncioId,
        contatoId: n.contatoId,
        ensaio: n.ensaioId && n.ensaioTitulo !== null && n.ensaioInicio !== null
          ? { id: n.ensaioId, titulo: n.ensaioTitulo, dataInicio: n.ensaioInicio, meuStatus: status, serieInicio: n.serieInicio ?? null }
          : null,
        vaga: n.vagaId ? { instrumento: n.vagaInstrumento! } : null
      });
      // Ensaio cancelado sai sem o resumo do Ensaio, para a tela não oferecer a resposta de Presença.
      const ensaio: ProximoEnsaioResumo | null = n.ensaioId && n.ensaioInicio !== null && !n.ensaioCancelado ? {
        id: n.ensaioId,
        titulo: n.ensaioTitulo!,
        dataInicio: n.ensaioInicio,
        duracaoMin: n.ensaioDuracao!,
        localTexto: n.ensaioLocal!,
        instrumentos: json<string[]>(n.partInstrumentos || '[]', []),
        status: status || 'confirmado',
        meuStatus: status || 'confirmado'
      } : null;
      const aviso: Aviso = {
        id: n.id,
        tipo,
        evento,
        url: texto.url,
        contatoId: n.contatoId,
        anuncioId: n.anuncioId,
        ensaioId: n.ensaioId ?? null,
        ensaio,
        vaga: n.vagaId ? { id: n.vagaId, instrumento: n.vagaInstrumento!, nivel: n.vagaNivel as NivelVaga, aberta: Boolean(n.vagaAberta) } : null,
        regiao: n.vagaId ? (REGIOES.find(r => r === n.regiao) ?? null) : null,
        de: {
          id: n.deId,
          nome: n.deNome,
          instrumentos: json<string[]>(n.deInstrumentos, []),
          temFoto: Boolean(n.deTemFoto),
          fotoVersao: n.deFotoVersao || 0
        },
        resumo: texto.resumo,
        titulo: n.titulo || '',
        lido: Boolean(n.lido),
        em: n.em
      };
      return { aviso, para: n.para, push: texto.push };
    });
  }

  return {
    /**
     * Grava os Avisos na transação em curso e agenda um push por Aviso para depois do commit, com o mesmo texto que a
     * leitura monta. `push: false` grava só o Aviso (o Alerta de vaga manda o próprio push, um por dia).
     */
    async emitir(itens: Emissao[], { push = true }: { push?: boolean } = {}): Promise<void> {
      if (!itens.length) return;
      const t = agora();
      const ids = (await db.orm.insert(avisos).values(itens.map(({ evento, para, de, anuncioId, contatoId, ensaioId, vagaId, ...dados }) => ({
        usuarioId: para,
        tipo: TIPO[evento],
        evento,
        dados: JSON.stringify(dados),
        contatoId: contatoId ?? null,
        anuncioId,
        ensaioId: ensaioId ?? null,
        vagaId: vagaId ?? null,
        deId: de,
        criadoEm: t
      }))).returning({ id: avisos.id })).map(r => r.id);
      const lidos = (await ler(inArray(avisos.id, ids))).reverse();
      // O texto montado também vai para `resumo`: se o deploy voltar ao código anterior, que só lê o `resumo`, o Aviso
      // não aparece vazio. A leitura daqui continua montando o texto pelo evento.
      const valores = sql.join(lidos.map(x => sql`(${x.aviso.id}::bigint, ${x.aviso.resumo}::text)`), sql`, `);
      await db.orm.execute(sql`UPDATE ${avisos} SET resumo = v.resumo FROM (VALUES ${valores}) AS v(id, resumo) WHERE ${avisos.id} = v.id`);
      if (!push) return;
      const cargas = lidos.filter(x => x.push);
      db.depois(() => {
        for (const x of cargas) notificar(x.para, x.push!);
      });
    },

    /** Os 100 Avisos mais recentes da pessoa, com o texto montado agora. */
    async listar(ctx: ContextoSessao): Promise<Aviso[]> {
      return (await ler(and(eq(avisos.usuarioId, ctx.usuario.id), ne(avisos.tipo, 'mensagem'))!, 100)).map(x => x.aviso);
    }
  };
}

export type ServicoAvisos = ReturnType<typeof criarAvisos>;
