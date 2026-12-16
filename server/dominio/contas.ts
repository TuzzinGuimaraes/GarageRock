// Contas e sessões (e-mail + senha com confirmação no cadastro).
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { and, eq, gt, isNotNull, ne, sql } from 'drizzle-orm';
import { usuarios, sessoes } from '../db/schema.js';
import { parsearDisponibilidade } from './comum.js';
import type { Banco } from '../db/index.js';
import { recusar, proibido, naoEncontrado, ErroHttp, validar } from '../erros.js';
import { INTENCOES, NIVEIS, REGIOES } from '../../shared/catalogo.js';
import { cadastroSchema, entrarSchema, novaSenhaSchema } from '../../shared/schemas.js';
import type { FaixaEtaria, UsuarioPublico } from '../../shared/tipos.js';

const scrypt = promisify(crypto.scrypt);
const DIA = 86_400_000;
export const DURACAO_SESSAO = 60 * DIA;
export const VALIDADE_SENHA_TEMPORARIA = 30 * 60_000;
export const VALIDADE_SENHA_PRIMEIRO_ACESSO = 7 * DIA;
// Sem 0/O, 1/I/L: a Senha temporária é lida em voz alta ou digitada de um papel.
const ALFABETO_TEMPORARIA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const normalizarTemporaria = (s: string) => s.replace(/[\s-]/g, '').toUpperCase();
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export interface UsuarioSessao {
  id: number;
  email: string;
  senhaHash: string | null;
  nome: string;
  instrumentos: string;
  papel: string;
  faixaEtaria: string;
  ehGestorEscola: boolean;
  intencao: string | null;
  regiao: string | null;
  nivel: string | null;
  alertaVagas: number;
  disponibilidade: string;
  suspensoEm: number | null;
  temFoto: boolean;
  fotoAtualizadaEm: number;
}

export function exigirAdulto(ctx: ContextoSessao | null): void {
  if (ctx?.usuario.faixaEtaria === 'menor') {
    throw new ErroHttp(
      403,
      'Esta área é exclusiva para contas de adultos (18+). Use suas Bandas e Salas da escola.',
      'conta-juvenil-restrita'
    );
  }
}

export async function gerarCredencialTemporaria(): Promise<{ senha: string; hash: string }> {
  const grupos = Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => ALFABETO_TEMPORARIA[crypto.randomInt(ALFABETO_TEMPORARIA.length)]).join(''));
  const senha = grupos.join('-');
  const hash = await hashSenha(normalizarTemporaria(senha));
  return { senha, hash };
}

export interface ContextoSessao {
  sessao: typeof sessoes.$inferSelect;
  usuario: UsuarioSessao;
}

export async function hashSenha(senha: string): Promise<string> {
  const sal = crypto.randomBytes(16);
  const hash = (await scrypt(senha, sal, 64)) as Buffer;
  return `scrypt$${sal.toString('base64')}$${hash.toString('base64')}`;
}

export async function conferirSenha(senha: string, guardado: string | null): Promise<boolean> {
  if (!guardado || typeof senha !== 'string') return false;
  const [alg, sal, hash] = guardado.split('$');
  if (alg !== 'scrypt') return false;
  const esperado = Buffer.from(hash, 'base64');
  const calculado = (await scrypt(senha, Buffer.from(sal, 'base64'), esperado.length)) as Buffer;
  return crypto.timingSafeEqual(esperado, calculado);
}

export function usuarioPublico(u: UsuarioSessao): UsuarioPublico {
  const faixaEtaria: FaixaEtaria = u.faixaEtaria === 'menor' ? 'menor' : 'adulto';
  return {
    id: u.id,
    nome: u.nome,
    papel: u.papel === 'admin' ? 'admin' : 'usuario',
    faixaEtaria,
    ehGestorEscola: Boolean(u.ehGestorEscola),
    intencao: INTENCOES.find(i => i === u.intencao) ?? null,
    regiao: REGIOES.find(r => r === u.regiao) ?? null,
    nivel: NIVEIS.find(n => n === u.nivel) ?? null,
    alertaVagas: Boolean(u.alertaVagas),
    disponibilidade: parsearDisponibilidade(u.disponibilidade),
    instrumentos: JSON.parse(u.instrumentos),
    temFoto: Boolean(u.temFoto),
    fotoVersao: u.fotoAtualizadaEm || 0
  };
}

export function criarContas({ db, agora }: { db: Banco; agora: () => number }) {
  const selecao = {
    id: usuarios.id,
    email: usuarios.email,
    senhaHash: usuarios.senhaHash,
    nome: usuarios.nome,
    instrumentos: usuarios.instrumentos,
    papel: usuarios.papel,
    faixaEtaria: usuarios.faixaEtaria,
    ehGestorEscola: sql<boolean>`EXISTS (
      SELECT 1 FROM escola_vinculos ev
      INNER JOIN escolas e ON e.id = ev.escola_id
      WHERE ev.usuario_id = usuarios.id
        AND ev.papel = 'gestor'
        AND ev.removido_em IS NULL
        AND e.ativa = 1
    )`.as('eh_gestor_escola'),
    intencao: usuarios.intencao,
    regiao: usuarios.regiao,
    nivel: usuarios.nivel,
    alertaVagas: usuarios.alertaVagas,
    disponibilidade: usuarios.disponibilidade,
    suspensoEm: usuarios.suspensoEm,
    temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`.as('tem_foto'),
    fotoAtualizadaEm: usuarios.fotoAtualizadaEm
  };

  const porEmail = async (email: string): Promise<UsuarioSessao | undefined> => {
    const [u] = await db.orm.select(selecao).from(usuarios).where(eq(usuarios.email, email)).limit(1);
    return u;
  };
  const porId = async (id: number): Promise<UsuarioSessao | undefined> => {
    const [u] = await db.orm.select(selecao).from(usuarios).where(eq(usuarios.id, id)).limit(1);
    return u;
  };

  async function abrirSessao(usuarioId: number, restrita = false): Promise<string> {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = agora();
    await db.orm.insert(sessoes).values({
      tokenHash: sha256(token),
      usuarioId,
      restrita: restrita ? 1 : 0,
      criadaEm: t,
      expiraEm: t + DURACAO_SESSAO
    });
    return token;
  }

  // Confere e consome numa só instrução: duas entradas simultâneas não usam a mesma senha duas vezes.
  async function consumirTemporaria(usuarioId: number, informada: string): Promise<boolean> {
    const [t] = await db.orm.select({ hash: usuarios.senhaTempHash, expira: usuarios.senhaTempExpira })
      .from(usuarios).where(eq(usuarios.id, usuarioId)).limit(1);
    if (!t?.hash || !t.expira || t.expira <= agora()) return false;
    if (!await conferirSenha(normalizarTemporaria(informada), t.hash)) return false;
    const usadas = await db.orm.update(usuarios)
      .set({ senhaTempHash: null, senhaTempExpira: null })
      .where(and(eq(usuarios.id, usuarioId), eq(usuarios.senhaTempHash, t.hash), isNotNull(usuarios.senhaTempExpira), gt(usuarios.senhaTempExpira, agora())))
      .returning({ id: usuarios.id });
    return usadas.length === 1;
  }

  return {
    porId,

    async cadastrar(dados: unknown) {
      const d = validar(cadastroSchema, dados);
      const emUso = new ErroHttp(409, 'Já existe uma conta com esse e-mail. Tente entrar.', 'email-em-uso');
      if (await porEmail(d.email)) throw emUso;
      const senhaHash = await hashSenha(d.senha);
      const t = agora();
      return db.transacao(async tx => {
        const inseridos = await tx.insert(usuarios).values({
          email: d.email,
          senhaHash,
          nome: d.nome,
          instrumentos: JSON.stringify(d.instrumentos),
          maiorIdadeEm: t,
          criadoEm: t
        }).onConflictDoNothing({ target: usuarios.email }).returning({ id: usuarios.id });
        if (!inseridos.length) throw emUso;
        const id = inseridos[0].id;
        const u = (await porId(id))!;
        return { usuario: usuarioPublico(u), token: await abrirSessao(id) };
      });
    },

    async entrar(dados: unknown) {
      const d = validar(entrarSchema, dados);
      const u = await porEmail(d.email);
      const falha = recusar('E-mail ou senha não conferem.', 'credenciais');
      if (!u) { await hashSenha('x'); throw falha; }
      if (!await conferirSenha(d.senha, u.senhaHash)) {
        if (u.suspensoEm || !await consumirTemporaria(u.id, d.senha)) throw falha;
        return { usuario: usuarioPublico(u), token: await abrirSessao(u.id, true), trocaDeSenhaObrigatoria: true };
      }
      if (u.suspensoEm) throw proibido('Esta conta está suspensa.');
      return { usuario: usuarioPublico(u), token: await abrirSessao(u.id), trocaDeSenhaObrigatoria: false };
    },

    async gerarSenhaTemporariaPorId(usuarioId: number): Promise<string> {
      const u = await porId(usuarioId);
      if (!u) throw naoEncontrado('Conta não encontrada.');
      if (u.suspensoEm) throw proibido('Esta conta está suspensa.');
      const { senha, hash } = await gerarCredencialTemporaria();
      await db.transacao(async tx => {
        await tx.update(usuarios)
          .set({ senhaTempHash: hash, senhaTempExpira: agora() + VALIDADE_SENHA_TEMPORARIA })
          .where(eq(usuarios.id, u.id));
        await tx.delete(sessoes).where(eq(sessoes.usuarioId, u.id)); // assinaturas de push saem em cascata
      });
      return senha;
    },

    // Chamada pelo comando do Admin. Devolve a senha uma única vez; o banco guarda só o hash.
    async gerarSenhaTemporaria(email: string): Promise<string> {
      const u = await porEmail(email.trim().toLowerCase());
      if (!u) throw naoEncontrado('Conta não encontrada.');
      return this.gerarSenhaTemporariaPorId(u.id);
    },

    async definirSenhaNova(ctx: ContextoSessao, dados: unknown): Promise<UsuarioPublico> {
      const d = validar(novaSenhaSchema, dados);
      if (!ctx.sessao.restrita) throw proibido('A senha nova só é definida depois de entrar com uma Senha temporária.');
      const senhaHash = await hashSenha(d.senha);
      await db.transacao(async tx => {
        await tx.update(usuarios)
          .set({ senhaHash, senhaTempHash: null, senhaTempExpira: null })
          .where(eq(usuarios.id, ctx.usuario.id));
        await tx.update(sessoes).set({ restrita: 0 }).where(eq(sessoes.id, ctx.sessao.id));
      });
      return usuarioPublico(ctx.usuario);
    },

    async sessao(token: string | null): Promise<ContextoSessao | null> {
      if (!token) return null;
      const [s] = await db.orm.select().from(sessoes).where(eq(sessoes.tokenHash, sha256(token))).limit(1);
      if (!s) return null;
      if (s.expiraEm <= agora()) {
        await db.orm.delete(sessoes).where(eq(sessoes.id, s.id));
        return null;
      }
      const u = await porId(s.usuarioId);
      if (!u || u.suspensoEm) return null;
      return { sessao: s, usuario: u };
    },

    async sair(token: string | null): Promise<void> {
      if (token) await db.orm.delete(sessoes).where(eq(sessoes.tokenHash, sha256(token)));
    },

    async revogarSessoes(usuarioId: number): Promise<void> {
      await db.orm.delete(sessoes).where(eq(sessoes.usuarioId, usuarioId));
    },

    async contarOutrasSessoes(ctx: ContextoSessao): Promise<number> {
      const [r] = await db.orm
        .select({ n: sql<number>`count(*)::int` })
        .from(sessoes)
        .where(and(
          eq(sessoes.usuarioId, ctx.usuario.id),
          ne(sessoes.id, ctx.sessao.id),
          gt(sessoes.expiraEm, agora())
        ));
      return r?.n ?? 0;
    },

    async encerrarOutrasSessoes(ctx: ContextoSessao): Promise<number> {
      const t = agora();
      const removidas = await db.orm
        .delete(sessoes)
        .where(and(
          eq(sessoes.usuarioId, ctx.usuario.id),
          ne(sessoes.id, ctx.sessao.id)
        ))
        .returning({ expiraEm: sessoes.expiraEm });
      return removidas.filter(s => s.expiraEm > t).length;
    }
  };
}

export type ServicoContas = ReturnType<typeof criarContas>;
