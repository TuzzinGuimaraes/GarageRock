// Contas e sessões (e-mail + senha com confirmação no cadastro).
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { eq, lt, sql } from 'drizzle-orm';
import { usuarios, sessoes, tentativas } from '../db/schema.ts';
import type { Banco } from '../db/index.ts';
import { recusar, proibido, ErroHttp, validar } from '../erros.ts';
import { cadastroSchema, entrarSchema } from '../../shared/schemas.ts';
import type { UsuarioPublico } from '../../shared/tipos.ts';

const scrypt = promisify(crypto.scrypt);
const DIA = 86_400_000;
export const DURACAO_SESSAO = 60 * DIA;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export interface UsuarioSessao {
  id: number;
  email: string;
  senhaHash: string | null;
  nome: string;
  instrumentos: string;
  papel: string;
  suspensoEm: number | null;
  temFoto: boolean;
  fotoAtualizadaEm: number;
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
  return {
    id: u.id,
    nome: u.nome,
    papel: u.papel === 'admin' ? 'admin' : 'usuario',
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
    suspensoEm: usuarios.suspensoEm,
    temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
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

  async function abrirSessao(usuarioId: number): Promise<string> {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = agora();
    await db.orm.insert(sessoes).values({
      tokenHash: sha256(token),
      usuarioId,
      restrita: 0,
      criadaEm: t,
      expiraEm: t + DURACAO_SESSAO
    });
    return token;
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
      if (!await conferirSenha(d.senha, u.senhaHash)) throw falha;
      if (u.suspensoEm) throw proibido('Esta conta está suspensa.');
      return { usuario: usuarioPublico(u), token: await abrirSessao(u.id) };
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

    async limitar(chave: string, max: number, janela = 15 * 60_000): Promise<void> {
      const t = agora();
      const limite = t - janela;
      const [r] = await db.orm.insert(tentativas)
        .values({ chave, inicio: t, n: 1 })
        .onConflictDoUpdate({
          target: tentativas.chave,
          set: {
            n: sql`CASE WHEN ${tentativas.inicio} < ${limite} THEN 1 ELSE ${tentativas.n} + 1 END`,
            inicio: sql`CASE WHEN ${tentativas.inicio} < ${limite} THEN ${t} ELSE ${tentativas.inicio} END`
          }
        })
        .returning({ n: tentativas.n });
      if (Math.random() < 0.01) await db.orm.delete(tentativas).where(lt(tentativas.inicio, limite));
      if (r.n > max) throw new ErroHttp(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.', 'limite');
    }
  };
}

export type ServicoContas = ReturnType<typeof criarContas>;
