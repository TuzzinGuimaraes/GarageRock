// Anúncios, vagas, formação/convites e o mural público.
// Visibilidade, abertura de vagas, interesse e conversa são estados separados:
// mudar um não apaga nem reabre os outros.
import crypto from 'node:crypto';
import { recusar, proibido, naoEncontrado, exigir } from '../erros.js';
import * as v from './validar.js';

const DIA = 86_400_000;
export const DIAS_PARA_CONFIRMAR = 30;
export const DIAS_DE_PRAZO = 7;
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
const json = s => JSON.parse(s);

export function criarAnuncios({ db, agora }) {
  const porId = id => db.um('SELECT * FROM anuncios WHERE id = ?', id);
  const vagasDe = id => db.todos('SELECT * FROM vagas WHERE anuncio_id = ? ORDER BY ordem, id', id);
  const integrantesDe = id => db.todos('SELECT * FROM integrantes WHERE anuncio_id = ? ORDER BY ordem, id', id);
  const autorDe = id => db.um('SELECT id, nome, instrumentos, suspenso_em, foto IS NOT NULL AS tem_foto FROM usuarios WHERE id = ?', id);

  // Situação calculada no momento da consulta (sem tarefas agendadas).
  function situacaoCom(a, vagas, autor) {
    const idade = agora() - a.atualizado_em;
    const expirado = idade >= (DIAS_PARA_CONFIRMAR + DIAS_DE_PRAZO) * DIA;
    const semVagas = a.tipo === 'musico' && !a.formacao_aberta && !vagas.some(x => x.aberta);
    let estado = 'no-mural';
    if (a.removido_em) estado = 'removido';
    else if (autor?.suspenso_em) estado = 'suspenso';
    else if (a.pausado) estado = 'pausado';
    else if (expirado) estado = 'expirado';
    else if (semVagas) estado = 'sem-vagas';
    return {
      estado,
      visivel: estado === 'no-mural',
      confirmar: !a.removido_em && idade >= DIAS_PARA_CONFIRMAR * DIA,
      confirmarAte: a.atualizado_em + (DIAS_PARA_CONFIRMAR + DIAS_DE_PRAZO) * DIA
    };
  }
  const situacao = async (a, vagas) => situacaoCom(a, vagas ?? await vagasDe(a.id), await autorDe(a.autor_id));

  async function carregar(id) {
    const a = await porId(v.id(id, 'Anúncio'));
    if (!a) throw naoEncontrado('Anúncio não encontrado.');
    return a;
  }
  async function doAutor(ctx, id) {
    const a = await carregar(id);
    if (a.autor_id !== ctx.usuario.id) throw proibido('Só quem publicou pode alterar este anúncio.');
    if (a.removido_em) throw recusar('Este anúncio foi removido pela moderação.');
    return a;
  }

  async function resumo(a, vagas) {
    vagas ??= await vagasDe(a.id);
    const autor = await autorDe(a.autor_id);
    return {
      id: a.id, tipo: a.tipo, titulo: a.titulo, cidade: a.cidade, bairro: a.bairro, estilos: json(a.estilos),
      vagasAbertas: vagas.filter(x => x.aberta).map(x => ({ id: x.id, instrumento: x.instrumento })),
      formacaoAberta: Boolean(a.formacao_aberta), oferece: json(a.oferece),
      jaTem: (await integrantesDe(a.id)).map(i => i.instrumento),
      publicadoEm: a.publicado_em, autor: { id: autor.id, nome: autor.nome }
    };
  }

  function camposComuns(d) {
    return {
      titulo: v.texto(d.titulo, 'Título', { min: 3, max: 80 }),
      cidade: v.texto(d.cidade, 'Cidade de referência', { min: 2, max: 60 }),
      bairro: v.texto(d.bairro, 'Bairro ou região', { max: 60 }),
      estilos: v.estilos(d.estilos, { min: 1, max: 5 }),
      descricao: v.texto(d.descricao, 'O que querem tocar', { min: 10, max: 1000 }),
      objetivo: v.texto(d.objetivo, 'Objetivo', { min: 2, max: 120 }),
      frequencia: v.texto(d.frequencia, 'Frequência pretendida', { min: 2, max: 60 }),
      horarios: v.texto(d.horarios, 'Horários', { max: 120 }) || 'A combinar',
      referencias: v.referencias(d.referencias)
    };
  }

  function integrante(i) {
    const instrumento = v.instrumentos([i?.instrumento], { min: 1, max: 1 })[0];
    return { instrumento, nome: v.texto(i?.nome, 'Nome do integrante', { min: 1, max: 40 }) };
  }

  const visiveis = async linhas => (await Promise.all(linhas.map(async a => (await situacao(a)).visivel))).some(Boolean);

  return {
    situacao, resumo, carregar, vagasDe,

    async publicar(ctx, d) {
      exigir(d && typeof d === 'object', 'Dados inválidos.');
      const tipo = d.tipo;
      exigir(tipo === 'musico' || tipo === 'banda', 'Escolha Procuro músico ou Procuro banda.');
      const c = camposComuns(d);
      let vagas = [], aberta = false, oferece = [], formacao = [];
      if (tipo === 'musico') {
        aberta = d.formacaoAberta === true;
        if (!Array.isArray(d.vagas)) throw recusar('Vagas: valor inválido.');
        vagas = aberta ? [] : d.vagas.map(x => v.instrumentos([x], { min: 1, max: 1 })[0]);
        exigir(aberta || vagas.length > 0, 'Indique pelo menos uma vaga ou marque formação em aberto.');
        exigir(vagas.length <= 10, 'No máximo 10 vagas.');
        if (d.formacao != null && !Array.isArray(d.formacao)) throw recusar('Formação: valor inválido.');
        formacao = (d.formacao || []).map(integrante);
        exigir(formacao.length <= 15, 'Formação: no máximo 15 integrantes.');
      } else {
        oferece = v.instrumentos(d.oferece, { min: 1, max: 5 });
      }
      const t = agora();
      return db.transacao(async () => {
        const { linhas: [{ id }] } = await db.executar(`INSERT INTO anuncios (autor_id, tipo, titulo, cidade, cidade_norm, bairro, estilos, descricao,
          objetivo, frequencia, horarios, referencias, formacao_aberta, oferece, publicado_em, atualizado_em)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, ctx.usuario.id, tipo, c.titulo, c.cidade, v.normalizar(c.cidade), c.bairro,
          JSON.stringify(c.estilos), c.descricao, c.objetivo, c.frequencia, c.horarios, JSON.stringify(c.referencias), aberta ? 1 : 0,
          JSON.stringify(oferece), t, t);
        for (const [i, inst] of vagas.entries()) await db.executar('INSERT INTO vagas (anuncio_id, instrumento, ordem) VALUES (?, ?, ?)', id, inst, i);
        for (const [i, f] of formacao.entries()) await db.executar('INSERT INTO integrantes (anuncio_id, instrumento, nome, ordem) VALUES (?, ?, ?, ?)', id, f.instrumento, f.nome, i);
        return { id };
      });
    },

    async editar(ctx, id, d) {
      const a = await doAutor(ctx, id);
      const c = camposComuns(d || {});
      const oferece = a.tipo === 'banda' ? v.instrumentos(d.oferece, { min: 1, max: 5 }) : [];
      await db.executar(`UPDATE anuncios SET titulo = ?, cidade = ?, cidade_norm = ?, bairro = ?, estilos = ?, descricao = ?, objetivo = ?,
        frequencia = ?, horarios = ?, referencias = ?, oferece = ?, atualizado_em = ? WHERE id = ?`, c.titulo, c.cidade, v.normalizar(c.cidade),
        c.bairro, JSON.stringify(c.estilos), c.descricao, c.objetivo, c.frequencia, c.horarios, JSON.stringify(c.referencias),
        JSON.stringify(oferece), agora(), a.id);
    },

    async buscar(filtros = {}) {
      const cond = ['a.removido_em IS NULL', 'a.pausado = 0', 'u.suspenso_em IS NULL', 'a.atualizado_em > ?'];
      const args = [agora() - (DIAS_PARA_CONFIRMAR + DIAS_DE_PRAZO) * DIA];
      if (filtros.cidade) { cond.push('a.cidade_norm = ?'); args.push(v.normalizar(filtros.cidade)); }
      if (filtros.tipo === 'musico' || filtros.tipo === 'banda') { cond.push('a.tipo = ?'); args.push(filtros.tipo); }
      const linhas = await db.todos(`SELECT a.* FROM anuncios a JOIN usuarios u ON u.id = a.autor_id WHERE ${cond.join(' AND ')}
        ORDER BY a.publicado_em DESC, a.id DESC`, ...args);
      const inst = filtros.instrumento || '', estilo = filtros.estilo || '';
      const resultado = [];
      for (const a of linhas) {
        if (estilo && !json(a.estilos).includes(estilo)) continue;
        const vagas = await vagasDe(a.id);
        if (!(await situacao(a, vagas)).visivel) continue;
        if (inst) {
          const casa = a.tipo === 'banda' ? json(a.oferece).includes(inst) : a.formacao_aberta || vagas.some(x => x.aberta && x.instrumento === inst);
          if (!casa) continue;
        }
        resultado.push(await resumo(a, vagas));
        if (resultado.length >= 300) break; // o limite vale depois dos filtros, para nada visível sumir da busca
      }
      return resultado;
    },

    async cidades() {
      const linhas = await db.todos(`SELECT a.* FROM anuncios a JOIN usuarios u ON u.id = a.autor_id
        WHERE a.removido_em IS NULL AND a.pausado = 0 AND u.suspenso_em IS NULL AND a.atualizado_em > ?`, agora() - (DIAS_PARA_CONFIRMAR + DIAS_DE_PRAZO) * DIA);
      const porNorm = new Map();
      for (const a of linhas) if (!porNorm.has(a.cidade_norm) && (await situacao(a)).visivel) porNorm.set(a.cidade_norm, a.cidade);
      return [...porNorm.values()].sort((x, y) => x.localeCompare(y, 'pt-BR'));
    },

    // Detalhe público. Fora do mural, só autor e quem já tem contato (ou admin) ainda o veem.
    async detalhe(ctx, id, { temContato = false } = {}) {
      const a = await carregar(id);
      const vagas = await vagasDe(a.id);
      const sit = await situacao(a, vagas);
      const eu = ctx?.usuario;
      const souAutor = eu?.id === a.autor_id;
      if (!sit.visivel && !souAutor && !temContato && eu?.papel !== 'admin') throw naoEncontrado('Este anúncio não está no mural agora.');
      const autor = await autorDe(a.autor_id);
      return {
        ...(await resumo(a, vagas)),
        descricao: a.descricao, objetivo: a.objetivo, frequencia: a.frequencia, horarios: a.horarios,
        referencias: json(a.referencias), situacao: sit.estado, souAutor,
        autor: { id: autor.id, nome: autor.nome, instrumentos: eu ? json(autor.instrumentos) : undefined, temFoto: eu ? Boolean(autor.tem_foto) : undefined },
        integrantes: (await integrantesDe(a.id)).map(i => ({
          id: i.id, instrumento: i.instrumento, nome: i.nome,
          perfilId: eu && i.estado === 'vinculado' && i.aparecer ? i.usuario_id : undefined,
          estado: souAutor ? i.estado : undefined
        })),
        vagas: souAutor ? vagas.map(x => ({ id: x.id, instrumento: x.instrumento, aberta: Boolean(x.aberta) })) : undefined
      };
    },

    async meus(ctx) {
      const linhas = await db.todos('SELECT * FROM anuncios WHERE autor_id = ? ORDER BY publicado_em DESC', ctx.usuario.id);
      const r = [];
      for (const a of linhas) {
        const vagas = await vagasDe(a.id);
        r.push({ ...(await resumo(a, vagas)), ...(await situacao(a, vagas)), pausado: Boolean(a.pausado), removido: Boolean(a.removido_em),
          vagas: vagas.map(x => ({ id: x.id, instrumento: x.instrumento, aberta: Boolean(x.aberta) })) });
      }
      return r;
    },

    async adicionarVaga(ctx, id, instrumento) {
      const a = await doAutor(ctx, id);
      exigir(a.tipo === 'musico' && !a.formacao_aberta, 'Este anúncio não usa vagas específicas.');
      const inst = v.instrumentos([instrumento], { min: 1, max: 1 })[0];
      await db.transacao(async () => {
        const n = (await vagasDe(a.id)).length;
        exigir(n < 10, 'No máximo 10 vagas.');
        await db.executar('INSERT INTO vagas (anuncio_id, instrumento, ordem) VALUES (?, ?, ?)', a.id, inst, n);
        await db.executar('UPDATE anuncios SET atualizado_em = ? WHERE id = ?', agora(), a.id);
      });
    },

    // Fechar encerra o interesse ativo naquela vaga; reabrir não o restaura nem avisa ninguém.
    async alterarVaga(ctx, id, vagaId, aberta) {
      const a = await doAutor(ctx, id);
      exigir(typeof aberta === 'boolean', 'Indique se a vaga fica aberta.');
      const vaga = await db.um('SELECT * FROM vagas WHERE id = ? AND anuncio_id = ?', v.id(vagaId, 'Vaga'), a.id);
      if (!vaga) throw naoEncontrado('Vaga não encontrada.');
      const t = agora();
      await db.transacao(async () => {
        await db.executar('UPDATE vagas SET aberta = ? WHERE id = ?', aberta ? 1 : 0, vaga.id);
        if (!aberta) await db.executar(`UPDATE interesses SET ativo = 0, encerrado_em = ?, motivo_fim = 'vaga-fechada' WHERE vaga_id = ? AND ativo = 1`, t, vaga.id);
        await db.executar('UPDATE anuncios SET atualizado_em = ? WHERE id = ?', t, a.id);
      });
    },

    async pausar(ctx, id, pausado) {
      const a = await doAutor(ctx, id);
      exigir(typeof pausado === 'boolean', 'Indique se o anúncio fica pausado.');
      await db.executar('UPDATE anuncios SET pausado = ? WHERE id = ?', pausado ? 1 : 0, a.id);
    },

    // "Ainda procuro": vale tanto no aviso dos 30 dias quanto para reativar um anúncio expirado.
    async confirmar(ctx, id) {
      const a = await doAutor(ctx, id);
      await db.executar('UPDATE anuncios SET atualizado_em = ? WHERE id = ?', agora(), a.id);
    },

    async adicionarIntegrante(ctx, id, dados) {
      const a = await doAutor(ctx, id);
      exigir(a.tipo === 'musico', 'Só anúncios Procuro músico têm formação.');
      const f = integrante(dados);
      await db.transacao(async () => {
        const n = (await integrantesDe(a.id)).length;
        exigir(n < 15, 'Formação: no máximo 15 integrantes.');
        await db.executar('INSERT INTO integrantes (anuncio_id, instrumento, nome, ordem) VALUES (?, ?, ?, ?)', a.id, f.instrumento, f.nome, n);
      });
    },

    async removerIntegrante(ctx, id, integranteId) {
      const a = await doAutor(ctx, id);
      const r = await db.executar('DELETE FROM integrantes WHERE id = ? AND anuncio_id = ?', v.id(integranteId), a.id);
      if (!r.alteradas) throw naoEncontrado('Integrante não encontrado.');
    },

    async gerarConvite(ctx, id, integranteId) {
      const a = await doAutor(ctx, id);
      const i = await db.um('SELECT * FROM integrantes WHERE id = ? AND anuncio_id = ?', v.id(integranteId), a.id);
      if (!i) throw naoEncontrado('Integrante não encontrado.');
      exigir(i.estado === 'sem-conta' || i.estado === 'convidado', 'Este integrante já respondeu ao convite.');
      const token = crypto.randomBytes(24).toString('base64url');
      await db.executar(`UPDATE integrantes SET estado = 'convidado', convite_hash = ?, usuario_id = NULL WHERE id = ?`, sha256(token), i.id);
      return token;
    },

    async verConvite(ctx, token) {
      const i = await db.um('SELECT * FROM integrantes WHERE convite_hash = ?', sha256(String(token ?? '')));
      if (!i || i.estado !== 'convidado') throw naoEncontrado('Convite inválido ou já usado.');
      const a = await porId(i.anuncio_id);
      if (a.removido_em) throw naoEncontrado('Convite inválido ou já usado.');
      return { instrumento: i.instrumento, nome: i.nome, anuncio: { id: a.id, titulo: a.titulo, cidade: a.cidade }, autor: (await autorDe(a.autor_id)).nome,
        souAutor: ctx.usuario.id === a.autor_id };
    },

    async aceitarConvite(ctx, token, aparecer) {
      const i = await db.um('SELECT * FROM integrantes WHERE convite_hash = ?', sha256(String(token ?? '')));
      if (!i || i.estado !== 'convidado') throw naoEncontrado('Convite inválido ou já usado.');
      const a = await porId(i.anuncio_id);
      if (a.autor_id === ctx.usuario.id) throw recusar('Quem publicou não pode aceitar o próprio convite.');
      // A condição no UPDATE impede que dois aceites simultâneos usem o mesmo convite.
      const r = await db.executar(`UPDATE integrantes SET estado = 'aceito', usuario_id = ?, aparecer = ?, convite_hash = NULL WHERE id = ? AND convite_hash = ?`,
        ctx.usuario.id, aparecer === true ? 1 : 0, i.id, i.convite_hash);
      if (r.alteradas !== 1) throw naoEncontrado('Convite inválido ou já usado.');
      return { anuncioId: a.id };
    },

    async confirmarIntegrante(ctx, id, integranteId) {
      const a = await doAutor(ctx, id);
      const r = await db.executar(`UPDATE integrantes SET estado = 'vinculado' WHERE id = ? AND anuncio_id = ? AND estado = 'aceito'`, v.id(integranteId), a.id);
      if (!r.alteradas) throw recusar('Só é possível confirmar quem aceitou o convite.');
    },

    // O integrante (ou quem publicou) desfaz o vínculo; a linha da formação continua, sem conta.
    async retirarVinculo(ctx, integranteId) {
      const i = await db.um('SELECT * FROM integrantes WHERE id = ?', v.id(integranteId));
      if (!i) throw naoEncontrado('Integrante não encontrado.');
      const a = await porId(i.anuncio_id);
      if (i.usuario_id !== ctx.usuario.id && a.autor_id !== ctx.usuario.id) throw proibido();
      await db.executar(`UPDATE integrantes SET estado = 'sem-conta', usuario_id = NULL, aparecer = 0, convite_hash = NULL WHERE id = ?`, i.id);
    },

    async definirAparecer(ctx, integranteId, aparecer) {
      const r = await db.executar('UPDATE integrantes SET aparecer = ? WHERE id = ? AND usuario_id = ?', aparecer === true ? 1 : 0, v.id(integranteId), ctx.usuario.id);
      if (!r.alteradas) throw naoEncontrado('Vínculo não encontrado.');
    },

    async meusVinculos(ctx) {
      return (await db.todos(`SELECT i.*, a.titulo FROM integrantes i JOIN anuncios a ON a.id = i.anuncio_id WHERE i.usuario_id = ? ORDER BY i.id`, ctx.usuario.id))
        .map(i => ({ id: i.id, anuncioId: i.anuncio_id, titulo: i.titulo, instrumento: i.instrumento, estado: i.estado, aparecer: Boolean(i.aparecer) }));
    },

    vinculadoVisivel: async usuarioId => visiveis(await db.todos(`SELECT a.* FROM integrantes i JOIN anuncios a ON a.id = i.anuncio_id
        WHERE i.usuario_id = ? AND i.estado = 'vinculado' AND i.aparecer = 1`, usuarioId)),

    temAnuncioVisivel: async usuarioId => visiveis(await db.todos('SELECT * FROM anuncios WHERE autor_id = ?', usuarioId))
  };
}
