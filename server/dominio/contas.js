// Contas e sessões (e-mail + senha, sem recuperação por código).
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { recusar, proibido, ErroHttp } from '../erros.js';
import * as v from './validar.js';

const scrypt = promisify(crypto.scrypt);
const DIA = 86_400_000;
export const DURACAO_SESSAO = 60 * DIA;
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

export async function hashSenha(senha) {
  const sal = crypto.randomBytes(16);
  const hash = await scrypt(senha, sal, 64);
  return `scrypt$${sal.toString('base64')}$${hash.toString('base64')}`;
}
export async function conferirSenha(senha, guardado) {
  if (!guardado || typeof senha !== 'string') return false;
  const [alg, sal, hash] = guardado.split('$');
  if (alg !== 'scrypt') return false;
  const esperado = Buffer.from(hash, 'base64');
  const calculado = await scrypt(senha, Buffer.from(sal, 'base64'), esperado.length);
  return crypto.timingSafeEqual(esperado, calculado);
}

export function usuarioPublico(u) {
  return {
    id: u.id,
    nome: u.nome,
    papel: u.papel,
    instrumentos: JSON.parse(u.instrumentos),
    temFoto: Boolean(u.tem_foto ?? u.foto),
    fotoVersao: u.foto_atualizada_em || 0
  };
}

const COLUNAS = 'id, email, senha_hash, nome, instrumentos, papel, suspenso_em, foto IS NOT NULL AS tem_foto, foto_atualizada_em';

export function criarContas({ db, agora }) {
  const porEmail = email => db.um(`SELECT ${COLUNAS} FROM usuarios WHERE email = ?`, email);
  const porId = id => db.um(`SELECT ${COLUNAS} FROM usuarios WHERE id = ?`, id);

  async function abrirSessao(usuarioId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = agora();
    await db.executar('INSERT INTO sessoes (token_hash, usuario_id, restrita, criada_em, expira_em) VALUES (?, ?, 0, ?, ?)',
      sha256(token), usuarioId, t, t + DURACAO_SESSAO);
    return token;
  }

  return {
    porId,

    async cadastrar(dados) {
      const email = v.email(dados.email);
      if (String(dados.email2 ?? '').trim().toLowerCase() !== email) throw recusar('Os dois e-mails precisam ser iguais.');
      const senha = v.senha(dados.senha);
      if (String(dados.senha2 ?? '') !== senha) throw recusar('As duas senhas precisam ser iguais.');
      const nome = v.texto(dados.nome, 'Nome de exibição', { min: 2, max: 40 });
      const instrumentos = v.instrumentos(dados.instrumentos, { min: 1, max: 10 });
      if (dados.maiorIdade !== true) throw recusar('Para criar a conta, declare que tem 18 anos ou mais.');
      const emUso = new ErroHttp(409, 'Já existe uma conta com esse e-mail. Tente entrar.', 'email-em-uso');
      if (await porEmail(email)) throw emUso;
      const senhaHash = await hashSenha(senha);
      const t = agora();
      return db.transacao(async () => {
        const r = await db.executar(`INSERT INTO usuarios (email, senha_hash, nome, instrumentos, maior_idade_em, criado_em)
          VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING id`, email, senhaHash, nome, JSON.stringify(instrumentos), t, t);
        if (!r.linhas.length) throw emUso; // cadastro simultâneo com o mesmo e-mail
        const id = r.linhas[0].id;
        return { usuario: usuarioPublico(await porId(id)), token: await abrirSessao(id) };
      });
    },

    async entrar(dados) {
      const email = String(dados.email ?? '').trim().toLowerCase();
      const senha = String(dados.senha ?? '');
      const u = await porEmail(email);
      const falha = recusar('E-mail ou senha não conferem.', 'credenciais');
      if (!u) { await hashSenha('x'); throw falha; } // tempo parecido com uma conta existente
      if (!await conferirSenha(senha, u.senha_hash)) throw falha;
      if (u.suspenso_em) throw proibido('Esta conta está suspensa.');
      return { usuario: usuarioPublico(u), token: await abrirSessao(u.id) };
    },

    async sessao(token) {
      if (!token) return null;
      const s = await db.um('SELECT * FROM sessoes WHERE token_hash = ?', sha256(token));
      if (!s) return null;
      if (s.expira_em <= agora()) { await db.executar('DELETE FROM sessoes WHERE id = ?', s.id); return null; }
      const u = await porId(s.usuario_id);
      if (!u || u.suspenso_em) return null;
      return { sessao: s, usuario: u };
    },

    async sair(token) {
      if (token) await db.executar('DELETE FROM sessoes WHERE token_hash = ?', sha256(token));
    },

    revogarSessoes: usuarioId => db.executar('DELETE FROM sessoes WHERE usuario_id = ?', usuarioId),

    // Limite de tentativas guardado no banco, para valer entre instâncias serverless.
    async limitar(chave, max, janela = 15 * 60_000) {
      const t = agora();
      const r = await db.um(`INSERT INTO tentativas (chave, inicio, n) VALUES (?, ?, 1)
        ON CONFLICT (chave) DO UPDATE SET
          n = CASE WHEN tentativas.inicio < ? THEN 1 ELSE tentativas.n + 1 END,
          inicio = CASE WHEN tentativas.inicio < ? THEN excluded.inicio ELSE tentativas.inicio END
        RETURNING n`, chave, t, t - janela, t - janela);
      if (Math.random() < 0.01) await db.executar('DELETE FROM tentativas WHERE inicio < ?', t - janela);
      if (r.n > max) throw new ErroHttp(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.', 'limite');
    }
  };
}
