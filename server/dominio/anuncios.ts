// Anúncios de banda/projeto (1+ integrante), vagas, formação/convites e mural público.
import crypto from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { anuncios, avisos, bloqueios, contatos, integrantes, interesses, usuarios, vagas } from '../db/schema.js';
import type { Banco } from '../db/index.js';
import type { ContextoSessao } from './contas.js';
import type { ServicoBanda } from './banda.js';
import type { ServicoAlertaDeVagas } from './alerta-de-vagas.js';
import type { CargaPush } from '../push.js';
import { recusar, proibido, naoEncontrado, exigir, validar, validarId } from '../erros.js';
import { adicionarVagaSchema, editarAnuncioSchema, entrarBandaSchema, regiaoSchema, integranteSchema, publicarAnuncioSchema } from '../../shared/schemas.js';
import { CIDADE_PILOTO, REGIOES } from '../../shared/catalogo.js';
import type { AnuncioDetalhe, AnuncioResumo, ConviteBandaDetalhe, ConviteDetalhe, EstadoIntegrante, MeuAnuncio, NivelVaga, PapelIntegrante, SituacaoAnuncio, Vinculo } from '../../shared/tipos.js';

const DIA = 86_400_000;
export const DIAS_PARA_CONFIRMAR = 30;
export const DIAS_DE_PRAZO = 7;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const json = <T>(s: string): T => JSON.parse(s) as T;

function agruparPor<T, K extends keyof T>(linhas: T[], chave: K): Map<T[K], T[]> {
  const mapa = new Map<T[K], T[]>();
  for (const x of linhas) {
    let lista = mapa.get(x[chave]);
    if (!lista) { lista = []; mapa.set(x[chave], lista); }
    lista.push(x);
  }
  return mapa;
}

type LinhaAnuncio = typeof anuncios.$inferSelect;
type LinhaVaga = typeof vagas.$inferSelect;
type LinhaIntegrante = typeof integrantes.$inferSelect;

export function criarAnuncios({
  db,
  agora,
  banda: servicoBanda,
  alerta,
  notificar = () => {}
}: {
  db: Banco;
  agora: () => number;
  banda: ServicoBanda;
  alerta: ServicoAlertaDeVagas;
  notificar?: (usuarioId: number, carga: CargaPush) => void;
}) {
  const porId = async (id: number) => (await db.orm.select().from(anuncios).where(eq(anuncios.id, id)).limit(1))[0];
  const vagasDe = (id: number) => db.orm.select().from(vagas).where(eq(vagas.anuncioId, id)).orderBy(asc(vagas.ordem), asc(vagas.id));
  const integrantesDe = (id: number) => db.orm.select().from(integrantes).where(eq(integrantes.anuncioId, id)).orderBy(asc(integrantes.ordem), asc(integrantes.id));
  const autorDe = async (id: number) => (await db.orm.select({
    id: usuarios.id,
    nome: usuarios.nome,
    instrumentos: usuarios.instrumentos,
    suspensoEm: usuarios.suspensoEm,
    temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
    fotoAtualizadaEm: usuarios.fotoAtualizadaEm
  }).from(usuarios).where(eq(usuarios.id, id)).limit(1))[0];

  const temBloqueio = async (a: number, b: number) => Boolean((await db.orm.select({ x: bloqueios.bloqueadorId }).from(bloqueios).where(
    or(
      and(eq(bloqueios.bloqueadorId, a), eq(bloqueios.bloqueadoId, b)),
      and(eq(bloqueios.bloqueadorId, b), eq(bloqueios.bloqueadoId, a))
    )
  ).limit(1))[0]);

  function situacaoCom(a: LinhaAnuncio, listaVagas: LinhaVaga[], autor?: { suspensoEm: number | null }) {
    const idade = agora() - a.atualizadoEm;
    const expirado = idade >= (DIAS_PARA_CONFIRMAR + DIAS_DE_PRAZO) * DIA;
    const semVagas = !a.formacaoAberta && !listaVagas.some(x => x.aberta);
    let estado: SituacaoAnuncio = 'no-mural';
    if (a.removidoEm) estado = 'removido';
    else if (autor?.suspensoEm) estado = 'suspenso';
    else if (a.pausado) estado = 'pausado';
    else if (expirado) estado = 'expirado';
    else if (semVagas) estado = 'sem-vagas';
    return {
      estado,
      visivel: estado === 'no-mural',
      confirmar: (estado === 'no-mural' || estado === 'expirado') && idade >= DIAS_PARA_CONFIRMAR * DIA,
      confirmarAte: a.atualizadoEm + (DIAS_PARA_CONFIRMAR + DIAS_DE_PRAZO) * DIA
    };
  }

  const situacao = async (a: LinhaAnuncio, listaVagas?: LinhaVaga[]) =>
    situacaoCom(a, listaVagas ?? await vagasDe(a.id), await autorDe(a.autorId));

  /** Vagas abertas de um Anúncio que está no Mural agora. */
  async function vagasNoMural(id: number): Promise<LinhaVaga[]> {
    const a = await porId(id);
    const lista = await vagasDe(id);
    return (await situacao(a, lista)).visivel ? lista.filter(v => v.aberta) : [];
  }

  /**
   * Faz a mudança e, na mesma transação, avisa as Vagas que entraram no Mural com ela: Vaga nova ou reaberta, e as
   * Vagas abertas de um Anúncio que volta ao Mural depois de pausa ou expiração (alerta de vaga, ticket 13).
   */
  function comAlerta<T>(id: number, mudar: () => Promise<T>): Promise<T> {
    return db.transacao(async () => {
      const antes = new Set((await vagasNoMural(id)).map(v => v.id));
      const resultado = await mudar();
      const novas = (await vagasNoMural(id)).filter(v => !antes.has(v.id));
      if (novas.length) await alerta.vagasAbertas(await porId(id), novas);
      return resultado;
    });
  }

  async function carregar(id: unknown): Promise<LinhaAnuncio> {
    const a = await porId(validarId(id, 'Anúncio'));
    if (!a) throw naoEncontrado('Anúncio não encontrado.');
    return a;
  }

  async function doAutor(ctx: ContextoSessao, id: unknown): Promise<LinhaAnuncio> {
    const a = await carregar(id);
    await servicoBanda.exigir(ctx, a.id, 'gerir', { incluirRemovida: true });
    if (a.removidoEm) throw recusar('Este anúncio foi removido pela moderação.');
    return a;
  }

  function montarResumo(a: LinhaAnuncio, listaVagas: LinhaVaga[], listaIntegrantes: LinhaIntegrante[], autor: { id: number; nome: string }): AnuncioResumo {
    return {
      id: a.id,
      titulo: a.titulo,
      estilos: json<string[]>(a.estilos),
      objetivo: a.objetivo,
      frequencia: a.frequencia,
      regiao: REGIOES.find(r => r === a.regiao) ?? null,
      vagasAbertas: listaVagas.filter(x => x.aberta).map(x => ({ id: x.id, instrumento: x.instrumento, nivel: x.nivel as NivelVaga })),
      formacaoAberta: Boolean(a.formacaoAberta),
      jaTem: listaIntegrantes.map(i => i.instrumento),
      publicadoEm: a.publicadoEm,
      autor: { id: autor.id, nome: autor.nome }
    };
  }

  async function algumVisivel(linhas: LinhaAnuncio[]): Promise<boolean> {
    if (!linhas.length) return false;
    const ids = linhas.map(a => a.id);
    const autorIds = [...new Set(linhas.map(a => a.autorId))];
    const [todasVagas, autores] = await Promise.all([
      db.orm.select().from(vagas).where(inArray(vagas.anuncioId, ids)),
      db.orm.select({ id: usuarios.id, suspensoEm: usuarios.suspensoEm }).from(usuarios).where(inArray(usuarios.id, autorIds))
    ]);
    const vagasPor = agruparPor(todasVagas, 'anuncioId');
    const autorPor = new Map(autores.map(u => [u.id, u]));
    return linhas.some(a => situacaoCom(a, vagasPor.get(a.id) || [], autorPor.get(a.autorId)).visivel);
  }

  return {
    situacao, carregar, vagasDe,

    async publicar(ctx: ContextoSessao, entrada: unknown) {
      const d = validar(publicarAnuncioSchema, entrada);
      const listaVagas = (d.fechada || d.formacaoAberta) ? [] : (d.vagas || []);
      const formAberta = !d.fechada && d.formacaoAberta;
      const t = agora();
      return db.transacao(async tx => {
        const [{ id }] = await tx.insert(anuncios).values({
          autorId: ctx.usuario.id,
          tipo: 'musico',
          titulo: d.titulo,
          cidade: CIDADE_PILOTO,
          cidadeNorm: '',
          bairro: '',
          regiao: d.regiao ?? null,
          estilos: JSON.stringify(d.estilos),
          descricao: d.descricao,
          objetivo: d.objetivo,
          frequencia: d.frequencia,
          horarios: d.horarios,
          referencias: JSON.stringify(d.referencias),
          formacaoAberta: formAberta ? 1 : 0,
          oferece: '[]',
          publicadoEm: t,
          atualizadoEm: t
        }).returning({ id: anuncios.id });
        if (listaVagas.length) {
          await tx.insert(vagas).values(listaVagas.map((v, ordem) => ({ anuncioId: id, instrumento: v.instrumento, nivel: v.nivel, ordem })));
        }
        if (d.formacao.length) {
          await tx.insert(integrantes).values(d.formacao.map((f, ordem) => ({ anuncioId: id, instrumento: f.instrumento, nome: f.nome, ordem })));
        }
        const abertas = await vagasNoMural(id);
        if (abertas.length) await alerta.vagasAbertas(await porId(id), abertas);
        return { id };
      });
    },

    async editar(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const a = await doAutor(ctx, id);
      const d = validar(editarAnuncioSchema, entrada);
      // Editar confirma o Anúncio: o expirado volta ao Mural.
      await comAlerta(a.id, () => db.orm.update(anuncios).set({
        titulo: d.titulo,
        estilos: JSON.stringify(d.estilos),
        descricao: d.descricao,
        objetivo: d.objetivo,
        frequencia: d.frequencia,
        horarios: d.horarios,
        referencias: JSON.stringify(d.referencias),
        ...(d.regiao !== undefined ? { regiao: d.regiao } : {}),
        atualizadoEm: agora()
      }).where(eq(anuncios.id, a.id)));
    },

    async buscar(filtros: { instrumento?: string | null; estilo?: string | null; regiao?: string | null; regiaoDeQuemVe?: string | null } = {}): Promise<AnuncioResumo[]> {
      // A Região escolhida (visitante) vale mais que a do perfil; só ordena, nunca esconde.
      const regiaoEscolhida = filtros.regiao ? validar(regiaoSchema, filtros.regiao) : null;
      const regiaoDeReferencia = regiaoEscolhida ?? REGIOES.find(r => r === filtros.regiaoDeQuemVe) ?? null;
      const limite = agora() - (DIAS_PARA_CONFIRMAR + DIAS_DE_PRAZO) * DIA;
      const linhas = await db.orm.select({
        anuncio: anuncios,
        autorNome: usuarios.nome,
        autorSuspensoEm: usuarios.suspensoEm
      })
        .from(anuncios)
        .innerJoin(usuarios, eq(usuarios.id, anuncios.autorId))
        .where(and(
          isNull(anuncios.removidoEm),
          eq(anuncios.pausado, 0),
          isNull(usuarios.suspensoEm),
          gt(anuncios.atualizadoEm, limite)
        ))
        .orderBy(desc(anuncios.publicadoEm), desc(anuncios.id));

      const inst = filtros.instrumento || '';
      const estilo = filtros.estilo || '';
      const porEstilo = estilo ? linhas.filter(x => json<string[]>(x.anuncio.estilos).includes(estilo)) : linhas;
      // Sort estável: a mesma Região primeiro, sem mexer na ordem por recência dentro de cada grupo.
      const candidatas = regiaoDeReferencia
        ? [...porEstilo.filter(x => x.anuncio.regiao === regiaoDeReferencia), ...porEstilo.filter(x => x.anuncio.regiao !== regiaoDeReferencia)]
        : porEstilo;
      if (!candidatas.length) return [];

      const ids = candidatas.map(x => x.anuncio.id);
      const [todasVagas, todosIntegrantes] = await Promise.all([
        db.orm.select().from(vagas).where(inArray(vagas.anuncioId, ids)).orderBy(asc(vagas.ordem), asc(vagas.id)),
        db.orm.select().from(integrantes).where(inArray(integrantes.anuncioId, ids)).orderBy(asc(integrantes.ordem), asc(integrantes.id))
      ]);
      const vagasPor = agruparPor(todasVagas, 'anuncioId');
      const intsPor = agruparPor(todosIntegrantes, 'anuncioId');

      const resultado: AnuncioResumo[] = [];
      for (const x of candidatas) {
        const a = x.anuncio;
        const vs = vagasPor.get(a.id) || [];
        const autor = { id: a.autorId, nome: x.autorNome, suspensoEm: x.autorSuspensoEm };
        if (!situacaoCom(a, vs, autor).visivel) continue;
        if (inst && !a.formacaoAberta && !vs.some(v => v.aberta && v.instrumento === inst)) continue;
        resultado.push(montarResumo(a, vs, intsPor.get(a.id) || [], autor));
        if (resultado.length >= 300) break;
      }
      return resultado;
    },

    async detalhe(ctx: ContextoSessao | null, id: unknown, { temContato = false } = {}): Promise<AnuncioDetalhe> {
      const a = await carregar(id);
      const [listaVagas, listaIntegrantes, autor] = await Promise.all([vagasDe(a.id), integrantesDe(a.id), autorDe(a.autorId)]);
      const sit = situacaoCom(a, listaVagas, autor);
      const eu = ctx?.usuario;
      const papel = eu ? servicoBanda.papelNaLista(a, listaIntegrantes, eu.id) : null;
      const souAutor = papel === 'lider';
      // Ver o anúncio (inclusive banda fechada) vale também para quem aceitou e aguarda a confirmação do líder,
      // que não é Integrante: a formação só mostra estado e papel a quem pode ver a Banda.
      const veABanda = servicoBanda.pode(papel, 'ver', { usuarioId: eu?.id ?? 0 });
      if (!sit.visivel && !souAutor && !veABanda && !temContato && eu?.papel !== 'admin') throw naoEncontrado('Este anúncio não está no mural agora.');
      return {
        ...montarResumo(a, listaVagas, listaIntegrantes, autor),
        descricao: a.descricao,
        objetivo: a.objetivo,
        frequencia: a.frequencia,
        horarios: a.horarios,
        referencias: json(a.referencias),
        situacao: sit.estado,
        souAutor,
        autor: {
          id: autor.id,
          nome: autor.nome,
          instrumentos: eu ? json<string[]>(autor.instrumentos) : undefined,
          temFoto: eu ? Boolean(autor.temFoto) : undefined,
          fotoVersao: eu ? (autor.fotoAtualizadaEm || 0) : undefined
        },
        integrantes: listaIntegrantes.map(i => ({
          id: i.id,
          instrumento: i.instrumento,
          nome: i.nome,
          perfilId: eu && i.estado === 'vinculado' && i.aparecer ? (i.usuarioId ?? undefined) : undefined,
          estado: (souAutor || veABanda) ? (i.estado as EstadoIntegrante) : undefined,
          papel: (souAutor || veABanda) ? (i.papel as PapelIntegrante) : undefined
        })),
        vagas: souAutor ? listaVagas.map(x => ({ id: x.id, instrumento: x.instrumento, nivel: x.nivel as NivelVaga, aberta: Boolean(x.aberta) })) : undefined
      };
    },

    async meus(ctx: ContextoSessao): Promise<MeuAnuncio[]> {
      const eu = ctx.usuario.id;
      const minhas = await servicoBanda.minhasBandas(eu);
      const linhas = minhas.map(m => m.banda);
      const papelPor = new Map(minhas.map(m => [m.banda.id, m.papel]));
      if (!linhas.length) return [];
      const ids = linhas.map(a => a.id);
      const autorIds = [...new Set(linhas.map(a => a.autorId))];
      const [todasVagas, todosIntegrantes, autores] = await Promise.all([
        db.orm.select().from(vagas).where(inArray(vagas.anuncioId, ids)).orderBy(asc(vagas.ordem), asc(vagas.id)),
        db.orm.select().from(integrantes).where(inArray(integrantes.anuncioId, ids)).orderBy(asc(integrantes.ordem), asc(integrantes.id)),
        db.orm.select({ id: usuarios.id, nome: usuarios.nome, suspensoEm: usuarios.suspensoEm }).from(usuarios).where(inArray(usuarios.id, autorIds))
      ]);
      const vagasPor = agruparPor(todasVagas, 'anuncioId');
      const intsPor = agruparPor(todosIntegrantes, 'anuncioId');
      const autorPor = new Map(autores.map(u => [u.id, u]));
      return linhas.map(a => {
        const vs = vagasPor.get(a.id) || [];
        const ints = intsPor.get(a.id) || [];
        const autor = autorPor.get(a.autorId) || { id: a.autorId, nome: ctx.usuario.nome, suspensoEm: null };
        const meuPapel: PapelIntegrante = papelPor.get(a.id)!;
        const unicos = new Set<number>([a.autorId]);
        for (const i of ints) { if (i.usuarioId) unicos.add(i.usuarioId); }
        return {
          ...montarResumo(a, vs, ints, autor),
          ...situacaoCom(a, vs, autor),
          pausado: Boolean(a.pausado),
          removido: Boolean(a.removidoEm),
          vagas: vs.map(x => ({ id: x.id, instrumento: x.instrumento, nivel: x.nivel as NivelVaga, aberta: Boolean(x.aberta) })),
          meuPapel,
          totalIntegrantes: Math.max(unicos.size, ints.length + 1)
        };
      });
    },

    async adicionarVaga(ctx: ContextoSessao, id: unknown, entrada: unknown) {
      const a = await doAutor(ctx, id);
      exigir(!a.formacaoAberta, 'Este anúncio usa formação em aberto e não tem vagas específicas.');
      const nova = validar(adicionarVagaSchema, entrada);
      await comAlerta(a.id, async () => {
        const n = (await vagasDe(a.id)).length;
        exigir(n < 10, 'No máximo 10 vagas.');
        await db.orm.insert(vagas).values({ anuncioId: a.id, instrumento: nova.instrumento, nivel: nova.nivel, ordem: n });
        await db.orm.update(anuncios).set({ atualizadoEm: agora() }).where(eq(anuncios.id, a.id));
      });
    },

    async alterarVaga(ctx: ContextoSessao, id: unknown, vagaId: unknown, aberta: unknown) {
      const a = await doAutor(ctx, id);
      exigir(typeof aberta === 'boolean', 'Indique se a vaga fica aberta.');
      const vid = validarId(vagaId, 'Vaga');
      const [vaga] = await db.orm.select().from(vagas).where(and(eq(vagas.id, vid), eq(vagas.anuncioId, a.id))).limit(1);
      if (!vaga) throw naoEncontrado('Vaga não encontrada.');
      const t = agora();
      await comAlerta(a.id, async () => {
        await db.orm.update(vagas).set({ aberta: aberta ? 1 : 0 }).where(eq(vagas.id, vaga.id));
        if (!aberta) {
          await db.orm.update(interesses)
            .set({ ativo: 0, encerradoEm: t, motivoFim: 'vaga-fechada' })
            .where(and(eq(interesses.vagaId, vaga.id), eq(interesses.ativo, 1)));
        }
        await db.orm.update(anuncios).set({ atualizadoEm: t }).where(eq(anuncios.id, a.id));
      });
    },

    async pausar(ctx: ContextoSessao, id: unknown, pausado: unknown) {
      const a = await doAutor(ctx, id);
      exigir(typeof pausado === 'boolean', 'Indique se o anúncio fica pausado.');
      await comAlerta(a.id, () => db.orm.update(anuncios).set({ pausado: pausado ? 1 : 0 }).where(eq(anuncios.id, a.id)));
    },

    async confirmar(ctx: ContextoSessao, id: unknown) {
      const a = await doAutor(ctx, id);
      await comAlerta(a.id, () => db.orm.update(anuncios).set({ atualizadoEm: agora() }).where(eq(anuncios.id, a.id)));
    },

    async adicionarIntegrante(ctx: ContextoSessao, id: unknown, dados: unknown) {
      const a = await doAutor(ctx, id);
      const f = validar(integranteSchema, dados);
      await db.transacao(async tx => {
        const n = (await integrantesDe(a.id)).length;
        exigir(n < 15, 'Formação: no máximo 15 integrantes.');
        await tx.insert(integrantes).values({ anuncioId: a.id, instrumento: f.instrumento, nome: f.nome, ordem: n });
      });
    },

    async removerIntegrante(ctx: ContextoSessao, id: unknown, integranteId: unknown) {
      const a = await doAutor(ctx, id);
      const iid = validarId(integranteId);
      const removidos = await db.orm.delete(integrantes)
        .where(and(eq(integrantes.id, iid), eq(integrantes.anuncioId, a.id)))
        .returning({ id: integrantes.id });
      if (!removidos.length) throw naoEncontrado('Integrante não encontrado.');
    },

    async gerarConvite(ctx: ContextoSessao, id: unknown, integranteId: unknown): Promise<string> {
      const a = await doAutor(ctx, id);
      const iid = validarId(integranteId);
      const [i] = await db.orm.select().from(integrantes).where(and(eq(integrantes.id, iid), eq(integrantes.anuncioId, a.id))).limit(1);
      if (!i) throw naoEncontrado('Integrante não encontrado.');
      exigir(i.estado === 'sem-conta' || i.estado === 'convidado', 'Este integrante já respondeu ao convite.');
      const token = crypto.randomBytes(24).toString('base64url');
      await db.orm.update(integrantes)
        .set({ estado: 'convidado', conviteHash: sha256(token), usuarioId: null })
        .where(eq(integrantes.id, i.id));
      return token;
    },

    async verConvite(ctx: ContextoSessao, token: unknown): Promise<ConviteDetalhe> {
      const [i] = await db.orm.select().from(integrantes).where(eq(integrantes.conviteHash, sha256(String(token ?? '')))).limit(1);
      if (!i || i.estado !== 'convidado') throw naoEncontrado('Convite inválido ou já usado.');
      const a = (await porId(i.anuncioId));
      const autor = await autorDe(a.autorId);
      if (a.removidoEm || autor?.suspensoEm) throw naoEncontrado('Convite inválido ou já usado.');
      if (await temBloqueio(ctx.usuario.id, a.autorId)) throw proibido('Não é possível aceitar este convite.');
      return {
        instrumento: i.instrumento,
        nome: i.nome,
        anuncio: { id: a.id, titulo: a.titulo },
        autor: autor.nome,
        souAutor: ctx.usuario.id === a.autorId
      };
    },

    async aceitarConvite(ctx: ContextoSessao, token: unknown, aparecer: unknown) {
      const hash = sha256(String(token ?? ''));
      const [i] = await db.orm.select().from(integrantes).where(eq(integrantes.conviteHash, hash)).limit(1);
      if (!i || i.estado !== 'convidado') throw naoEncontrado('Convite inválido ou já usado.');
      const a = (await porId(i.anuncioId));
      const autor = await autorDe(a.autorId);
      if (a.removidoEm || autor?.suspensoEm) throw naoEncontrado('Convite inválido ou já usado.');
      if (a.autorId === ctx.usuario.id) throw recusar('Quem publicou não pode aceitar o próprio convite.');
      if (await temBloqueio(ctx.usuario.id, a.autorId)) throw proibido('Não é possível aceitar este convite.');
      return db.transacao(async tx => {
        const atualizados = await tx.update(integrantes)
          .set({ estado: 'aceito', usuarioId: ctx.usuario.id, aparecer: aparecer === true ? 1 : 0, conviteHash: null })
          .where(and(eq(integrantes.id, i.id), eq(integrantes.conviteHash, hash)))
          .returning({ id: integrantes.id });
        if (atualizados.length !== 1) throw naoEncontrado('Convite inválido ou já usado.');
        await tx.insert(avisos).values({
          usuarioId: a.autorId,
          tipo: 'convite',
          contatoId: null,
          anuncioId: a.id,
          deId: ctx.usuario.id,
          resumo: `aceitou o convite como ${i.instrumento}`,
          criadoEm: agora()
        });
        db.depois(() => notificar(a.autorId, {
          titulo: 'Convite de formação aceito',
          corpo: `${ctx.usuario.nome} aceitou aparecer como ${i.instrumento} em ${a.titulo}. Confirme o vínculo.`,
          url: `/meus-anuncios/${a.id}`
        }));
        return { anuncioId: a.id };
      });
    },

    async confirmarIntegrante(ctx: ContextoSessao, id: unknown, integranteId: unknown) {
      const a = await doAutor(ctx, id);
      const iid = validarId(integranteId);
      const r = await db.orm.update(integrantes)
        .set({ estado: 'vinculado' })
        .where(and(eq(integrantes.id, iid), eq(integrantes.anuncioId, a.id), eq(integrantes.estado, 'aceito')))
        .returning({ id: integrantes.id });
      if (!r.length) throw recusar('Só é possível confirmar quem aceitou o convite.');
    },

    async retirarVinculo(ctx: ContextoSessao, integranteId: unknown) {
      const iid = validarId(integranteId);
      const [i] = await db.orm.select().from(integrantes).where(eq(integrantes.id, iid)).limit(1);
      if (!i) throw naoEncontrado('Integrante não encontrado.');
      if (i.usuarioId !== ctx.usuario.id) await servicoBanda.exigir(ctx, i.anuncioId, 'gerir', { incluirRemovida: true });
      await db.orm.update(integrantes)
        .set({ estado: 'sem-conta', usuarioId: null, aparecer: 0, conviteHash: null })
        .where(eq(integrantes.id, i.id));
    },

    async definirAparecer(ctx: ContextoSessao, integranteId: unknown, aparecer: unknown) {
      const iid = validarId(integranteId);
      const r = await db.orm.update(integrantes)
        .set({ aparecer: aparecer === true ? 1 : 0 })
        .where(and(eq(integrantes.id, iid), eq(integrantes.usuarioId, ctx.usuario.id)))
        .returning({ id: integrantes.id });
      if (!r.length) throw naoEncontrado('Vínculo não encontrado.');
    },

    async meusVinculos(ctx: ContextoSessao): Promise<Vinculo[]> {
      const linhas = await db.orm.select({
        id: integrantes.id,
        anuncioId: integrantes.anuncioId,
        titulo: anuncios.titulo,
        instrumento: integrantes.instrumento,
        estado: integrantes.estado,
        aparecer: integrantes.aparecer
      })
        .from(integrantes)
        .innerJoin(anuncios, eq(anuncios.id, integrantes.anuncioId))
        .where(and(eq(integrantes.usuarioId, ctx.usuario.id), isNull(anuncios.removidoEm)))
        .orderBy(asc(integrantes.id));
      return linhas.map(i => ({
        id: i.id,
        anuncioId: i.anuncioId,
        titulo: i.titulo,
        instrumento: i.instrumento,
        estado: i.estado as EstadoIntegrante,
        aparecer: Boolean(i.aparecer)
      }));
    },

    async gerarConviteBanda(ctx: ContextoSessao, id: unknown): Promise<string> {
      const a = await doAutor(ctx, id);
      const token = crypto.randomBytes(24).toString('base64url');
      await db.orm.update(anuncios).set({ conviteBandaHash: sha256(token) }).where(eq(anuncios.id, a.id));
      return token;
    },

    async verConviteBanda(ctx: ContextoSessao, token: unknown): Promise<ConviteBandaDetalhe> {
      const hash = sha256(String(token ?? ''));
      const [a] = await db.orm.select().from(anuncios).where(eq(anuncios.conviteBandaHash, hash)).limit(1);
      if (!a || a.removidoEm) throw naoEncontrado('Link de convite da banda inválido ou desativado.');
      const autor = await autorDe(a.autorId);
      if (autor?.suspensoEm) throw naoEncontrado('Link de convite da banda inválido.');
      if (await temBloqueio(ctx.usuario.id, a.autorId)) throw proibido('Não é possível entrar nesta banda.');
      const [existente] = await db.orm.select({ id: integrantes.id }).from(integrantes)
        .where(and(eq(integrantes.anuncioId, a.id), eq(integrantes.usuarioId, ctx.usuario.id))).limit(1);
      return {
        anuncio: { id: a.id, titulo: a.titulo, estilos: json<string[]>(a.estilos) },
        autor: autor.nome,
        souAutor: ctx.usuario.id === a.autorId,
        jaIntegrante: Boolean(existente) || ctx.usuario.id === a.autorId
      };
    },

    async entrarComConviteBanda(ctx: ContextoSessao, token: unknown, entrada: unknown) {
      const d = validar(entrarBandaSchema, entrada);
      const hash = sha256(String(token ?? ''));
      const [a] = await db.orm.select().from(anuncios).where(eq(anuncios.conviteBandaHash, hash)).limit(1);
      if (!a || a.removidoEm) throw naoEncontrado('Link de convite da banda inválido ou desativado.');
      const autor = await autorDe(a.autorId);
      if (autor?.suspensoEm) throw naoEncontrado('Link de convite da banda inválido.');
      if (a.autorId === ctx.usuario.id) throw recusar('Você já é líder desta banda.');
      if (await temBloqueio(ctx.usuario.id, a.autorId)) throw proibido('Não é possível entrar nesta banda.');

      return db.transacao(async tx => {
        const atuais = await integrantesDe(a.id);
        if (atuais.some(i => i.usuarioId === ctx.usuario.id)) {
          throw recusar('Você já faz parte desta banda.');
        }
        exigir(atuais.length < 15, 'Esta banda já atingiu o limite de 15 integrantes.');
        await tx.insert(integrantes).values({
          anuncioId: a.id,
          instrumento: d.instrumento,
          nome: ctx.usuario.nome,
          usuarioId: ctx.usuario.id,
          estado: 'vinculado',
          papel: 'integrante',
          aparecer: 1,
          ordem: atuais.length
        });
        await tx.insert(avisos).values({
          usuarioId: a.autorId,
          tipo: 'convite',
          contatoId: null,
          anuncioId: a.id,
          deId: ctx.usuario.id,
          resumo: `entrou na banda como ${d.instrumento}`,
          criadoEm: agora()
        });
        db.depois(() => notificar(a.autorId, {
          titulo: `Novo integrante em ${a.titulo}`,
          corpo: `${ctx.usuario.nome} entrou na banda como ${d.instrumento}.`,
          url: `/meus-anuncios/${a.id}`
        }));
        return { anuncioId: a.id };
      });
    },

    async efetivarCandidato(ctx: ContextoSessao, id: unknown, contatoId: unknown) {
      const a = await doAutor(ctx, id);
      const cid = validarId(contatoId, 'Candidatura');
      const [c] = await db.orm.select().from(contatos)
        .where(and(eq(contatos.id, cid), eq(contatos.anuncioId, a.id))).limit(1);
      if (!c) throw naoEncontrado('Candidatura não encontrada nesta banda.');
      exigir(c.decisao === 'aprovado', 'Aprove o candidato antes de convidá-lo como integrante.');

      const [cand] = await db.orm.select({ id: usuarios.id, nome: usuarios.nome, instrumentos: usuarios.instrumentos })
        .from(usuarios).where(eq(usuarios.id, c.interessadoId)).limit(1);
      if (!cand) throw naoEncontrado('Candidato não encontrado.');

      const instsVaga = await db.orm.select({ instrumento: vagas.instrumento })
        .from(interesses).innerJoin(vagas, eq(vagas.id, interesses.vagaId))
        .where(and(eq(interesses.contatoId, c.id), eq(interesses.ativo, 1))).limit(1);
      const oferecidos = json<string[]>(c.instrumentosOferecidos);
      const perfilInsts = json<string[]>(cand.instrumentos);
      const instrumento = instsVaga[0]?.instrumento || oferecidos[0] || perfilInsts[0] || 'Outro';

      await db.transacao(async tx => {
        const atuais = await integrantesDe(a.id);
        if (atuais.some(i => i.usuarioId === cand.id)) {
          throw recusar('Este músico já faz parte da banda.');
        }
        exigir(atuais.length < 15, 'Formação: no máximo 15 integrantes.');
        await tx.insert(integrantes).values({
          anuncioId: a.id,
          instrumento,
          nome: cand.nome,
          usuarioId: cand.id,
          estado: 'vinculado',
          papel: 'integrante',
          aparecer: 1,
          ordem: atuais.length
        });
        await tx.insert(avisos).values({
          usuarioId: cand.id,
          tipo: 'convite',
          contatoId: c.id,
          anuncioId: a.id,
          deId: ctx.usuario.id,
          resumo: `adicionou você como integrante (${instrumento})`,
          criadoEm: agora()
        });
        db.depois(() => notificar(cand.id, {
          titulo: `Você entrou em ${a.titulo}!`,
          corpo: `${ctx.usuario.nome} adicionou você como integrante (${instrumento}). Agora você vê a agenda e os ensaios da banda.`,
          url: `/meus-anuncios/${a.id}`
        }));
      });
    },

    vinculadoVisivel: async (usuarioId: number) => {
      const linhas = await db.orm.select({ anuncio: anuncios })
        .from(integrantes)
        .innerJoin(anuncios, eq(anuncios.id, integrantes.anuncioId))
        .where(and(eq(integrantes.usuarioId, usuarioId), eq(integrantes.estado, 'vinculado'), eq(integrantes.aparecer, 1)));
      return algumVisivel(linhas.map(x => x.anuncio));
    },

    temAnuncioVisivel: async (usuarioId: number) =>
      algumVisivel(await db.orm.select().from(anuncios).where(eq(anuncios.autorId, usuarioId)))
  };
}

export type ServicoAnuncios = ReturnType<typeof criarAnuncios>;
