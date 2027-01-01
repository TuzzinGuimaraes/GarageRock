// Escolas parceiras, vínculos multi-escola, contas juvenis (-18, ADR 0011), salas, bloqueios, reservas e métricas.
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import {
  anuncios,
  bandaMusicas,
  ensaioParticipantes,
  ensaios,
  ensaioSugestoesHorario,
  escolaSalaBloqueios,
  escolaSalas,
  escolas,
  escolaVinculos,
  estouDisponivel,
  integrantes,
  sessoes,
  usuarios,
  vagas
} from '../db/schema.js';
import { agruparPor, exigirAdmin, json, parsearDisponibilidade } from './comum.js';
import {
  gerarCredencialTemporaria,
  VALIDADE_SENHA_PRIMEIRO_ACESSO,
  type ContextoSessao,
  type ServicoContas
} from './contas.js';
import type { ServicoAvisos } from './avisos.js';
import type { ServicoBanda } from './banda.js';
import { DIAS_PARA_EXPIRAR } from './estou-disponivel.js';
import type { Banco } from '../db/index.js';
import { conflito, naoEncontrado, proibido, recusar, validar, validarId } from '../erros.js';
import {
  adicionarGestorEscolaSchema,
  criarAlunoEscolaSchema,
  criarBandaEscolaSchema,
  criarBloqueioSalaSchema,
  criarEscolaSchema,
  criarSalaEscolaSchema,
  editarEscolaAdminSchema,
  editarSalaEscolaSchema,
  emailSchema,
  importarAlunosLoteSchema,
  JANELA_COMPARECIMENTO_ANTES_MIN,
  mesReferenciaQuerySchema,
  recusarReservaSchema,
  registrarComparecimentoSchema,
  transferirLiderancaSchema,
  vincularAlunoEscolaSchema
} from '../../shared/schemas.js';
import { CIDADE_PILOTO, NIVEIS, REGIOES } from '../../shared/catalogo.js';
import { normalizarInstrumentoCsv } from '../../shared/escola-csv.js';
import {
  conflitaComBloqueio,
  expedientePadraoSemana,
  intervaloSemanaBrasilia,
  intervalosSobrepoem,
  validarExpediente,
  type ExpedienteDia
} from '../../shared/escola-agenda.js';
import {
  chaveDeData,
  deslocarMes,
  formatarHora,
  FUSO_BRASILIA,
  instanteDe,
  nomeDoMes,
  partesDoInstante
} from '../../shared/tempo.js';
import type {
  AgendaSemanaEscola,
  AlunoDisponivelEscola,
  AlunoEscola,
  BandaEscola,
  BloqueioSala,
  ComparecimentoReserva,
  EscolaAdmin,
  EscolaResumo,
  FaixaEtaria,
  GestorEscola,
  IntegranteBandaEscola,
  LinhaResultadoImportacao,
  Nivel,
  Regiao,
  ReservaEscola,
  RespostaComparecimentoReserva,
  ResultadoImportacaoLote,
  SalaEscola,
  SalaParaMusico,
  StatusReservaSala,
  SugestaoHorarioReserva,
  VisaoGeralEscola
} from '../../shared/tipos.js';

const DIA = 86_400_000;
const MINUTO = 60_000;

export const LIMPAR_COMPARECIMENTO = {
  reservaComparecimento: null,
  reservaComparecimentoObs: null,
  reservaComparecimentoPor: null,
  reservaComparecimentoEm: null
} as const;
const DIAS_PRIMEIRO_ACESSO = 7;

type LinhaEscola = typeof escolas.$inferSelect;
type LinhaSala = typeof escolaSalas.$inferSelect;
type LinhaBloqueio = typeof escolaSalaBloqueios.$inferSelect;

function escolaResumo(e: LinhaEscola): EscolaResumo {
  return {
    id: e.id,
    nome: e.nome,
    regiao: (REGIOES.find(r => r === e.regiao) ?? e.regiao) as Regiao,
    endereco: e.endereco,
    contato: e.contato,
    ativa: Boolean(e.ativa),
    criadaEm: e.criadaEm
  };
}

function parsearExpediente(raw: string): ExpedienteDia[] {
  const arr = json<ExpedienteDia[]>(raw, []);
  return Array.isArray(arr) && arr.length === 7 ? arr : expedientePadraoSemana();
}

function mapearBloqueio(b: LinhaBloqueio): BloqueioSala {
  return {
    id: b.id,
    salaId: b.salaId,
    tipo: b.tipo === 'pontual' ? 'pontual' : 'semanal',
    motivo: b.motivo,
    diaSemana: b.diaSemana ?? null,
    horaInicioMin: b.horaInicioMin ?? null,
    horaFimMin: b.horaFimMin ?? null,
    inicioEm: b.inicioEm ?? null,
    fimEm: b.fimEm ?? null,
    criadoEm: b.criadoEm
  };
}

function limitesMesBrasilia(
  agoraMs: number,
  mesIso?: string
): { inicioMesMs: number; fimMesMs: number; rotulo: string; mesIso: string } {
  const atual = partesDoInstante(agoraMs, { fuso: FUSO_BRASILIA });
  let ano = atual.ano;
  let mes = atual.mes;
  if (mesIso) {
    const [aStr, mStr] = mesIso.split('-');
    ano = Number(aStr);
    mes = Number(mStr);
    const diferencaMeses = (atual.ano - ano) * 12 + (atual.mes - mes);
    if (diferencaMeses < 0 || diferencaMeses > 12) {
      throw recusar('Escolha o mês atual ou um dos últimos 12 meses.');
    }
  }
  const inicioMesMs = instanteDe(chaveDeData(ano, mes, 1), '00:00', { fuso: FUSO_BRASILIA });
  const prox = deslocarMes(ano, mes, 1);
  const fimMesMs = instanteDe(chaveDeData(prox.ano, prox.mes, 1), '00:00', { fuso: FUSO_BRASILIA });
  return {
    inicioMesMs,
    fimMesMs,
    rotulo: `${nomeDoMes(mes)} ${ano}`,
    mesIso: `${ano}-${String(mes).padStart(2, '0')}`
  };
}

/** Cria uma Escola parceira (e opcionalmente vincula o primeiro Gestor) — usado pelo Admin API e CLI. */
export async function criarEscolaNoBanco(
  db: Banco,
  agora: () => number,
  criadoPorId: number | null,
  entrada: unknown
): Promise<EscolaResumo> {
  const d = validar(criarEscolaSchema, entrada);
  const t = agora();
  return db.transacao(async tx => {
    let gestorUsuario: { id: number; faixaEtaria: string; suspensoEm: number | null } | undefined;
    if (d.gestorEmail) {
      const [u] = await tx.select({
        id: usuarios.id,
        faixaEtaria: usuarios.faixaEtaria,
        suspensoEm: usuarios.suspensoEm
      }).from(usuarios).where(eq(usuarios.email, d.gestorEmail)).limit(1);
      if (!u) throw naoEncontrado('Conta do gestor não encontrada. Peça para criar a conta no app antes.');
      if (u.suspensoEm) throw proibido('A conta informada para gestor está suspensa.');
      if (u.faixaEtaria === 'menor') throw recusar('Uma Conta juvenil (-18) não pode ser Gestor da escola.');
      gestorUsuario = u;
    }

    const [criada] = await tx.insert(escolas).values({
      nome: d.nome,
      regiao: d.regiao,
      endereco: d.endereco,
      contato: d.contato,
      ativa: 1,
      criadaEm: t
    }).returning();

    if (gestorUsuario) {
      await tx.insert(escolaVinculos).values({
        escolaId: criada.id,
        usuarioId: gestorUsuario.id,
        papel: 'gestor',
        criadoPor: criadoPorId,
        criadoEm: t
      });
    }
    return escolaResumo(criada);
  });
}

export function criarEscola({
  db,
  agora,
  contas,
  banda: servicoBanda,
  avisos: servicoAvisos
}: {
  db: Banco;
  agora: () => number;
  contas: ServicoContas;
  banda: ServicoBanda;
  avisos: ServicoAvisos;
}) {
  async function carregarEscola(id: unknown): Promise<LinhaEscola> {
    const escolaId = validarId(id, 'Escola');
    const [e] = await db.orm.select().from(escolas).where(eq(escolas.id, escolaId)).limit(1);
    if (!e) throw naoEncontrado('Escola não encontrada.');
    return e;
  }

  /** Garante que a sessão é Gestor ativo da escola informada (isolamento multi-escola) ou Admin (supergestor). */
  async function exigirGestor(ctx: ContextoSessao, id: unknown): Promise<LinhaEscola> {
    const escolaId = validarId(id, 'Escola');
    if (ctx.usuario.papel === 'admin') {
      const [esc] = await db.orm.select().from(escolas)
        .where(and(eq(escolas.id, escolaId), eq(escolas.ativa, 1)))
        .limit(1);
      if (!esc) throw naoEncontrado('Escola não encontrada ou inativa.');
      return esc;
    }
    const [vinculo] = await db.orm.select({ escola: escolas })
      .from(escolaVinculos)
      .innerJoin(escolas, eq(escolas.id, escolaVinculos.escolaId))
      .where(and(
        eq(escolaVinculos.escolaId, escolaId),
        eq(escolaVinculos.usuarioId, ctx.usuario.id),
        eq(escolaVinculos.papel, 'gestor'),
        isNull(escolaVinculos.removidoEm),
        eq(escolas.ativa, 1)
      ))
      .limit(1);
    if (!vinculo) throw proibido('Você não tem permissão de gestão nesta Escola parceira.');
    return vinculo.escola;
  }

  async function gestoresIdsDaEscola(escolaId: number): Promise<number[]> {
    const linhas = await db.orm.select({ usuarioId: escolaVinculos.usuarioId })
      .from(escolaVinculos)
      .where(and(
        eq(escolaVinculos.escolaId, escolaId),
        eq(escolaVinculos.papel, 'gestor'),
        isNull(escolaVinculos.removidoEm)
      ));
    return linhas.map(l => l.usuarioId);
  }

  /**
   * Valida disponibilidade de uma sala para o intervalo [dataInicio, dataInicio + duracaoMin).
   * Deve ser chamada dentro de uma transação após travar `escola_salas` com `FOR UPDATE` quando gravar.
   */
  async function validarHorarioSalaLivre(
    sala: LinhaSala,
    dataInicio: number,
    duracaoMin: number,
    ignorarEnsaioId?: number
  ): Promise<void> {
    const exp = validarExpediente(dataInicio, duracaoMin, parsearExpediente(sala.expediente), FUSO_BRASILIA);
    if (!exp.ok) throw recusar(exp.motivo || 'Horário fora do expediente da sala.');

    const bloqs = await db.orm.select().from(escolaSalaBloqueios).where(eq(escolaSalaBloqueios.salaId, sala.id));
    for (const b of bloqs) {
      if (conflitaComBloqueio(dataInicio, duracaoMin, mapearBloqueio(b), FUSO_BRASILIA)) {
        throw conflito(`Horário bloqueado na sala: ${b.motivo}.`, 'sala-bloqueada');
      }
    }

    const fimNovo = dataInicio + duracaoMin * MINUTO;
    const aprovadas = await db.orm.select({
      id: ensaios.id,
      dataInicio: ensaios.dataInicio,
      duracaoMin: ensaios.duracaoMin
    })
      .from(ensaios)
      .where(and(
        eq(ensaios.salaId, sala.id),
        eq(ensaios.reservaStatus, 'aprovada'),
        isNull(ensaios.canceladoEm),
        lt(ensaios.dataInicio, fimNovo),
        gt(ensaios.dataInicio, dataInicio - 9 * 60 * MINUTO)
      ));

    for (const outra of aprovadas) {
      if (ignorarEnsaioId && outra.id === ignorarEnsaioId) continue;
      if (intervalosSobrepoem(dataInicio, fimNovo, outra.dataInicio, outra.dataInicio + outra.duracaoMin * MINUTO)) {
        throw conflito('Esta sala já tem outra reserva aprovada nesse horário.', 'sala-ocupada');
      }
    }
  }

  /** Vincula ou promove uma conta adulta existente a Gestor da escola. */
  async function adicionarGestorNaEscola(escolaId: number, criadoPorId: number, entrada: unknown): Promise<GestorEscola> {
    const d = validar(adicionarGestorEscolaSchema, entrada);
    const [u] = await db.orm.select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      faixaEtaria: usuarios.faixaEtaria,
      suspensoEm: usuarios.suspensoEm
    }).from(usuarios).where(eq(usuarios.email, d.email)).limit(1);
    if (!u) throw naoEncontrado('Conta não encontrada com este e-mail.');
    if (u.suspensoEm) throw proibido('Esta conta está suspensa.');
    if (u.faixaEtaria === 'menor') throw recusar('Uma Conta juvenil (-18) não pode ser Gestor da escola.');

    const t = agora();
    await db.transacao(async tx => {
      const [existente] = await tx.select().from(escolaVinculos).where(and(
        eq(escolaVinculos.escolaId, escolaId),
        eq(escolaVinculos.usuarioId, u.id),
        isNull(escolaVinculos.removidoEm)
      )).limit(1);

      if (existente) {
        if (existente.papel === 'gestor') throw conflito('Esta pessoa já é Gestora desta escola.');
        await tx.update(escolaVinculos)
          .set({ papel: 'gestor', criadoPor: criadoPorId, criadoEm: t })
          .where(eq(escolaVinculos.id, existente.id));
        return;
      }

      await tx.insert(escolaVinculos).values({
        escolaId,
        usuarioId: u.id,
        papel: 'gestor',
        criadoPor: criadoPorId,
        criadoEm: t
      });
    });

    return { usuarioId: u.id, nome: u.nome, email: u.email, criadoEm: t };
  }

  async function listarGestoresDaEscola(escolaId: number): Promise<GestorEscola[]> {
    return db.orm.select({
      usuarioId: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      criadoEm: escolaVinculos.criadoEm
    })
      .from(escolaVinculos)
      .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
      .where(and(
        eq(escolaVinculos.escolaId, escolaId),
        eq(escolaVinculos.papel, 'gestor'),
        isNull(escolaVinculos.removidoEm)
      ))
      .orderBy(asc(escolaVinculos.criadoEm), asc(usuarios.nome));
  }

  async function montarAlunosDaEscola(escolaId: number): Promise<AlunoEscola[]> {
    const linhas = await db.orm.select({
      usuarioId: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      faixaEtaria: usuarios.faixaEtaria,
      responsavelNome: usuarios.responsavelNome,
      responsavelContato: usuarios.responsavelContato,
      consentimentoResponsavelEm: usuarios.consentimentoResponsavelEm,
      instrumentos: usuarios.instrumentos,
      nivel: usuarios.nivel,
      disponibilidade: usuarios.disponibilidade,
      vinculadoEm: escolaVinculos.criadoEm
    })
      .from(escolaVinculos)
      .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
      .where(and(
        eq(escolaVinculos.escolaId, escolaId),
        eq(escolaVinculos.papel, 'aluno'),
        isNull(escolaVinculos.removidoEm),
        isNull(usuarios.suspensoEm)
      ))
      .orderBy(desc(escolaVinculos.criadoEm), asc(usuarios.nome));

    if (!linhas.length) return [];
    const ids = linhas.map(l => l.usuarioId);
    const limiteDisponivel = agora() - DIAS_PARA_EXPIRAR * DIA;

    const [ofertasAtivas, bandasAutor, bandasIntegrante] = await Promise.all([
      db.orm.select({ usuarioId: estouDisponivel.usuarioId })
        .from(estouDisponivel)
        .where(and(
          inArray(estouDisponivel.usuarioId, ids),
          eq(estouDisponivel.pausado, 0),
          gt(estouDisponivel.confirmadoEm, limiteDisponivel)
        )),
      db.orm.select({ usuarioId: anuncios.autorId, id: anuncios.id, titulo: anuncios.titulo })
        .from(anuncios)
        .where(and(inArray(anuncios.autorId, ids), isNull(anuncios.removidoEm))),
      db.orm.select({ usuarioId: integrantes.usuarioId, id: anuncios.id, titulo: anuncios.titulo })
        .from(integrantes)
        .innerJoin(anuncios, eq(anuncios.id, integrantes.anuncioId))
        .where(and(
          inArray(integrantes.usuarioId, ids),
          eq(integrantes.estado, 'vinculado'),
          isNull(anuncios.removidoEm)
        ))
    ]);

    const disponiveisSet = new Set(ofertasAtivas.map(o => o.usuarioId));
    const bandasPorUsuario = new Map<number, Map<number, string>>();
    const registrarBanda = (uid: number | null, id: number, titulo: string) => {
      if (!uid) return;
      let mapa = bandasPorUsuario.get(uid);
      if (!mapa) { mapa = new Map(); bandasPorUsuario.set(uid, mapa); }
      mapa.set(id, titulo);
    };
    for (const b of bandasAutor) registrarBanda(b.usuarioId, b.id, b.titulo);
    for (const b of bandasIntegrante) registrarBanda(b.usuarioId, b.id, b.titulo);

    return linhas.map(l => {
      const mapaBandas = bandasPorUsuario.get(l.usuarioId);
      const bandas = mapaBandas ? [...mapaBandas.entries()].map(([id, titulo]) => ({ id, titulo })) : [];
      return {
        usuarioId: l.usuarioId,
        nome: l.nome,
        email: l.email,
        faixaEtaria: l.faixaEtaria === 'menor' ? 'menor' : 'adulto',
        responsavelNome: l.responsavelNome ?? null,
        responsavelContato: l.responsavelContato ?? null,
        consentimentoResponsavelEm: l.consentimentoResponsavelEm ?? null,
        instrumentos: json<string[]>(l.instrumentos, []),
        nivel: NIVEIS.find(n => n === l.nivel) ?? null,
        disponibilidade: parsearDisponibilidade(l.disponibilidade),
        estouDisponivelAtivo: l.faixaEtaria !== 'menor' && disponiveisSet.has(l.usuarioId),
        bandas,
        vinculadoEm: l.vinculadoEm
      };
    });
  }

  async function contarFaltasRecentesPorBanda(
    escolaId: number,
    bandaIds: number[],
    t: number
  ): Promise<Map<number, number>> {
    if (!bandaIds.length) return new Map();
    const limite90d = t - 90 * DIA;
    const rows = await db.orm.select({
      anuncioId: ensaios.anuncioId,
      faltas: sql<number>`COUNT(*)::int`
    })
      .from(ensaios)
      .innerJoin(escolaSalas, eq(escolaSalas.id, ensaios.salaId))
      .where(and(
        eq(escolaSalas.escolaId, escolaId),
        inArray(ensaios.anuncioId, bandaIds),
        eq(ensaios.reservaStatus, 'aprovada'),
        eq(ensaios.reservaComparecimento, 'nao_compareceu'),
        isNull(ensaios.canceladoEm),
        gte(ensaios.dataInicio, limite90d)
      ))
      .groupBy(ensaios.anuncioId);
    return new Map(rows.map(r => [r.anuncioId, r.faltas]));
  }

  async function montarSalasDaEscola(
    escolaId: number,
    janela?: { inicioMesMs: number; fimMesMs: number }
  ): Promise<SalaEscola[]> {
    const listaSalas = await db.orm.select().from(escolaSalas)
      .where(eq(escolaSalas.escolaId, escolaId))
      .orderBy(asc(escolaSalas.nome), asc(escolaSalas.id));
    if (!listaSalas.length) return [];
    const salaIds = listaSalas.map(s => s.id);
    const { inicioMesMs, fimMesMs } = janela ?? limitesMesBrasilia(agora());

    const [bloqs, usoMes] = await Promise.all([
      db.orm.select().from(escolaSalaBloqueios)
        .where(inArray(escolaSalaBloqueios.salaId, salaIds))
        .orderBy(asc(escolaSalaBloqueios.tipo), asc(escolaSalaBloqueios.diaSemana), asc(escolaSalaBloqueios.inicioEm)),
      db.orm.select({
        salaId: ensaios.salaId,
        duracaoMin: ensaios.duracaoMin,
        comparecimento: ensaios.reservaComparecimento
      })
        .from(ensaios)
        .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
        .where(and(
          inArray(ensaios.salaId, salaIds),
          eq(ensaios.reservaStatus, 'aprovada'),
          isNull(ensaios.canceladoEm),
          isNull(anuncios.removidoEm),
          gte(ensaios.dataInicio, inicioMesMs),
          lt(ensaios.dataInicio, fimMesMs)
        ))
    ]);

    const bloqPor = agruparPor(bloqs, 'salaId');
    const minutosPor = new Map<number, { min: number; minEfetivo: number; n: number; compareceram: number; faltas: number }>();
    for (const u of usoMes) {
      if (!u.salaId) continue;
      const cur = minutosPor.get(u.salaId) ?? { min: 0, minEfetivo: 0, n: 0, compareceram: 0, faltas: 0 };
      cur.min += u.duracaoMin;
      if (u.comparecimento !== 'nao_compareceu') cur.minEfetivo += u.duracaoMin;
      cur.n += 1;
      if (u.comparecimento === 'compareceu') cur.compareceram += 1;
      else if (u.comparecimento === 'nao_compareceu') cur.faltas += 1;
      minutosPor.set(u.salaId, cur);
    }

    return listaSalas.map(s => {
      const uso = minutosPor.get(s.id) ?? { min: 0, minEfetivo: 0, n: 0, compareceram: 0, faltas: 0 };
      return {
        id: s.id,
        escolaId: s.escolaId,
        nome: s.nome,
        capacidade: s.capacidade ?? null,
        equipamentos: s.equipamentos,
        expediente: parsearExpediente(s.expediente),
        ativa: Boolean(s.ativa),
        horasMes: Math.round((uso.min / 60) * 10) / 10,
        horasEfetivasMes: Math.round((uso.minEfetivo / 60) * 10) / 10,
        ensaiosMes: uso.n,
        compareceramMes: uso.compareceram,
        faltasMes: uso.faltas,
        bloqueios: (bloqPor.get(s.id) || []).map(mapearBloqueio),
        criadaEm: s.criadaEm
      };
    });
  }

  async function montarReservasDaEscola(
    escolaId: number,
    opcoes: { status?: string; intervalo?: { inicioMs: number; fimMs: number } } = {}
  ): Promise<ReservaEscola[]> {
    const listaSalas = await db.orm.select().from(escolaSalas).where(eq(escolaSalas.escolaId, escolaId));
    if (!listaSalas.length) return [];
    const salaIds = listaSalas.map(s => s.id);
    const salaPor = new Map(listaSalas.map(s => [s.id, s]));

    const conds = [
      inArray(ensaios.salaId, salaIds),
      isNull(ensaios.canceladoEm),
      isNull(anuncios.removidoEm)
    ];
    if (opcoes.intervalo) {
      conds.push(gte(ensaios.dataInicio, opcoes.intervalo.inicioMs));
      conds.push(lt(ensaios.dataInicio, opcoes.intervalo.fimMs));
    }

    const linhas = await db.orm.select({
      ensaio: ensaios,
      bandaTitulo: anuncios.titulo,
      solicitanteNome: usuarios.nome
    })
      .from(ensaios)
      .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
      .innerJoin(usuarios, eq(usuarios.id, ensaios.criadorId))
      .where(and(...conds))
      .orderBy(asc(ensaios.dataInicio), asc(ensaios.id));

    if (!linhas.length) return [];
    const ensaioIds = linhas.map(l => l.ensaio.id);
    const bandaIds = [...new Set(linhas.map(l => l.ensaio.anuncioId))];
    const t = agora();

    const [parts, sugs, vinculosEscola, bloqs, faltasPorBanda] = await Promise.all([
      db.orm.select({
        ensaioId: ensaioParticipantes.ensaioId,
        usuarioId: ensaioParticipantes.usuarioId,
        faixaEtaria: usuarios.faixaEtaria
      })
        .from(ensaioParticipantes)
        .innerJoin(usuarios, eq(usuarios.id, ensaioParticipantes.usuarioId))
        .where(inArray(ensaioParticipantes.ensaioId, ensaioIds)),
      db.orm.select().from(ensaioSugestoesHorario)
        .where(inArray(ensaioSugestoesHorario.ensaioId, ensaioIds))
        .orderBy(asc(ensaioSugestoesHorario.dataInicio)),
      db.orm.select({ usuarioId: escolaVinculos.usuarioId })
        .from(escolaVinculos)
        .where(and(eq(escolaVinculos.escolaId, escolaId), isNull(escolaVinculos.removidoEm))),
      db.orm.select().from(escolaSalaBloqueios).where(inArray(escolaSalaBloqueios.salaId, salaIds)),
      contarFaltasRecentesPorBanda(escolaId, bandaIds, t)
    ]);

    const vinculadosSet = new Set(vinculosEscola.map(v => v.usuarioId));
    const partPor = agruparPor(parts, 'ensaioId');
    const sugPor = agruparPor(sugs, 'ensaioId');
    const bloqPorSala = agruparPor(bloqs, 'salaId');

    const todas = linhas.map(({ ensaio: e, bandaTitulo, solicitanteNome }) => {
      const ps = partPor.get(e.id) || [];
      let alunosEscola = 0;
      let externos = 0;
      let contemMenores = false;
      for (const p of ps) {
        if (vinculadosSet.has(p.usuarioId)) alunosEscola += 1;
        else externos += 1;
        if (p.faixaEtaria === 'menor') contemMenores = true;
      }
      const status = (e.reservaStatus ?? 'pendente') as StatusReservaSala;
      const conflitos: string[] = [];
      if (status === 'pendente' && e.salaId) {
        const fimE = e.dataInicio + e.duracaoMin * MINUTO;
        for (const outraLinha of linhas) {
          const o = outraLinha.ensaio;
          if (o.id === e.id || o.salaId !== e.salaId || o.reservaStatus === 'recusada') continue;
          const fimO = o.dataInicio + o.duracaoMin * MINUTO;
          if (intervalosSobrepoem(e.dataInicio, fimE, o.dataInicio, fimO)) {
            const hIni = formatarHora(o.dataInicio, { fuso: FUSO_BRASILIA });
            const hFim = formatarHora(fimO, { fuso: FUSO_BRASILIA });
            conflitos.push(`Conflito com "${outraLinha.bandaTitulo}" (${hIni}–${hFim}, ${o.reservaStatus === 'aprovada' ? 'já aprovada' : 'também pendente'})`);
          }
        }
        for (const b of bloqPorSala.get(e.salaId) || []) {
          if (conflitaComBloqueio(e.dataInicio, e.duracaoMin, mapearBloqueio(b), FUSO_BRASILIA)) {
            conflitos.push(`Sobrepõe bloqueio "${b.motivo}"`);
          }
        }
      }
      return {
        id: e.id,
        bandaId: e.anuncioId,
        bandaTitulo,
        titulo: e.titulo,
        salaId: e.salaId!,
        salaNome: salaPor.get(e.salaId!)?.nome ?? 'Sala',
        dataInicio: e.dataInicio,
        duracaoMin: e.duracaoMin,
        solicitanteId: e.criadorId,
        solicitanteNome,
        alunosEscola,
        externos,
        contemMenores,
        status,
        justificativa: e.reservaJustificativa ?? null,
        sugestoes: (sugPor.get(e.id) || []).map<SugestaoHorarioReserva>(s => ({
          id: s.id,
          salaId: s.salaId,
          salaNome: salaPor.get(s.salaId)?.nome ?? 'Sala',
          dataInicio: s.dataInicio,
          duracaoMin: s.duracaoMin,
          aceitaEm: s.aceitaEm ?? null
        })),
        conflitos,
        comparecimento: (e.reservaComparecimento as ComparecimentoReserva | null) ?? null,
        comparecimentoObs: e.reservaComparecimentoObs ?? null,
        comparecimentoEm: e.reservaComparecimentoEm ?? null,
        faltasRecentesBanda: faltasPorBanda.get(e.anuncioId) ?? 0,
        criadoEm: e.criadoEm
      };
    });

    if (opcoes.status && opcoes.status !== 'todas') {
      return todas.filter(r => r.status === opcoes.status);
    }
    return todas;
  }

  return {
    exigirGestor,

    /**
     * Valida e trava a sala da escola para agendamento/edição de Ensaio (chamado dentro de transação por `ensaios.ts`).
     */
    async prepararReservaSala(
      ctx: ContextoSessao,
      { salaId, dataInicio, duracaoMin, ignorarEnsaioId }: { salaId: number; dataInicio: number; duracaoMin: number; ignorarEnsaioId?: number }
    ): Promise<{ sala: LinhaSala; escola: LinhaEscola; gestoresIds: number[] }> {
      // Trava a linha da sala para serializar conflitos em concorrência.
      const [sala] = await db.orm.select().from(escolaSalas).where(eq(escolaSalas.id, salaId)).for('update');
      if (!sala) throw naoEncontrado('Sala de ensaio não encontrada.');
      const [esc] = await db.orm.select().from(escolas).where(eq(escolas.id, sala.escolaId)).limit(1);
      if (!esc || !esc.ativa || !sala.ativa) throw recusar('Esta sala não está disponível para novas reservas no momento.');

      const [vinculo] = await db.orm.select({ id: escolaVinculos.id })
        .from(escolaVinculos)
        .where(and(
          eq(escolaVinculos.escolaId, esc.id),
          eq(escolaVinculos.usuarioId, ctx.usuario.id),
          isNull(escolaVinculos.removidoEm)
        ))
        .limit(1);
      if (!vinculo) throw proibido('Apenas alunos ou gestores vinculados a esta escola podem reservar esta sala.');

      await validarHorarioSalaLivre(sala, dataInicio, duracaoMin, ignorarEnsaioId);
      const gestoresIds = await gestoresIdsDaEscola(esc.id);
      return { sala, escola: esc, gestoresIds };
    },

    /** Salas ativas das escolas às quais o músico está vinculado (para o seletor ao marcar Ensaio). */
    async salasDasMinhasEscolas(ctx: ContextoSessao): Promise<SalaParaMusico[]> {
      const minhas = await db.orm.select({ escolaId: escolaVinculos.escolaId, escolaNome: escolas.nome })
        .from(escolaVinculos)
        .innerJoin(escolas, eq(escolas.id, escolaVinculos.escolaId))
        .where(and(
          eq(escolaVinculos.usuarioId, ctx.usuario.id),
          isNull(escolaVinculos.removidoEm),
          eq(escolas.ativa, 1)
        ));
      if (!minhas.length) return [];
      const escolaIds = [...new Set(minhas.map(m => m.escolaId))];
      const escolaNomePor = new Map(minhas.map(m => [m.escolaId, m.escolaNome]));

      const salas = await db.orm.select().from(escolaSalas)
        .where(and(inArray(escolaSalas.escolaId, escolaIds), eq(escolaSalas.ativa, 1)))
        .orderBy(asc(escolaSalas.nome));
      if (!salas.length) return [];

      const salaIds = salas.map(s => s.id);
      const t = agora();
      const [bloqs, aprovadasFuturas] = await Promise.all([
        db.orm.select().from(escolaSalaBloqueios).where(inArray(escolaSalaBloqueios.salaId, salaIds)),
        db.orm.select({
          salaId: ensaios.salaId,
          dataInicio: ensaios.dataInicio,
          duracaoMin: ensaios.duracaoMin
        })
          .from(ensaios)
          .where(and(
            inArray(ensaios.salaId, salaIds),
            eq(ensaios.reservaStatus, 'aprovada'),
            isNull(ensaios.canceladoEm),
            gt(ensaios.dataInicio, t - 8 * 60 * MINUTO)
          ))
      ]);
      const bloqPor = agruparPor(bloqs, 'salaId');
      const ocupadosPor = agruparPor(aprovadasFuturas, 'salaId');

      return salas.map(s => ({
        id: s.id,
        escolaId: s.escolaId,
        escolaNome: escolaNomePor.get(s.escolaId) ?? 'Escola',
        nome: s.nome,
        capacidade: s.capacidade ?? null,
        equipamentos: s.equipamentos,
        expediente: parsearExpediente(s.expediente),
        bloqueios: (bloqPor.get(s.id) || []).map(mapearBloqueio),
        ocupados: (ocupadosPor.get(s.id) || []).map(o => ({ dataInicio: o.dataInicio, duracaoMin: o.duracaoMin }))
      }));
    },

    // ---------------- Admin ----------------
    async listarEscolasAdmin(ctx: ContextoSessao): Promise<EscolaAdmin[]> {
      exigirAdmin(ctx);
      const lista = await db.orm.select().from(escolas).orderBy(desc(escolas.criadaEm), asc(escolas.nome));
      if (!lista.length) return [];
      const ids = lista.map(e => e.id);
      const [todosGestores, contagensAlunos] = await Promise.all([
        db.orm.select({
          escolaId: escolaVinculos.escolaId,
          usuarioId: usuarios.id,
          nome: usuarios.nome,
          email: usuarios.email,
          criadoEm: escolaVinculos.criadoEm
        })
          .from(escolaVinculos)
          .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
          .where(and(
            inArray(escolaVinculos.escolaId, ids),
            eq(escolaVinculos.papel, 'gestor'),
            isNull(escolaVinculos.removidoEm)
          ))
          .orderBy(asc(escolaVinculos.criadoEm)),
        db.orm.select({
          escolaId: escolaVinculos.escolaId,
          total: sql<number>`count(*)::int`
        })
          .from(escolaVinculos)
          .where(and(
            inArray(escolaVinculos.escolaId, ids),
            eq(escolaVinculos.papel, 'aluno'),
            isNull(escolaVinculos.removidoEm)
          ))
          .groupBy(escolaVinculos.escolaId)
      ]);
      const gestoresPor = agruparPor(todosGestores, 'escolaId');
      const alunosPor = new Map(contagensAlunos.map(c => [c.escolaId, c.total]));
      return lista.map(e => ({
        ...escolaResumo(e),
        gestores: (gestoresPor.get(e.id) || []).map(g => ({
          usuarioId: g.usuarioId,
          nome: g.nome,
          email: g.email,
          criadoEm: g.criadoEm
        })),
        totalAlunos: alunosPor.get(e.id) ?? 0
      }));
    },

    async criarEscolaAdmin(ctx: ContextoSessao, entrada: unknown): Promise<EscolaResumo> {
      exigirAdmin(ctx);
      return criarEscolaNoBanco(db, agora, ctx.usuario.id, entrada);
    },

    async atualizarEscolaAdmin(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<EscolaResumo> {
      exigirAdmin(ctx);
      const e = await carregarEscola(escolaId);
      const d = validar(editarEscolaAdminSchema, entrada);
      const atualizacao: Partial<typeof escolas.$inferInsert> = {};
      if (d.nome !== undefined) atualizacao.nome = d.nome;
      if (d.regiao !== undefined) atualizacao.regiao = d.regiao;
      if (d.endereco !== undefined) atualizacao.endereco = d.endereco;
      if (d.contato !== undefined) atualizacao.contato = d.contato;
      if (d.ativa !== undefined) atualizacao.ativa = d.ativa ? 1 : 0;
      const [salva] = await db.orm.update(escolas)
        .set(atualizacao)
        .where(eq(escolas.id, e.id))
        .returning();
      return escolaResumo(salva ?? e);
    },

    async adicionarGestorAdmin(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<GestorEscola> {
      exigirAdmin(ctx);
      const e = await carregarEscola(escolaId);
      return adicionarGestorNaEscola(e.id, ctx.usuario.id, entrada);
    },

    // ---------------- Painel do Gestor / Admin: Escolas, Equipe e Alunos ----------------
    async minhasEscolas(ctx: ContextoSessao): Promise<EscolaResumo[]> {
      if (ctx.usuario.papel === 'admin') {
        const todas = await db.orm.select().from(escolas)
          .where(eq(escolas.ativa, 1))
          .orderBy(asc(escolas.nome));
        return todas.map(escolaResumo);
      }
      const linhas = await db.orm.select({ escola: escolas })
        .from(escolaVinculos)
        .innerJoin(escolas, eq(escolas.id, escolaVinculos.escolaId))
        .where(and(
          eq(escolaVinculos.usuarioId, ctx.usuario.id),
          eq(escolaVinculos.papel, 'gestor'),
          isNull(escolaVinculos.removidoEm),
          eq(escolas.ativa, 1)
        ))
        .orderBy(asc(escolas.nome));
      return linhas.map(l => escolaResumo(l.escola));
    },

    async listarGestores(ctx: ContextoSessao, escolaId: unknown): Promise<GestorEscola[]> {
      const e = await exigirGestor(ctx, escolaId);
      return listarGestoresDaEscola(e.id);
    },

    async adicionarGestor(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<GestorEscola> {
      const e = await exigirGestor(ctx, escolaId);
      return adicionarGestorNaEscola(e.id, ctx.usuario.id, entrada);
    },

    async removerGestor(ctx: ContextoSessao, escolaId: unknown, usuarioId: unknown): Promise<void> {
      const e = await exigirGestor(ctx, escolaId);
      const alvoId = validarId(usuarioId, 'Gestor');
      await db.transacao(async tx => {
        const ativos = await tx.select({ id: escolaVinculos.id, usuarioId: escolaVinculos.usuarioId })
          .from(escolaVinculos)
          .where(and(
            eq(escolaVinculos.escolaId, e.id),
            eq(escolaVinculos.papel, 'gestor'),
            isNull(escolaVinculos.removidoEm)
          ));
        const alvo = ativos.find(v => v.usuarioId === alvoId);
        if (!alvo) throw naoEncontrado('Gestor não encontrado nesta escola.');
        if (ativos.length <= 1) throw recusar('A escola precisa manter pelo menos um gestor ativo.');
        await tx.update(escolaVinculos).set({ removidoEm: agora() }).where(eq(escolaVinculos.id, alvo.id));
      });
    },

    async listarAlunos(ctx: ContextoSessao, escolaId: unknown): Promise<AlunoEscola[]> {
      const e = await exigirGestor(ctx, escolaId);
      return montarAlunosDaEscola(e.id);
    },

    async cadastrarAluno(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<{ aluno: AlunoEscola; senhaTemporaria: string; validadeDias: number }> {
      const e = await exigirGestor(ctx, escolaId);
      const d = validar(criarAlunoEscolaSchema, entrada);
      const emUso = conflito('Já existe uma conta com este e-mail. Use "Vincular existente".', 'email-em-uso');
      const [ja] = await db.orm.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.email, d.email)).limit(1);
      if (ja) throw emUso;

      const { senha, hash } = await gerarCredencialTemporaria();
      const t = agora();
      const ehMenor = d.faixaEtaria === 'menor';

      const novoId = await db.transacao(async tx => {
        const inseridos = await tx.insert(usuarios).values({
          email: d.email,
          senhaHash: null,
          senhaTempHash: hash,
          senhaTempExpira: t + VALIDADE_SENHA_PRIMEIRO_ACESSO,
          nome: d.nome,
          instrumentos: JSON.stringify(d.instrumentos),
          regiao: e.regiao,
          maiorIdadeEm: ehMenor ? 0 : t,
          faixaEtaria: d.faixaEtaria,
          responsavelNome: ehMenor ? d.responsavelNome : null,
          responsavelContato: ehMenor ? d.responsavelContato : null,
          consentimentoResponsavelEm: ehMenor ? t : null,
          criadoEm: t
        }).onConflictDoNothing({ target: usuarios.email }).returning({ id: usuarios.id });
        if (!inseridos.length) throw emUso;

        const usuarioId = inseridos[0].id;
        await tx.insert(escolaVinculos).values({
          escolaId: e.id,
          usuarioId,
          papel: 'aluno',
          criadoPor: ctx.usuario.id,
          criadoEm: t
        });
        return usuarioId;
      });

      return {
        aluno: {
          usuarioId: novoId,
          nome: d.nome,
          email: d.email,
          faixaEtaria: d.faixaEtaria,
          responsavelNome: ehMenor ? d.responsavelNome : null,
          responsavelContato: ehMenor ? d.responsavelContato : null,
          consentimentoResponsavelEm: ehMenor ? t : null,
          instrumentos: d.instrumentos,
          nivel: null,
          disponibilidade: [],
          estouDisponivelAtivo: false,
          bandas: [],
          vinculadoEm: t
        },
        senhaTemporaria: senha,
        validadeDias: DIAS_PRIMEIRO_ACESSO
      };
    },

    async importarAlunosLote(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<ResultadoImportacaoLote> {
      const e = await exigirGestor(ctx, escolaId);
      const { linhas: brutas } = validar(importarAlunosLoteSchema, entrada);
      const t = agora();
      const emailsVistos = new Set<string>();
      const resultados: LinhaResultadoImportacao[] = [];

      for (let idx = 0; idx < brutas.length; idx++) {
        const item = brutas[idx];
        const numLinha = typeof item.linha === 'number' && Number.isInteger(item.linha) && item.linha > 0
          ? item.linha
          : idx + 2;
        const nomeBruto = typeof item.nome === 'string' ? item.nome.trim() : '';
        const emailBruto = typeof item.email === 'string' ? item.email.trim().toLowerCase() : '';
        const faixaEntrada = item.faixaEtaria === undefined || item.faixaEtaria === null || item.faixaEtaria === ''
          ? 'adulto'
          : item.faixaEtaria;
        const faixaParaRelatorio: FaixaEtaria = faixaEntrada === 'menor' ? 'menor' : 'adulto';

        const verificacaoEmail = emailSchema.safeParse(emailBruto);
        if (!verificacaoEmail.success) {
          resultados.push({
            linha: numLinha,
            nome: nomeBruto || '—',
            email: emailBruto || '—',
            faixaEtaria: faixaParaRelatorio,
            status: 'erro',
            motivo: verificacaoEmail.error.issues[0]?.message || 'Informe um e-mail válido.'
          });
          continue;
        }
        const emailNorm = verificacaoEmail.data;
        if (emailsVistos.has(emailNorm)) {
          resultados.push({
            linha: numLinha,
            nome: nomeBruto || '—',
            email: emailNorm,
            faixaEtaria: faixaParaRelatorio,
            status: 'erro',
            motivo: 'E-mail repetido neste arquivo.'
          });
          continue;
        }
        emailsVistos.add(emailNorm);

        const [existente] = await db.orm.select({
          id: usuarios.id,
          nome: usuarios.nome,
          email: usuarios.email,
          faixaEtaria: usuarios.faixaEtaria,
          suspensoEm: usuarios.suspensoEm
        }).from(usuarios).where(eq(usuarios.email, emailNorm)).limit(1);

        if (existente) {
          if (existente.suspensoEm) {
            resultados.push({
              linha: numLinha,
              nome: existente.nome,
              email: existente.email,
              faixaEtaria: existente.faixaEtaria === 'menor' ? 'menor' : 'adulto',
              status: 'erro',
              motivo: 'Esta conta está suspensa e não pode ser vinculada.'
            });
            continue;
          }
          const [jaVinculado] = await db.orm.select({ id: escolaVinculos.id }).from(escolaVinculos)
            .where(and(
              eq(escolaVinculos.escolaId, e.id),
              eq(escolaVinculos.usuarioId, existente.id),
              isNull(escolaVinculos.removidoEm)
            )).limit(1);
          if (jaVinculado) {
            resultados.push({
              linha: numLinha,
              nome: existente.nome,
              email: existente.email,
              faixaEtaria: existente.faixaEtaria === 'menor' ? 'menor' : 'adulto',
              status: 'erro',
              motivo: 'Esta conta já está vinculada a esta escola.'
            });
            continue;
          }
          await db.orm.insert(escolaVinculos).values({
            escolaId: e.id,
            usuarioId: existente.id,
            papel: 'aluno',
            criadoPor: ctx.usuario.id,
            criadoEm: t
          });
          resultados.push({
            linha: numLinha,
            nome: existente.nome,
            email: existente.email,
            faixaEtaria: existente.faixaEtaria === 'menor' ? 'menor' : 'adulto',
            status: 'vinculado'
          });
          continue;
        }

        const instrumentosNormalizados = Array.isArray(item.instrumentos)
          ? item.instrumentos.map(x => (typeof x === 'string' ? (normalizarInstrumentoCsv(x) ?? x) : x))
          : [];

        const validado = criarAlunoEscolaSchema.safeParse({
          nome: nomeBruto,
          email: emailNorm,
          instrumentos: instrumentosNormalizados,
          faixaEtaria: faixaEntrada,
          responsavelNome: typeof item.responsavelNome === 'string' ? item.responsavelNome : '',
          responsavelContato: typeof item.responsavelContato === 'string' ? item.responsavelContato : '',
          consentimentoResponsavel: item.consentimentoResponsavel === true
        });
        if (!validado.success) {
          resultados.push({
            linha: numLinha,
            nome: nomeBruto || '—',
            email: emailNorm,
            faixaEtaria: faixaParaRelatorio,
            status: 'erro',
            motivo: validado.error.issues[0]?.message || 'Dados inválidos nesta linha.'
          });
          continue;
        }

        const d = validado.data;
        const ehMenor = d.faixaEtaria === 'menor';
        const { senha, hash } = await gerarCredencialTemporaria();
        const criado = await db.transacao(async tx => {
          const inseridos = await tx.insert(usuarios).values({
            email: d.email,
            senhaHash: null,
            senhaTempHash: hash,
            senhaTempExpira: t + VALIDADE_SENHA_PRIMEIRO_ACESSO,
            nome: d.nome,
            instrumentos: JSON.stringify(d.instrumentos),
            regiao: e.regiao,
            maiorIdadeEm: ehMenor ? 0 : t,
            faixaEtaria: d.faixaEtaria,
            responsavelNome: ehMenor ? d.responsavelNome : null,
            responsavelContato: ehMenor ? d.responsavelContato : null,
            consentimentoResponsavelEm: ehMenor ? t : null,
            criadoEm: t
          }).onConflictDoNothing({ target: usuarios.email }).returning({ id: usuarios.id });
          if (!inseridos.length) return false;
          await tx.insert(escolaVinculos).values({
            escolaId: e.id,
            usuarioId: inseridos[0].id,
            papel: 'aluno',
            criadoPor: ctx.usuario.id,
            criadoEm: t
          });
          return true;
        });

        if (!criado) {
          resultados.push({
            linha: numLinha,
            nome: d.nome,
            email: d.email,
            faixaEtaria: d.faixaEtaria,
            status: 'erro',
            motivo: 'E-mail cadastrado simultaneamente; tente vincular existente.'
          });
          continue;
        }

        resultados.push({
          linha: numLinha,
          nome: d.nome,
          email: d.email,
          faixaEtaria: d.faixaEtaria,
          status: 'criado',
          senhaTemporaria: senha
        });
      }

      const criados = resultados.filter(r => r.status === 'criado').length;
      const vinculados = resultados.filter(r => r.status === 'vinculado').length;
      const erros = resultados.filter(r => r.status === 'erro').length;

      return {
        resumo: { total: resultados.length, criados, vinculados, erros },
        validadeDias: DIAS_PRIMEIRO_ACESSO,
        linhas: resultados
      };
    },

    async vincularAluno(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<AlunoEscola> {
      const e = await exigirGestor(ctx, escolaId);
      const d = validar(vincularAlunoEscolaSchema, entrada);
      const [u] = await db.orm.select().from(usuarios).where(eq(usuarios.email, d.email)).limit(1);
      if (!u) throw naoEncontrado('Nenhuma conta encontrada com este e-mail.');
      if (u.suspensoEm) throw proibido('Esta conta está suspensa e não pode ser vinculada.');

      const t = agora();
      await db.transacao(async tx => {
        const [existente] = await tx.select().from(escolaVinculos).where(and(
          eq(escolaVinculos.escolaId, e.id),
          eq(escolaVinculos.usuarioId, u.id),
          isNull(escolaVinculos.removidoEm)
        )).limit(1);
        if (existente) throw conflito('Esta conta já está vinculada a esta escola.');
        await tx.insert(escolaVinculos).values({
          escolaId: e.id,
          usuarioId: u.id,
          papel: 'aluno',
          criadoPor: ctx.usuario.id,
          criadoEm: t
        });
      });

      const todos = await montarAlunosDaEscola(e.id);
      return todos.find(a => a.usuarioId === u.id)!;
    },

    async desvincularAluno(ctx: ContextoSessao, escolaId: unknown, usuarioId: unknown): Promise<void> {
      const e = await exigirGestor(ctx, escolaId);
      const alvoId = validarId(usuarioId, 'Aluno');
      const t = agora();
      await db.transacao(async tx => {
        const [vinculo] = await tx.select({
          id: escolaVinculos.id,
          faixaEtaria: usuarios.faixaEtaria
        })
          .from(escolaVinculos)
          .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
          .where(and(
            eq(escolaVinculos.escolaId, e.id),
            eq(escolaVinculos.usuarioId, alvoId),
            eq(escolaVinculos.papel, 'aluno'),
            isNull(escolaVinculos.removidoEm)
          ))
          .limit(1);
        if (!vinculo) throw naoEncontrado('Aluno vinculado não encontrado nesta escola.');

        await tx.update(escolaVinculos).set({ removidoEm: t }).where(eq(escolaVinculos.id, vinculo.id));

        if (vinculo.faixaEtaria === 'menor') {
          const [{ restantes }] = await tx.select({ restantes: sql<number>`count(*)::int` })
            .from(escolaVinculos)
            .where(and(eq(escolaVinculos.usuarioId, alvoId), isNull(escolaVinculos.removidoEm)));
          if (restantes === 0) {
            await tx.update(usuarios).set({ suspensoEm: t }).where(eq(usuarios.id, alvoId));
            await tx.delete(sessoes).where(eq(sessoes.usuarioId, alvoId));
          }
        }
      });
    },

    async gerarSenhaTemporariaAluno(ctx: ContextoSessao, escolaId: unknown, usuarioId: unknown): Promise<{ senhaTemporaria: string }> {
      const e = await exigirGestor(ctx, escolaId);
      const alvoId = validarId(usuarioId, 'Aluno');
      const [vinculo] = await db.orm.select({
        papelConta: usuarios.papel,
        suspensoEm: usuarios.suspensoEm
      })
        .from(escolaVinculos)
        .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
        .where(and(
          eq(escolaVinculos.escolaId, e.id),
          eq(escolaVinculos.usuarioId, alvoId),
          eq(escolaVinculos.papel, 'aluno'),
          isNull(escolaVinculos.removidoEm)
        ))
        .limit(1);
      if (!vinculo) throw naoEncontrado('Aluno vinculado não encontrado nesta escola.');
      if (vinculo.papelConta === 'admin') throw proibido('Não é permitido gerar Senha temporária para contas de Admin.');
      if (vinculo.suspensoEm) throw proibido('Esta conta está suspensa.');

      const senhaTemporaria = await contas.gerarSenhaTemporariaPorId(alvoId);
      return { senhaTemporaria };
    },

    // ---------------- Painel do Gestor: Bandas da escola ----------------
    async listarBandasEscola(ctx: ContextoSessao, escolaId: unknown): Promise<BandaEscola[]> {
      const e = await exigirGestor(ctx, escolaId);
      const alunos = await db.orm.select({
        usuarioId: usuarios.id,
        nome: usuarios.nome,
        faixaEtaria: usuarios.faixaEtaria,
        instrumentos: usuarios.instrumentos
      })
        .from(escolaVinculos)
        .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
        .where(and(
          eq(escolaVinculos.escolaId, e.id),
          eq(escolaVinculos.papel, 'aluno'),
          isNull(escolaVinculos.removidoEm),
          isNull(usuarios.suspensoEm)
        ));
      if (!alunos.length) return [];

      const alunoIds = alunos.map(a => a.usuarioId);
      const alunoPor = new Map(alunos.map(a => [a.usuarioId, a]));

      const vinculadosDeAlunos = await db.orm.select({ anuncioId: integrantes.anuncioId })
        .from(integrantes)
        .where(and(inArray(integrantes.usuarioId, alunoIds), eq(integrantes.estado, 'vinculado')));
      const bandaIdsPorIntegrante = [...new Set(vinculadosDeAlunos.map(v => v.anuncioId))];

      const condBandas = bandaIdsPorIntegrante.length
        ? and(isNull(anuncios.removidoEm), or(inArray(anuncios.autorId, alunoIds), inArray(anuncios.id, bandaIdsPorIntegrante)))
        : and(isNull(anuncios.removidoEm), inArray(anuncios.autorId, alunoIds));

      const listaBandas = await db.orm.select().from(anuncios)
        .where(condBandas)
        .orderBy(desc(anuncios.publicadoEm), desc(anuncios.id));
      if (!listaBandas.length) return [];

      const bandaIds = listaBandas.map(b => b.id);
      const autorIds = [...new Set(listaBandas.map(b => b.autorId))];
      const t = agora();

      const [todosIntegrantes, todasVagasAbertas, autores, proximosEnsaios, contagensRepertorio, faltasPorBanda] = await Promise.all([
        db.orm.select({
          anuncioId: integrantes.anuncioId,
          usuarioId: integrantes.usuarioId,
          nome: integrantes.nome,
          instrumento: integrantes.instrumento,
          faixaEtaria: usuarios.faixaEtaria
        })
          .from(integrantes)
          .leftJoin(usuarios, eq(usuarios.id, integrantes.usuarioId))
          .where(and(inArray(integrantes.anuncioId, bandaIds), eq(integrantes.estado, 'vinculado')))
          .orderBy(asc(integrantes.ordem), asc(integrantes.id)),
        db.orm.select({ anuncioId: vagas.anuncioId }).from(vagas)
          .where(and(inArray(vagas.anuncioId, bandaIds), eq(vagas.aberta, 1))),
        db.orm.select({
          id: usuarios.id,
          nome: usuarios.nome,
          faixaEtaria: usuarios.faixaEtaria,
          instrumentos: usuarios.instrumentos
        }).from(usuarios).where(inArray(usuarios.id, autorIds)),
        db.orm.select({
          id: ensaios.id,
          anuncioId: ensaios.anuncioId,
          titulo: ensaios.titulo,
          dataInicio: ensaios.dataInicio,
          reservaStatus: ensaios.reservaStatus,
          salaNome: escolaSalas.nome
        })
          .from(ensaios)
          .leftJoin(escolaSalas, eq(escolaSalas.id, ensaios.salaId))
          .where(and(
            inArray(ensaios.anuncioId, bandaIds),
            isNull(ensaios.canceladoEm),
            gte(ensaios.dataInicio, t - 2 * 60 * MINUTO)
          ))
          .orderBy(asc(ensaios.dataInicio), asc(ensaios.id)),
        db.orm.select({
          anuncioId: bandaMusicas.anuncioId,
          total: sql<number>`COUNT(*)::int`,
          prontas: sql<number>`COUNT(*) FILTER (WHERE ${bandaMusicas.status} = 'pronta')::int`
        })
          .from(bandaMusicas)
          .where(inArray(bandaMusicas.anuncioId, bandaIds))
          .groupBy(bandaMusicas.anuncioId),
        contarFaltasRecentesPorBanda(e.id, bandaIds, t)
      ]);

      const intsPor = agruparPor(todosIntegrantes, 'anuncioId');
      const comVagaAberta = new Set(todasVagasAbertas.map(v => v.anuncioId));
      const autorPor = new Map(autores.map(u => [u.id, u]));
      const repertorioPor = new Map(contagensRepertorio.map(r => [r.anuncioId, { total: r.total, prontas: r.prontas }]));
      const proxPorBanda = new Map<number, (typeof proximosEnsaios)[number]>();
      for (const ens of proximosEnsaios) {
        if (!proxPorBanda.has(ens.anuncioId)) proxPorBanda.set(ens.anuncioId, ens);
      }

      return listaBandas.map(b => {
        const autor = autorPor.get(b.autorId);
        const ints = intsPor.get(b.id) || [];
        const unicos = new Set<number>([b.autorId]);
        let contemMenores = autor?.faixaEtaria === 'menor';
        const integrantesEscola: IntegranteBandaEscola[] = [];

        if (alunoPor.has(b.autorId)) {
          const a = alunoPor.get(b.autorId)!;
          const insts = json<string[]>(a.instrumentos, []);
          integrantesEscola.push({
            usuarioId: a.usuarioId,
            nome: a.nome,
            instrumento: insts[0] || 'Outro',
            faixaEtaria: a.faixaEtaria === 'menor' ? 'menor' : 'adulto',
            papel: 'lider'
          });
        }

        for (const i of ints) {
          if (i.usuarioId) unicos.add(i.usuarioId);
          if (i.faixaEtaria === 'menor') contemMenores = true;
          if (i.usuarioId && i.usuarioId !== b.autorId && alunoPor.has(i.usuarioId)) {
            const a = alunoPor.get(i.usuarioId)!;
            integrantesEscola.push({
              usuarioId: a.usuarioId,
              nome: a.nome,
              instrumento: i.instrumento,
              faixaEtaria: a.faixaEtaria === 'menor' ? 'menor' : 'adulto',
              papel: 'integrante'
            });
          }
        }

        const prox = proxPorBanda.get(b.id) ?? null;
        return {
          id: b.id,
          titulo: b.titulo,
          estilos: json<string[]>(b.estilos, []),
          lider: { usuarioId: b.autorId, nome: autor?.nome || 'Líder' },
          integrantesEscola,
          totalIntegrantes: unicos.size,
          contemMenores,
          fechada: !b.formacaoAberta && !comVagaAberta.has(b.id),
          repertorio: repertorioPor.get(b.id) ?? { total: 0, prontas: 0 },
          faltasRecentes90d: faltasPorBanda.get(b.id) ?? 0,
          proximoEnsaio: prox ? {
            id: prox.id,
            titulo: prox.titulo,
            dataInicio: prox.dataInicio,
            salaNome: prox.salaNome ?? null,
            reservaStatus: (prox.reservaStatus as StatusReservaSala | null) ?? null
          } : null
        };
      });
    },

    async criarBandaEscola(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<BandaEscola> {
      const e = await exigirGestor(ctx, escolaId);
      const d = validar(criarBandaEscolaSchema, entrada);
      const ids = d.integrantes.map(i => i.usuarioId);

      const alunosValidos = await db.orm.select({
        usuarioId: usuarios.id,
        nome: usuarios.nome,
        faixaEtaria: usuarios.faixaEtaria
      })
        .from(escolaVinculos)
        .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
        .where(and(
          eq(escolaVinculos.escolaId, e.id),
          eq(escolaVinculos.papel, 'aluno'),
          isNull(escolaVinculos.removidoEm),
          isNull(usuarios.suspensoEm),
          inArray(escolaVinculos.usuarioId, ids)
        ));
      if (alunosValidos.length !== ids.length) {
        throw proibido('Todos os integrantes precisam ser alunos ativos vinculados a esta escola.');
      }
      const alunoPor = new Map(alunosValidos.map(a => [a.usuarioId, a]));
      const t = agora();

      const bandaId = await db.transacao(async tx => {
        // Banda montada pela escola nasce sempre como Banda fechada (zero vagas, fora do Mural público, ADR 0011).
        const [{ id }] = await tx.insert(anuncios).values({
          autorId: d.liderId,
          tipo: 'musico',
          titulo: d.titulo,
          cidade: CIDADE_PILOTO,
          cidadeNorm: '',
          bairro: '',
          regiao: e.regiao,
          estilos: JSON.stringify(d.estilos),
          descricao: `Banda formada pela escola ${e.nome}.`,
          objetivo: d.objetivo,
          frequencia: d.frequencia,
          horarios: 'A combinar',
          disponibilidade: '[]',
          referencias: '[]',
          formacaoAberta: 0,
          oferece: '[]',
          pausado: 0,
          publicadoEm: t,
          atualizadoEm: t
        }).returning({ id: anuncios.id });

        const demais = d.integrantes.filter(i => i.usuarioId !== d.liderId);
        if (demais.length) {
          await tx.insert(integrantes).values(demais.map((m, ordem) => ({
            anuncioId: id,
            instrumento: m.instrumento,
            nome: alunoPor.get(m.usuarioId)!.nome,
            usuarioId: m.usuarioId,
            estado: 'vinculado',
            papel: 'integrante',
            aparecer: 1,
            ordem
          })));
        }

        await servicoAvisos.emitir(d.integrantes.map(m => ({
          evento: 'banda-criada-escola' as const,
          para: m.usuarioId,
          de: ctx.usuario.id,
          anuncioId: id,
          escolaNome: e.nome,
          instrumento: m.instrumento,
          ehLider: m.usuarioId === d.liderId
        })));

        return id;
      });

      const todas = await this.listarBandasEscola(ctx, e.id);
      return todas.find(b => b.id === bandaId)!;
    },

    async transferirLiderancaBanda(ctx: ContextoSessao, escolaId: unknown, bandaId: unknown, entrada: unknown) {
      const e = await exigirGestor(ctx, escolaId);
      const bid = validarId(bandaId, 'Banda');
      const { novoLiderId } = validar(transferirLiderancaSchema, entrada);

      const [banda] = await db.orm.select({ id: anuncios.id, autorId: anuncios.autorId })
        .from(anuncios)
        .where(and(eq(anuncios.id, bid), isNull(anuncios.removidoEm)))
        .limit(1);
      if (!banda) throw naoEncontrado('Banda não encontrada.');

      const vinculados = await db.orm.select({ usuarioId: integrantes.usuarioId })
        .from(integrantes)
        .where(and(eq(integrantes.anuncioId, banda.id), eq(integrantes.estado, 'vinculado')));
      const integrantesIds = [...new Set([banda.autorId, ...vinculados.map(v => v.usuarioId).filter((x): x is number => Boolean(x))])];

      const alunosNaBanda = await db.orm.select({ usuarioId: escolaVinculos.usuarioId })
        .from(escolaVinculos)
        .innerJoin(usuarios, eq(usuarios.id, escolaVinculos.usuarioId))
        .where(and(
          eq(escolaVinculos.escolaId, e.id),
          eq(escolaVinculos.papel, 'aluno'),
          isNull(escolaVinculos.removidoEm),
          isNull(usuarios.suspensoEm),
          inArray(escolaVinculos.usuarioId, integrantesIds)
        ));
      if (!alunosNaBanda.length) throw naoEncontrado('Banda não encontrada nesta escola.');
      if (!alunosNaBanda.some(a => a.usuarioId === novoLiderId)) {
        throw proibido('O novo líder precisa ser aluno ativo vinculado a esta escola.');
      }

      return servicoBanda.transferirLideranca(banda.id, novoLiderId, {
        atorId: ctx.usuario.id,
        escolaNome: e.nome
      });
    },

    // ---------------- Painel do Gestor: Salas e Bloqueios ----------------
    async listarSalas(ctx: ContextoSessao, escolaId: unknown): Promise<SalaEscola[]> {
      const e = await exigirGestor(ctx, escolaId);
      return montarSalasDaEscola(e.id);
    },

    async criarSala(ctx: ContextoSessao, escolaId: unknown, entrada: unknown): Promise<SalaEscola> {
      const e = await exigirGestor(ctx, escolaId);
      const d = validar(criarSalaEscolaSchema, entrada);
      const t = agora();
      const [criada] = await db.orm.insert(escolaSalas).values({
        escolaId: e.id,
        nome: d.nome,
        capacidade: d.capacidade ?? null,
        equipamentos: d.equipamentos,
        expediente: JSON.stringify(d.expediente),
        ativa: 1,
        criadaEm: t
      }).returning();
      return {
        id: criada.id,
        escolaId: criada.escolaId,
        nome: criada.nome,
        capacidade: criada.capacidade ?? null,
        equipamentos: criada.equipamentos,
        expediente: d.expediente,
        ativa: true,
        horasMes: 0,
        horasEfetivasMes: 0,
        ensaiosMes: 0,
        compareceramMes: 0,
        faltasMes: 0,
        bloqueios: [],
        criadaEm: t
      };
    },

    async editarSala(ctx: ContextoSessao, escolaId: unknown, salaId: unknown, entrada: unknown): Promise<SalaEscola> {
      const e = await exigirGestor(ctx, escolaId);
      const sid = validarId(salaId, 'Sala');
      const d = validar(editarSalaEscolaSchema, entrada);
      const [sala] = await db.orm.select().from(escolaSalas)
        .where(and(eq(escolaSalas.id, sid), eq(escolaSalas.escolaId, e.id)))
        .limit(1);
      if (!sala) throw naoEncontrado('Sala não encontrada nesta escola.');

      await db.orm.update(escolaSalas).set({
        nome: d.nome ?? sala.nome,
        capacidade: d.capacidade !== undefined ? d.capacidade : sala.capacidade,
        equipamentos: d.equipamentos ?? sala.equipamentos,
        expediente: d.expediente ? JSON.stringify(d.expediente) : sala.expediente,
        ativa: d.ativa !== undefined ? (d.ativa ? 1 : 0) : sala.ativa
      }).where(eq(escolaSalas.id, sala.id));

      const todas = await montarSalasDaEscola(e.id);
      return todas.find(s => s.id === sala.id)!;
    },

    async criarBloqueio(ctx: ContextoSessao, escolaId: unknown, salaId: unknown, entrada: unknown): Promise<BloqueioSala> {
      const e = await exigirGestor(ctx, escolaId);
      const sid = validarId(salaId, 'Sala');
      const [sala] = await db.orm.select({ id: escolaSalas.id }).from(escolaSalas)
        .where(and(eq(escolaSalas.id, sid), eq(escolaSalas.escolaId, e.id)))
        .limit(1);
      if (!sala) throw naoEncontrado('Sala não encontrada nesta escola.');

      const d = validar(criarBloqueioSalaSchema, entrada);
      const t = agora();
      const [criado] = await db.orm.insert(escolaSalaBloqueios).values({
        salaId: sala.id,
        tipo: d.tipo,
        motivo: d.motivo,
        diaSemana: d.tipo === 'semanal' ? d.diaSemana! : null,
        horaInicioMin: d.tipo === 'semanal' ? d.horaInicioMin! : null,
        horaFimMin: d.tipo === 'semanal' ? d.horaFimMin! : null,
        inicioEm: d.tipo === 'pontual' ? d.inicioEm! : null,
        fimEm: d.tipo === 'pontual' ? d.fimEm! : null,
        criadoPor: ctx.usuario.id,
        criadoEm: t
      }).returning();
      return mapearBloqueio(criado);
    },

    async removerBloqueio(ctx: ContextoSessao, escolaId: unknown, bloqueioId: unknown): Promise<void> {
      const e = await exigirGestor(ctx, escolaId);
      const bid = validarId(bloqueioId, 'Bloqueio');
      const [bloq] = await db.orm.select({ id: escolaSalaBloqueios.id })
        .from(escolaSalaBloqueios)
        .innerJoin(escolaSalas, eq(escolaSalas.id, escolaSalaBloqueios.salaId))
        .where(and(eq(escolaSalaBloqueios.id, bid), eq(escolaSalas.escolaId, e.id)))
        .limit(1);
      if (!bloq) throw naoEncontrado('Bloqueio não encontrado nesta escola.');
      await db.orm.delete(escolaSalaBloqueios).where(eq(escolaSalaBloqueios.id, bloq.id));
    },

    // ---------------- Painel do Gestor: Reservas, Aprovação, Recusa e Sugestões ----------------
    async listarReservas(ctx: ContextoSessao, escolaId: unknown, status?: string): Promise<ReservaEscola[]> {
      const e = await exigirGestor(ctx, escolaId);
      if (status !== undefined && status !== '' && !['pendente', 'aprovada', 'recusada', 'todas'].includes(status)) {
        throw recusar('Situação de reserva inválida. Use pendente, aprovada, recusada ou todas.');
      }
      return montarReservasDaEscola(e.id, { status: status || 'todas' });
    },

    async aprovarReserva(ctx: ContextoSessao, escolaId: unknown, ensaioId: unknown): Promise<void> {
      const e = await exigirGestor(ctx, escolaId);
      const eid = validarId(ensaioId, 'Reserva');
      const t = agora();

      await db.transacao(async tx => {
        const [ensaio] = await tx.select().from(ensaios)
          .where(and(eq(ensaios.id, eid), isNull(ensaios.canceladoEm)))
          .limit(1);
        if (!ensaio || !ensaio.salaId) throw naoEncontrado('Reserva de sala não encontrada.');

        // Trava a sala FOR UPDATE para garantir exclusividade atômica em concorrência.
        const [sala] = await tx.select().from(escolaSalas)
          .where(and(eq(escolaSalas.id, ensaio.salaId), eq(escolaSalas.escolaId, e.id)))
          .for('update');
        if (!sala) throw naoEncontrado('Reserva não pertence a esta escola.');
        if (!sala.ativa) throw recusar('Reative a sala antes de aprovar reservas nela.');
        if (ensaio.reservaStatus === 'aprovada') return;

        await validarHorarioSalaLivre(sala, ensaio.dataInicio, ensaio.duracaoMin, ensaio.id);

        await tx.update(ensaios).set({
          reservaStatus: 'aprovada',
          reservaJustificativa: null,
          reservaDecididaPor: ctx.usuario.id,
          reservaDecididaEm: t
        }).where(eq(ensaios.id, ensaio.id));

        await tx.delete(ensaioSugestoesHorario).where(eq(ensaioSugestoesHorario.ensaioId, ensaio.id));

        const banda = await servicoBanda.carregar(ensaio.anuncioId);
        const integrantesDaBanda = (await servicoBanda.integrantes([banda])).get(banda.id)!;
        await servicoAvisos.emitir([...integrantesDaBanda.keys()].map(uid => ({
          evento: 'reserva-aprovada' as const,
          para: uid,
          de: ctx.usuario.id,
          anuncioId: banda.id,
          ensaioId: ensaio.id,
          salaNome: sala.nome
        })));
      });
    },

    async recusarReserva(ctx: ContextoSessao, escolaId: unknown, ensaioId: unknown, entrada: unknown): Promise<void> {
      const e = await exigirGestor(ctx, escolaId);
      const eid = validarId(ensaioId, 'Reserva');
      const d = validar(recusarReservaSchema, entrada);
      const t = agora();

      await db.transacao(async tx => {
        const [ensaio] = await tx.select().from(ensaios)
          .where(and(eq(ensaios.id, eid), isNull(ensaios.canceladoEm)))
          .limit(1);
        if (!ensaio || !ensaio.salaId) throw naoEncontrado('Reserva de sala não encontrada.');

        const [salaOrigem] = await tx.select().from(escolaSalas)
          .where(and(eq(escolaSalas.id, ensaio.salaId), eq(escolaSalas.escolaId, e.id)))
          .limit(1);
        if (!salaOrigem) throw naoEncontrado('Reserva não pertence a esta escola.');

        // Valida sugestões (todas da mesma escola, futuras, ativas e livres no momento)
        const sugestoesValidadas: { salaId: number; dataInicio: number; duracaoMin: number }[] = [];
        for (const s of d.sugestoes) {
          if (s.dataInicio <= t) throw recusar('Sugira apenas horários futuros.');
          const [salaSug] = await tx.select().from(escolaSalas)
            .where(and(eq(escolaSalas.id, s.salaId), eq(escolaSalas.escolaId, e.id)))
            .limit(1);
          if (!salaSug || !salaSug.ativa) throw recusar('Escolha apenas salas ativas da escola nas sugestões.');
          const dur = s.duracaoMin ?? ensaio.duracaoMin;
          await validarHorarioSalaLivre(salaSug, s.dataInicio, dur, ensaio.id);
          sugestoesValidadas.push({ salaId: salaSug.id, dataInicio: s.dataInicio, duracaoMin: dur });
        }

        await tx.update(ensaios).set({
          reservaStatus: 'recusada',
          reservaJustificativa: d.justificativa,
          reservaDecididaPor: ctx.usuario.id,
          reservaDecididaEm: t,
          ...LIMPAR_COMPARECIMENTO
        }).where(eq(ensaios.id, ensaio.id));

        await tx.delete(ensaioSugestoesHorario).where(eq(ensaioSugestoesHorario.ensaioId, ensaio.id));
        if (sugestoesValidadas.length) {
          await tx.insert(ensaioSugestoesHorario).values(sugestoesValidadas.map(s => ({
            ensaioId: ensaio.id,
            salaId: s.salaId,
            dataInicio: s.dataInicio,
            duracaoMin: s.duracaoMin,
            criadaPor: ctx.usuario.id,
            criadaEm: t
          })));
        }

        const banda = await servicoBanda.carregar(ensaio.anuncioId);
        const integrantesDaBanda = (await servicoBanda.integrantes([banda])).get(banda.id)!;
        await servicoAvisos.emitir([...integrantesDaBanda.keys()].map(uid => ({
          evento: 'reserva-recusada' as const,
          para: uid,
          de: ctx.usuario.id,
          anuncioId: banda.id,
          ensaioId: ensaio.id,
          salaNome: salaOrigem.nome,
          justificativa: d.justificativa,
          qtdSugestoes: sugestoesValidadas.length
        })));
      });
    },

    /** Integrante da Banda aceita 1 sugestão de horário da escola em 1 toque (remarca e aprova atomicamente). */
    async aceitarSugestaoHorario(ctx: ContextoSessao, ensaioId: unknown, sugestaoId: unknown): Promise<{ id: number }> {
      const eid = validarId(ensaioId, 'Ensaio');
      const sid = validarId(sugestaoId, 'Sugestão');
      const t = agora();

      return db.transacao(async tx => {
        const [ensaio] = await tx.select().from(ensaios)
          .where(and(eq(ensaios.id, eid), isNull(ensaios.canceladoEm)))
          .limit(1);
        if (!ensaio) throw naoEncontrado('Ensaio não encontrado.');
        await servicoBanda.exigir(ctx, ensaio.anuncioId, 'ensaiar');
        if (ensaio.reservaStatus !== 'recusada') {
          throw conflito('Esta reserva não está mais aguardando escolha de horário alternativo.');
        }

        const [sug] = await tx.select().from(ensaioSugestoesHorario)
          .where(and(eq(ensaioSugestoesHorario.id, sid), eq(ensaioSugestoesHorario.ensaioId, ensaio.id)))
          .limit(1);
        if (!sug) throw naoEncontrado('Sugestão de horário não encontrada.');

        const [sala] = await tx.select().from(escolaSalas).where(eq(escolaSalas.id, sug.salaId)).for('update');
        if (!sala || !sala.ativa) throw conflito('Esta sala não está mais disponível.');
        const [esc] = await tx.select().from(escolas).where(eq(escolas.id, sala.escolaId)).limit(1);
        if (!esc || !esc.ativa) throw conflito('Esta escola não está mais ativa.');

        await validarHorarioSalaLivre(sala, sug.dataInicio, sug.duracaoMin, ensaio.id);

        await tx.update(ensaios).set({
          salaId: sala.id,
          dataInicio: sug.dataInicio,
          duracaoMin: sug.duracaoMin,
          localTexto: `${sala.nome} (${esc.nome})`,
          lembreteEnviadoEm: null,
          reservaStatus: 'aprovada',
          reservaJustificativa: null,
          reservaDecididaEm: t,
          ...LIMPAR_COMPARECIMENTO
        }).where(eq(ensaios.id, ensaio.id));

        await tx.update(ensaioSugestoesHorario).set({ aceitaEm: t }).where(eq(ensaioSugestoesHorario.id, sug.id));
        await tx.delete(ensaioSugestoesHorario)
          .where(and(eq(ensaioSugestoesHorario.ensaioId, ensaio.id), ne(ensaioSugestoesHorario.id, sug.id)));

        const banda = await servicoBanda.carregar(ensaio.anuncioId);
        const integrantesDaBanda = (await servicoBanda.integrantes([banda])).get(banda.id)!;
        const gestoresIds = await gestoresIdsDaEscola(esc.id);
        const colegasIds = [...integrantesDaBanda.keys()].filter(uid => uid !== ctx.usuario.id);
        const gestoresAvisar = gestoresIds.filter(gid => gid !== ctx.usuario.id && !integrantesDaBanda.has(gid));

        await servicoAvisos.emitir([
          ...colegasIds.map(uid => ({
            evento: 'reserva-aprovada' as const,
            para: uid,
            de: ctx.usuario.id,
            anuncioId: banda.id,
            ensaioId: ensaio.id,
            salaNome: sala.nome
          })),
          ...gestoresAvisar.map(gid => ({
            evento: 'reserva-sugestao-aceita' as const,
            para: gid,
            de: ctx.usuario.id,
            anuncioId: banda.id,
            ensaioId: ensaio.id,
            salaNome: sala.nome
          }))
        ]);

        return { id: ensaio.id };
      });
    },

    /** Registra ou limpa o Comparecimento de uma Reserva de sala aprovada (uso interno da escola, sem Aviso à banda). */
    async registrarComparecimento(
      ctx: ContextoSessao,
      escolaId: unknown,
      ensaioId: unknown,
      entrada: unknown
    ): Promise<RespostaComparecimentoReserva> {
      const e = await exigirGestor(ctx, escolaId);
      const eid = validarId(ensaioId, 'Reserva');
      const d = validar(registrarComparecimentoSchema, entrada);
      const t = agora();

      const [linha] = await db.orm.select({
        ensaio: ensaios
      })
        .from(ensaios)
        .innerJoin(escolaSalas, eq(escolaSalas.id, ensaios.salaId))
        .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
        .where(and(
          eq(ensaios.id, eid),
          eq(escolaSalas.escolaId, e.id),
          isNull(ensaios.canceladoEm),
          isNull(anuncios.removidoEm)
        ))
        .limit(1);

      if (!linha) throw naoEncontrado('Reserva de sala não encontrada nesta escola.');
      const ensaio = linha.ensaio;
      if (ensaio.reservaStatus !== 'aprovada') {
        throw recusar('Só é possível registrar comparecimento em reservas aprovadas.');
      }

      if (d.comparecimento === 'compareceu' && t < ensaio.dataInicio - JANELA_COMPARECIMENTO_ANTES_MIN * MINUTO) {
        throw recusar(`O comparecimento só pode ser marcado a partir de ${JANELA_COMPARECIMENTO_ANTES_MIN} minutos antes do início da reserva.`);
      }
      if (d.comparecimento === 'nao_compareceu' && t < ensaio.dataInicio) {
        throw recusar('A falta só pode ser registrada a partir do horário de início da reserva.');
      }

      const obs = d.comparecimento && d.observacao ? d.observacao : null;

      await db.orm.update(ensaios).set({
        reservaComparecimento: d.comparecimento,
        reservaComparecimentoObs: obs,
        reservaComparecimentoPor: ctx.usuario.id,
        reservaComparecimentoEm: t
      }).where(eq(ensaios.id, ensaio.id));

      return {
        id: ensaio.id,
        comparecimento: d.comparecimento,
        comparecimentoObs: obs,
        comparecimentoEm: t
      };
    },

    // ---------------- Painel do Gestor: Agenda semanal e Visão geral / Métricas ----------------
    async agendaSemana(ctx: ContextoSessao, escolaId: unknown, semanaIso?: string): Promise<AgendaSemanaEscola> {
      const e = await exigirGestor(ctx, escolaId);
      if (semanaIso !== undefined && semanaIso !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(semanaIso)) {
        throw recusar('Informe a semana no formato AAAA-MM-DD.');
      }
      const { inicioSemanaIso, inicioMs, fimMs, dias } = intervaloSemanaBrasilia(semanaIso || undefined, agora());
      const salas = await db.orm.select().from(escolaSalas)
        .where(eq(escolaSalas.escolaId, e.id))
        .orderBy(asc(escolaSalas.nome));
      const salaIds = salas.map(s => s.id);
      const salaNomePor = new Map(salas.map(s => [s.id, s.nome]));

      const [bloqs, reservas] = await Promise.all([
        salaIds.length
          ? db.orm.select().from(escolaSalaBloqueios).where(inArray(escolaSalaBloqueios.salaId, salaIds))
          : Promise.resolve([]),
        montarReservasDaEscola(e.id, { intervalo: { inicioMs, fimMs } })
      ]);

      return {
        inicioSemanaIso,
        dias,
        salas: salas.map(s => ({ id: s.id, nome: s.nome, ativa: Boolean(s.ativa) })),
        bloqueios: bloqs.map(b => ({ ...mapearBloqueio(b), salaNome: salaNomePor.get(b.salaId) ?? 'Sala' })),
        reservas: reservas.filter(r => r.status !== 'recusada')
      };
    },

    async visaoGeral(ctx: ContextoSessao, escolaId: unknown, mesRaw?: string): Promise<VisaoGeralEscola> {
      const e = await exigirGestor(ctx, escolaId);
      const { mes } = validar(mesReferenciaQuerySchema, { mes: mesRaw });
      const t = agora();
      const { inicioMesMs, fimMesMs, rotulo, mesIso } = limitesMesBrasilia(t, mes);

      const [alunos, salas, reservasMes, pendentes, [pendCompRow]] = await Promise.all([
        montarAlunosDaEscola(e.id),
        montarSalasDaEscola(e.id, { inicioMesMs, fimMesMs }),
        montarReservasDaEscola(e.id, { intervalo: { inicioMs: inicioMesMs, fimMs: fimMesMs } }),
        montarReservasDaEscola(e.id, { status: 'pendente' }),
        db.orm.select({ total: sql<number>`COUNT(*)::int` })
          .from(ensaios)
          .innerJoin(escolaSalas, eq(escolaSalas.id, ensaios.salaId))
          .innerJoin(anuncios, eq(anuncios.id, ensaios.anuncioId))
          .where(and(
            eq(escolaSalas.escolaId, e.id),
            eq(ensaios.reservaStatus, 'aprovada'),
            isNull(ensaios.reservaComparecimento),
            isNull(ensaios.canceladoEm),
            isNull(anuncios.removidoEm),
            sql`${ensaios.dataInicio} + (${ensaios.duracaoMin}::bigint * ${MINUTO}) <= ${t}`
          ))
      ]);

      const alunosAdultos = alunos.filter(a => a.faixaEtaria === 'adulto').length;
      const alunosMenores = alunos.filter(a => a.faixaEtaria === 'menor').length;
      const alunosEmBandas = alunos.filter(a => a.bandas.length > 0).length;
      const bandasUnicas = new Set(alunos.flatMap(a => a.bandas.map(b => b.id)));

      let ensaiosRealizadosMes = 0;
      let ensaiosAprovadosMes = 0;
      let ensaiosPendentesMes = 0;
      let ensaiosRecusadosMes = 0;
      let ensaiosCompareceramMes = 0;
      let ensaiosNaoCompareceramMes = 0;
      let ensaiosSemRegistroMes = 0;
      for (const r of reservasMes) {
        if (r.status === 'aprovada') {
          ensaiosAprovadosMes += 1;
          const encerrado = r.dataInicio + r.duracaoMin * MINUTO <= t;
          if (encerrado) ensaiosRealizadosMes += 1;
          if (r.comparecimento === 'compareceu') ensaiosCompareceramMes += 1;
          else if (r.comparecimento === 'nao_compareceu') ensaiosNaoCompareceramMes += 1;
          else if (encerrado) ensaiosSemRegistroMes += 1;
        } else if (r.status === 'pendente') {
          ensaiosPendentesMes += 1;
        } else if (r.status === 'recusada') {
          ensaiosRecusadosMes += 1;
        }
      }
      const totalRegistrados = ensaiosCompareceramMes + ensaiosNaoCompareceramMes;
      const taxaComparecimentoMes = totalRegistrados > 0
        ? Math.round((ensaiosCompareceramMes / totalRegistrados) * 100)
        : null;

      // Alunos adultos da escola que ativaram "Estou disponível" (ADR 0006)
      const idsAdultos = alunos.filter(a => a.faixaEtaria === 'adulto').map(a => a.usuarioId);
      const limiteDisp = t - DIAS_PARA_EXPIRAR * DIA;
      const alunosDisponiveis: AlunoDisponivelEscola[] = idsAdultos.length
        ? (await db.orm.select({
          usuarioId: estouDisponivel.usuarioId,
          nome: usuarios.nome,
          instrumentos: estouDisponivel.instrumentos,
          nivel: estouDisponivel.nivel,
          disponibilidade: estouDisponivel.disponibilidade,
          frase: estouDisponivel.frase
        })
          .from(estouDisponivel)
          .innerJoin(usuarios, eq(usuarios.id, estouDisponivel.usuarioId))
          .where(and(
            inArray(estouDisponivel.usuarioId, idsAdultos),
            eq(estouDisponivel.pausado, 0),
            gt(estouDisponivel.confirmadoEm, limiteDisp),
            isNull(usuarios.suspensoEm)
          ))
          .orderBy(desc(estouDisponivel.confirmadoEm)))
          .map(o => ({
            usuarioId: o.usuarioId,
            nome: o.nome,
            instrumentos: json<string[]>(o.instrumentos, []),
            nivel: o.nivel as Nivel,
            disponibilidade: parsearDisponibilidade(o.disponibilidade),
            frase: o.frase
          }))
        : [];

      return {
        escola: escolaResumo(e),
        mesIso,
        mesReferencia: rotulo,
        metricas: {
          totalAlunos: alunos.length,
          alunosAdultos,
          alunosMenores,
          alunosEmBandas,
          bandasComAlunos: bandasUnicas.size,
          ensaiosMesTotal: reservasMes.length,
          ensaiosRealizadosMes,
          ensaiosAprovadosMes,
          ensaiosPendentesMes,
          ensaiosRecusadosMes,
          ensaiosCompareceramMes,
          ensaiosNaoCompareceramMes,
          ensaiosSemRegistroMes,
          taxaComparecimentoMes,
          salasAtivas: salas.filter(s => s.ativa).length,
          salasTotal: salas.length,
          horasReservadasMes: Math.round(salas.reduce((s, x) => s + x.horasMes, 0) * 10) / 10,
          horasEfetivasMes: Math.round(salas.reduce((s, x) => s + x.horasEfetivasMes, 0) * 10) / 10
        },
        usoPorSala: salas.map(s => ({
          salaId: s.id,
          nome: s.nome,
          ativa: s.ativa,
          horasMes: s.horasMes,
          horasEfetivasMes: s.horasEfetivasMes,
          ensaiosMes: s.ensaiosMes,
          compareceramMes: s.compareceramMes,
          faltasMes: s.faltasMes
        })),
        pendentes,
        pendentesComparecimento: pendCompRow?.total ?? 0,
        reservasMes,
        alunosDisponiveis
      };
    }
  };
}

export type ServicoEscola = ReturnType<typeof criarEscola>;
