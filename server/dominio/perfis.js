// Perfil do músico e a regra de quem pode vê-lo (sem diretório público).
import { recusar, naoEncontrado } from '../erros.js';
import * as v from './validar.js';

const TAMANHO_MAX_FOTO = 300 * 1024;
const ASSINATURAS = {
  'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'
};
const COLUNAS = 'id, email, nome, instrumentos, descricao, experiencia, referencias, suspenso_em, foto IS NOT NULL AS tem_foto, foto_atualizada_em';

export function criarPerfis({ db, agora = Date.now, anuncios, contatos }) {
  const porId = id => db.um(`SELECT ${COLUNAS} FROM usuarios WHERE id = ?`, id);

  // Quem pode ver: a própria pessoa; qualquer conta, se ela publicou um anúncio no mural ou aparece
  // vinculada a um; e as duas pontas de uma candidatura (anunciante e candidato).
  async function podeVer(ctx, alvoId) {
    const eu = ctx?.usuario?.id;
    if (!eu) return false;
    if (eu === alvoId) return true;
    const alvo = await porId(alvoId);
    if (!alvo || alvo.suspenso_em) return false;
    const b = await contatos.bloqueio(eu, alvoId);
    if (b && b.bloqueador_id === alvoId) return false;
    return await anuncios.temAnuncioVisivel(alvoId) || await contatos.relacionados(eu, alvoId) || await anuncios.vinculadoVisivel(alvoId);
  }

  const publico = u => ({
    id: u.id, nome: u.nome, instrumentos: JSON.parse(u.instrumentos), descricao: u.descricao,
    experiencia: u.experiencia, referencias: JSON.parse(u.referencias), temFoto: Boolean(u.tem_foto),
    fotoVersao: u.foto_atualizada_em || 0
  });

  return {
    podeVer,

    async meu(ctx) {
      const u = await porId(ctx.usuario.id);
      return { ...publico(u), email: u.email };
    },

    async ver(ctx, id) {
      const alvoId = v.id(id, 'Perfil');
      if (!await podeVer(ctx, alvoId)) throw naoEncontrado('Perfil indisponível.');
      const b = await contatos.bloqueio(ctx.usuario.id, alvoId);
      return { ...publico(await porId(alvoId)), souEu: alvoId === ctx.usuario.id, bloqueado: Boolean(b && b.bloqueador_id === ctx.usuario.id) };
    },

    async editar(ctx, d) {
      const nome = v.texto(d?.nome, 'Nome de exibição', { min: 2, max: 40 });
      const instrumentos = v.instrumentos(d?.instrumentos, { min: 1, max: 10 });
      const descricao = v.texto(d?.descricao, 'Descrição', { max: 600 });
      const experiencia = v.texto(d?.experiencia, 'Experiência', { max: 600 });
      const referencias = v.referencias(d?.referencias);
      await db.executar('UPDATE usuarios SET nome = ?, instrumentos = ?, descricao = ?, experiencia = ?, referencias = ? WHERE id = ?',
        nome, JSON.stringify(instrumentos), descricao, experiencia, JSON.stringify(referencias), ctx.usuario.id);
    },

    async definirFoto(ctx, dataUrl) {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ''));
      if (!m) throw recusar('Envie uma foto em JPEG, PNG ou WebP.');
      const bytes = Buffer.from(m[2], 'base64');
      if (bytes.length > TAMANHO_MAX_FOTO) throw recusar('A foto precisa ter no máximo 300 KB.');
      if (!ASSINATURAS[m[1]](bytes)) throw recusar('O arquivo não parece ser uma imagem válida.');
      await db.executar('UPDATE usuarios SET foto = ?, foto_tipo = ?, foto_atualizada_em = ? WHERE id = ?', bytes, m[1], agora(), ctx.usuario.id);
    },

    removerFoto: ctx => db.executar('UPDATE usuarios SET foto = NULL, foto_tipo = NULL, foto_atualizada_em = 0 WHERE id = ?', ctx.usuario.id),

    async foto(ctx, id) {
      const alvoId = v.id(id, 'Perfil');
      if (!await podeVer(ctx, alvoId)) throw naoEncontrado('Foto indisponível.');
      const u = await db.um('SELECT foto, foto_tipo FROM usuarios WHERE id = ?', alvoId);
      if (!u.foto) throw naoEncontrado('Sem foto.');
      return { bytes: Buffer.from(u.foto), tipo: u.foto_tipo };
    }
  };
}
