// Contas, sessões e recuperação manual de acesso.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { recusar, proibido, ErroHttp } from '../erros.js';
import * as v from './validar.js';

const scrypt = promisify(crypto.scrypt);
const DIA = 86_400_000;
export const DURACAO_SESSAO = 60 * DIA;
export const DURACAO_SENHA_TEMPORARIA = 30 * 60_000;
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O, 1/I

function aleatorio(tamanho) {
  const bytes = crypto.randomBytes(tamanho);
  return Array.from(bytes, b => ALFABETO[b % ALFABETO.length]).join('');
}
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const normalizarCodigo = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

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
export function gerarCodigoRecuperacao() {
  return aleatorio(16).match(/.{4}/g).join('-');
}
const hashCodigo = c => sha256('codigo:' + normalizarCodigo(c));

export function usuarioPublico(u) {
  return { id: u.id, nome: u.nome, papel: u.papel, instrumentos: JSON.parse(u.instrumentos), temFoto: Boolean(u.tem_foto ?? u.foto) };
}

const COLUNAS = 'id, email, senha_hash, nome, instrumentos, papel, suspenso_em, codigo_hash, senha_temp_hash, senha_temp_expira, foto IS NOT NULL AS tem_foto';

export function criarContas({ db, agora }) {
  const porEmail = email => db.um(`SELECT ${COLUNAS} FROM usuarios WHERE email = ?`, email);
  const porId = id => db.um(`SELECT ${COLUNAS} FROM usuarios WHERE id = ?`, id);

  async function abrirSessao(usuarioId, { restrita = false } = {}) {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = agora();
    await db.executar('INSERT INTO sessoes (token_hash, usuario_id, restrita, criada_em, expira_em) VALUES (?, ?, ?, ?, ?)',
      sha256(token), usuarioId, restrita ? 1 : 0, t, t + (restrita ? DURACAO_SENHA_TEMPORARIA : DURACAO_SESSAO));
    return token;
  }

  return {
    porId,

    async cadastrar(dados) {
      const email = v.email(dados.email);
      if (String(dados.email2 ?? '').trim().toLowerCase() !== email) throw recusar('Os dois e-mails precisam ser iguais.');
      const senha = v.senha(dados.senha);
      const nome = v.texto(dados.nome, 'Nome de exibição', { min: 2, max: 40 });
      const instrumentos = v.instrumentos(dados.instrumentos, { min: 1, max: 10 });
      if (dados.maiorIdade !== true) throw recusar('Para criar a conta, declare que tem 18 anos ou mais.');
      const emUso = new ErroHttp(409, 'Já existe uma conta com esse e-mail. Entre ou use Perdi o acesso.', 'email-em-uso');
      if (await porEmail(email)) throw emUso;
      const codigo = gerarCodigoRecuperacao();
      const senhaHash = await hashSenha(senha);
      const t = agora();
      return db.transacao(async () => {
        const r = await db.executar(`INSERT INTO usuarios (email, senha_hash, nome, instrumentos, maior_idade_em, codigo_hash, criado_em)
          VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING id`, email, senhaHash, nome, JSON.stringify(instrumentos), t, hashCodigo(codigo), t);
        if (!r.linhas.length) throw emUso; // cadastro simultâneo com o mesmo e-mail
        const id = r.linhas[0].id;
        return { usuario: usuarioPublico(await porId(id)), codigo, token: await abrirSessao(id) };
      });
    },

    async entrar(dados) {
      const email = String(dados.email ?? '').trim().toLowerCase();
      const senha = String(dados.senha ?? '');
      const u = await porEmail(email);
      const falha = recusar('E-mail ou senha não conferem.', 'credenciais');
      if (!u) { await hashSenha('x'); throw falha; } // tempo parecido com uma conta existente
      if (u.senha_temp_hash && u.senha_temp_expira > agora() && await conferirSenha(normalizarCodigo(senha), u.senha_temp_hash)) {
        if (u.suspenso_em) throw proibido('Esta conta está suspensa.');
        // Uso único: consome a senha temporária de forma atômica (duas tentativas simultâneas não abrem duas sessões).
        const consumo = await db.executar('UPDATE usuarios SET senha_temp_hash = NULL, senha_temp_expira = NULL WHERE id = ? AND senha_temp_hash = ?', u.id, u.senha_temp_hash);
        if (consumo.alteradas !== 1) throw falha;
        return { usuario: usuarioPublico(u), token: await abrirSessao(u.id, { restrita: true }), restrita: true };
      }
      if (!await conferirSenha(senha, u.senha_hash)) throw falha;
      if (u.suspenso_em) throw proibido('Esta conta está suspensa.');
      return { usuario: usuarioPublico(u), token: await abrirSessao(u.id), restrita: false };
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

    async definirNovaSenha(ctx, novaSenha) {
      if (!ctx.sessao.restrita) throw recusar('Use Conta › Trocar senha.');
      const hash = await hashSenha(v.senha(novaSenha, 'A nova senha'));
      const codigo = gerarCodigoRecuperacao();
      await db.transacao(async () => {
        await db.executar('UPDATE usuarios SET senha_hash = ?, codigo_hash = ? WHERE id = ?', hash, hashCodigo(codigo), ctx.usuario.id);
        await db.executar('UPDATE sessoes SET restrita = 0, expira_em = ? WHERE id = ?', agora() + DURACAO_SESSAO, ctx.sessao.id);
      });
      return codigo;
    },

    async trocarSenha(ctx, atual, nova) {
      if (!await conferirSenha(String(atual ?? ''), ctx.usuario.senha_hash)) throw recusar('A senha atual não confere.');
      const hash = await hashSenha(v.senha(nova, 'A nova senha'));
      await db.transacao(async () => {
        await db.executar('UPDATE usuarios SET senha_hash = ? WHERE id = ?', hash, ctx.usuario.id);
        await db.executar('DELETE FROM sessoes WHERE usuario_id = ? AND id <> ?', ctx.usuario.id, ctx.sessao.id);
      });
    },

    async novoCodigo(ctx, senhaAtual) {
      if (!await conferirSenha(String(senhaAtual ?? ''), ctx.usuario.senha_hash)) throw recusar('A senha atual não confere.');
      const codigo = gerarCodigoRecuperacao();
      await db.executar('UPDATE usuarios SET codigo_hash = ? WHERE id = ?', hashCodigo(codigo), ctx.usuario.id);
      return codigo;
    },

    // Operada só pelo responsável (admin). Valida e-mail + código apresentados pela pessoa.
    // O código continua valendo até a nova senha ser definida (aí é trocado por outro): se a senha
    // temporária expirar sem uso, a pessoa pode pedir outra com o mesmo código.
    async recuperacaoManual(emailInformado, codigo) {
      const u = await porEmail(String(emailInformado ?? '').trim().toLowerCase());
      if (!u || !u.codigo_hash || !crypto.timingSafeEqual(Buffer.from(u.codigo_hash), Buffer.from(hashCodigo(codigo)))) {
        throw recusar('E-mail ou código de recuperação não conferem. Sem o código, não há redefinição.');
      }
      if (u.suspenso_em) throw recusar('Esta conta está suspensa.');
      const senhaTemporaria = aleatorio(12).match(/.{4}/g).join('-');
      const expiraEm = agora() + DURACAO_SENHA_TEMPORARIA;
      const hash = await hashSenha(normalizarCodigo(senhaTemporaria));
      await db.transacao(async () => {
        await db.executar('UPDATE usuarios SET senha_hash = NULL, senha_temp_hash = ?, senha_temp_expira = ? WHERE id = ?', hash, expiraEm, u.id);
        await db.executar('DELETE FROM sessoes WHERE usuario_id = ?', u.id);
      });
      return { senhaTemporaria, expiraEm, nome: u.nome };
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
