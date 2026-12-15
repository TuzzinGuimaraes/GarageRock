// Perfil do músico e regra de visibilidade (sem diretório público).
import { eq, sql } from 'drizzle-orm';
import { usuarios } from '../db/schema.js';
import { parsearDisponibilidade } from './comum.js';
import type { Banco } from '../db/index.js';
import { exigirAdulto, type ContextoSessao } from './contas.js';
import type { ServicoAnuncios } from './anuncios.js';
import type { ServicoContatos } from './contatos.js';
import type { ServicoEstouDisponivel } from './estou-disponivel.js';
import { recusar, naoEncontrado, validar, validarId } from '../erros.js';
import { INTENCOES, NIVEIS, REGIOES } from '../../shared/catalogo.js';
import { alertaVagasSchema, editarPerfilSchema, intencaoSchema, localizacaoSchema } from '../../shared/schemas.js';
import type { PerfilMeu, PerfilPublico } from '../../shared/tipos.js';

const TAMANHO_MAX_FOTO = 300 * 1024;
const ASSINATURAS: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'
};

export function criarPerfis({
  db,
  agora = Date.now,
  anuncios,
  contatos,
  estouDisponivel
}: {
  db: Banco;
  agora?: () => number;
  anuncios: ServicoAnuncios;
  contatos: ServicoContatos;
  estouDisponivel: ServicoEstouDisponivel;
}) {
  const porId = async (id: number) => (await db.orm.select({
    id: usuarios.id,
    email: usuarios.email,
    nome: usuarios.nome,
    instrumentos: usuarios.instrumentos,
    descricao: usuarios.descricao,
    experiencia: usuarios.experiencia,
    referencias: usuarios.referencias,
    intencao: usuarios.intencao,
    regiao: usuarios.regiao,
    nivel: usuarios.nivel,
    alertaVagas: usuarios.alertaVagas,
    disponibilidade: usuarios.disponibilidade,
    suspensoEm: usuarios.suspensoEm,
    temFoto: sql<boolean>`${usuarios.foto} IS NOT NULL`,
    fotoAtualizadaEm: usuarios.fotoAtualizadaEm
  }).from(usuarios).where(eq(usuarios.id, id)).limit(1))[0];

  async function podeVer(ctx: ContextoSessao | null, alvoId: number): Promise<boolean> {
    const eu = ctx?.usuario?.id;
    if (!eu) return false;
    if (eu === alvoId) return true;
    const alvo = await porId(alvoId);
    if (!alvo || alvo.suspensoEm) return false;
    const b = await contatos.bloqueio(eu, alvoId);
    if (b && b.bloqueadorId === alvoId) return false;
    return await anuncios.temAnuncioVisivel(alvoId) || await contatos.relacionados(eu, alvoId) || await anuncios.vinculadoVisivel(alvoId)
      || await estouDisponivel.visivelParaLider(eu, alvoId);
  }

  const publico = (u: NonNullable<Awaited<ReturnType<typeof porId>>>): PerfilPublico => ({
    id: u.id,
    nome: u.nome,
    instrumentos: JSON.parse(u.instrumentos),
    descricao: u.descricao,
    experiencia: u.experiencia,
    disponibilidade: parsearDisponibilidade(u.disponibilidade),
    referencias: JSON.parse(u.referencias),
    temFoto: Boolean(u.temFoto),
    fotoVersao: u.fotoAtualizadaEm || 0
  });

  return {
    podeVer,

    async meu(ctx: ContextoSessao): Promise<PerfilMeu> {
      const u = (await porId(ctx.usuario.id));
      return { ...publico(u), email: u.email, intencao: INTENCOES.find(i => i === u.intencao) ?? null,
        regiao: REGIOES.find(r => r === u.regiao) ?? null,
        nivel: NIVEIS.find(n => n === u.nivel) ?? null,
        alertaVagas: Boolean(u.alertaVagas)
      };
    },

    async ver(ctx: ContextoSessao, id: unknown): Promise<PerfilPublico> {
      const alvoId = validarId(id, 'Perfil');
      if (alvoId !== ctx.usuario.id) exigirAdulto(ctx);
      if (!await podeVer(ctx, alvoId)) throw naoEncontrado('Perfil indisponível.');
      const b = await contatos.bloqueio(ctx.usuario.id, alvoId);
      const u = (await porId(alvoId));
      return { ...publico(u), souEu: alvoId === ctx.usuario.id, bloqueado: Boolean(b && b.bloqueadorId === ctx.usuario.id) };
    },

    async editar(ctx: ContextoSessao, entrada: unknown) {
      const d = validar(editarPerfilSchema, entrada);
      await db.orm.update(usuarios).set({
        nome: d.nome,
        instrumentos: JSON.stringify(d.instrumentos),
        descricao: d.descricao,
        experiencia: d.experiencia,
        disponibilidade: JSON.stringify(d.disponibilidade),
        referencias: JSON.stringify(d.referencias)
      }).where(eq(usuarios.id, ctx.usuario.id));
    },

    async definirIntencao(ctx: ContextoSessao, entrada: unknown) {
      const { intencao } = validar(intencaoSchema, entrada);
      await db.orm.update(usuarios).set({ intencao }).where(eq(usuarios.id, ctx.usuario.id));
      return { intencao };
    },

    async definirLocalizacao(ctx: ContextoSessao, entrada: unknown) {
      const d = validar(localizacaoSchema, entrada);
      const mudancas: { regiao?: string | null; nivel?: string | null; alertaVagas?: number } = {};
      if (d.regiao !== undefined) mudancas.regiao = d.regiao;
      if (d.nivel !== undefined) mudancas.nivel = d.nivel;
      // O alerta de vagas depende de Região e Nível: apagar um dos dois desliga o alerta.
      if (d.regiao === null || d.nivel === null) mudancas.alertaVagas = 0;
      if (Object.keys(mudancas).length) await db.orm.update(usuarios).set(mudancas).where(eq(usuarios.id, ctx.usuario.id));
      const [u] = await db.orm.select({ regiao: usuarios.regiao, nivel: usuarios.nivel, alertaVagas: usuarios.alertaVagas })
        .from(usuarios).where(eq(usuarios.id, ctx.usuario.id)).limit(1);
      return { regiao: REGIOES.find(r => r === u.regiao) ?? null, nivel: NIVEIS.find(n => n === u.nivel) ?? null, alertaVagas: Boolean(u.alertaVagas) };
    },

    /** "Avise-me de vagas": ligar exige Região, Nível e pelo menos um instrumento no perfil. */
    async definirAlertaVagas(ctx: ContextoSessao, entrada: unknown) {
      const { ligado } = validar(alertaVagasSchema, entrada);
      if (ligado) {
        exigirAdulto(ctx);
        const u = await porId(ctx.usuario.id);
        const completo = REGIOES.some(r => r === u.regiao) && NIVEIS.some(n => n === u.nivel) && JSON.parse(u.instrumentos).length > 0;
        if (!completo) throw recusar('Para receber alertas de vaga, informe sua Região, seu Nível e pelo menos um instrumento no perfil.', 'perfil_incompleto');
      }
      await db.orm.update(usuarios).set({ alertaVagas: ligado ? 1 : 0 }).where(eq(usuarios.id, ctx.usuario.id));
      return { alertaVagas: ligado };
    },

    async definirFoto(ctx: ContextoSessao, dataUrl: unknown) {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''));
      if (!m) throw recusar('Envie uma foto em JPEG, PNG ou WebP.');
      const bytes = Buffer.from(m[2], 'base64');
      if (bytes.length > TAMANHO_MAX_FOTO) throw recusar('A foto precisa ter no máximo 300 KB.');
      if (!ASSINATURAS[m[1]](bytes)) throw recusar('O arquivo não parece ser uma imagem válida.');
      await db.orm.update(usuarios)
        .set({ foto: bytes, fotoTipo: m[1], fotoAtualizadaEm: agora() })
        .where(eq(usuarios.id, ctx.usuario.id));
    },

    async removerFoto(ctx: ContextoSessao) {
      await db.orm.update(usuarios)
        .set({ foto: null, fotoTipo: null, fotoAtualizadaEm: 0 })
        .where(eq(usuarios.id, ctx.usuario.id));
    },

    async foto(ctx: ContextoSessao, id: unknown) {
      const alvoId = validarId(id, 'Perfil');
      if (alvoId !== ctx.usuario.id) exigirAdulto(ctx);
      if (!await podeVer(ctx, alvoId)) throw naoEncontrado('Foto indisponível.');
      const [u] = await db.orm.select({ foto: usuarios.foto, fotoTipo: usuarios.fotoTipo })
        .from(usuarios).where(eq(usuarios.id, alvoId)).limit(1);
      if (!u?.foto) throw naoEncontrado('Sem foto.');
      return { bytes: Buffer.from(u.foto), tipo: u.fotoTipo || 'image/jpeg' };
    }
  };
}

export type ServicoPerfis = ReturnType<typeof criarPerfis>;
