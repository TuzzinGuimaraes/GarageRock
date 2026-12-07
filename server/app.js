// Servidor HTTP: API JSON em /api, arquivos estáticos da PWA e fallback da SPA.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { ErroHttp, naoAutenticado, proibido, recusar, naoEncontrado } from './erros.js';
import { criarContas, DURACAO_SESSAO, usuarioPublico } from './dominio/contas.js';
import { criarAnuncios } from './dominio/anuncios.js';
import { criarContatos } from './dominio/contatos.js';
import { criarPerfis } from './dominio/perfis.js';
import { criarDenuncias } from './dominio/denuncias.js';
import { INSTRUMENTOS, ESTILOS, MOTIVOS_DENUNCIA } from './dominio/catalogo.js';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive'
};
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; " +
  "manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
const LIMITE_CORPO = 1024 * 1024;

export function criarApp({ db, config, agora = Date.now, push, limites: maximos = {}, aoFundo = p => p.catch(e => console.error('tarefa em segundo plano falhou', e)) }) {
  const contas = criarContas({ db, agora });
  const anuncios = criarAnuncios({ db, agora });
  const contatos = criarContatos({ db, agora, anuncios, notificar: (id, carga) => aoFundo(push.notificar(id, carga)) });
  const perfis = criarPerfis({ db, anuncios, contatos });
  const denuncias = criarDenuncias({ db, agora, anuncios, contatos, perfis, contas });
  const pasta = path.join(config.raiz, 'public');
  const limitar = (chave, max) => contas.limitar(chave, max);

  // ---------------- rotas ----------------
  const rotas = [];
  const rota = (metodo, padrao, fn, opcoes = {}) => {
    const nomes = [];
    const re = new RegExp('^' + padrao.replace(/:(\w+)/g, (_, n) => { nomes.push(n); return '([^/]+)'; }) + '$');
    rotas.push({ metodo, re, nomes, fn, ...opcoes });
  };
  const logado = { auth: true };

  rota('GET', '/api/sessao', ({ ctxBruto }) => ({
    usuario: ctxBruto ? usuarioPublico(ctxBruto.usuario) : null,
    restrita: Boolean(ctxBruto?.sessao.restrita)
  }));
  rota('GET', '/api/catalogo', () => ({ instrumentos: INSTRUMENTOS, estilos: ESTILOS, motivos: MOTIVOS_DENUNCIA }));
  rota('GET', '/api/distribuicao', () => ({ suporte: config.emailSuporte }));
  // Monitor externo (UptimeRobot): não toca no banco, para não manter a Neon acordada.
  rota('GET', '/api/ping', () => ({ ok: true }));
  rota('GET', '/api/assetlinks', ({ res }) => assetlinks(res));

  rota('POST', '/api/cadastro', async ({ corpo, ip, res }) => {
    await limitar('cadastro:' + ip, maximos.cadastro ?? 20);
    const r = await contas.cadastrar(corpo);
    definirCookie(res, r.token);
    return { usuario: r.usuario, codigoRecuperacao: r.codigo };
  });
  rota('POST', '/api/entrar', async ({ corpo, ip, res }) => {
    await limitar('entrar:' + ip + ':' + String(corpo?.email ?? '').toLowerCase(), maximos.entrar ?? 10);
    const r = await contas.entrar(corpo);
    definirCookie(res, r.token, r.restrita);
    return { usuario: r.usuario, restrita: r.restrita };
  });
  rota('POST', '/api/sair', async ({ token, res }) => { await contas.sair(token); limparCookie(res); return { ok: true }; });
  rota('POST', '/api/senha/nova', async ({ ctxBruto, corpo, token, res }) => {
    if (!ctxBruto) throw naoAutenticado();
    const codigoRecuperacao = await contas.definirNovaSenha(ctxBruto, corpo?.senha);
    definirCookie(res, token); // a sessão deixa de ser restrita e passa a durar o prazo normal
    return { codigoRecuperacao };
  });
  rota('POST', '/api/conta/senha', async ({ ctx, corpo }) => { await contas.trocarSenha(ctx, corpo?.senhaAtual, corpo?.novaSenha); return { ok: true }; }, logado);
  rota('POST', '/api/conta/codigo', async ({ ctx, corpo }) => ({ codigoRecuperacao: await contas.novoCodigo(ctx, corpo?.senhaAtual) }), logado);

  rota('GET', '/api/perfil', ({ ctx }) => perfis.meu(ctx), logado);
  rota('PUT', '/api/perfil', async ({ ctx, corpo }) => { await perfis.editar(ctx, corpo); return perfis.meu(ctx); }, logado);
  rota('PUT', '/api/perfil/foto', async ({ ctx, corpo }) => { await perfis.definirFoto(ctx, corpo?.foto); return { ok: true }; }, logado);
  rota('DELETE', '/api/perfil/foto', async ({ ctx }) => { await perfis.removerFoto(ctx); return { ok: true }; }, logado);
  rota('GET', '/api/perfis/:id', ({ ctx, p }) => perfis.ver(ctx, p.id), logado);
  rota('GET', '/api/perfis/:id/foto', async ({ ctx, p, res }) => {
    const f = await perfis.foto(ctx, p.id);
    res.writeHead(200, { 'Content-Type': f.tipo, 'Cache-Control': 'private, max-age=300', 'Content-Length': f.bytes.length });
    res.end(f.bytes);
  }, logado);

  rota('GET', '/api/anuncios', ({ q }) => anuncios.buscar({ cidade: q.get('cidade'), tipo: q.get('tipo'), instrumento: q.get('instrumento'), estilo: q.get('estilo') }));
  rota('GET', '/api/cidades', () => anuncios.cidades());
  rota('POST', '/api/anuncios', ({ ctx, corpo }) => anuncios.publicar(ctx, corpo), logado);
  rota('GET', '/api/anuncios/:id', async ({ ctx, p }) => {
    const d = await anuncios.detalhe(ctx, p.id, { temContato: await contatos.temContatoCom(ctx, Number(p.id)) });
    return { ...d, meuContato: await contatos.meuContato(ctx, d.id), podeVerAutor: Boolean(ctx) };
  });
  rota('PUT', '/api/anuncios/:id', async ({ ctx, p, corpo }) => { await anuncios.editar(ctx, p.id, corpo); return { ok: true }; }, logado);
  rota('GET', '/api/meus-anuncios', ({ ctx }) => anuncios.meus(ctx), logado);
  rota('POST', '/api/anuncios/:id/vagas', async ({ ctx, p, corpo }) => { await anuncios.adicionarVaga(ctx, p.id, corpo?.instrumento); return { ok: true }; }, logado);
  rota('PATCH', '/api/anuncios/:id/vagas/:vaga', async ({ ctx, p, corpo }) => { await anuncios.alterarVaga(ctx, p.id, p.vaga, corpo?.aberta); return { ok: true }; }, logado);
  rota('POST', '/api/anuncios/:id/pausa', async ({ ctx, p, corpo }) => { await anuncios.pausar(ctx, p.id, corpo?.pausado); return { ok: true }; }, logado);
  rota('POST', '/api/anuncios/:id/confirmar', async ({ ctx, p }) => { await anuncios.confirmar(ctx, p.id); return { ok: true }; }, logado);
  rota('GET', '/api/anuncios/:id/interessados', ({ ctx, p }) => contatos.interessados(ctx, p.id), logado);
  rota('POST', '/api/anuncios/:id/interesse', ({ ctx, p, corpo }) => contatos.demonstrarInteresse(ctx, p.id, corpo?.vagas), logado);
  rota('DELETE', '/api/anuncios/:id/interesse', async ({ ctx, p }) => { await contatos.retirarInteresse(ctx, p.id); return { ok: true }; }, logado);
  rota('POST', '/api/anuncios/:id/integrantes', async ({ ctx, p, corpo }) => { await anuncios.adicionarIntegrante(ctx, p.id, corpo); return { ok: true }; }, logado);
  rota('DELETE', '/api/anuncios/:id/integrantes/:i', async ({ ctx, p }) => { await anuncios.removerIntegrante(ctx, p.id, p.i); return { ok: true }; }, logado);
  rota('POST', '/api/anuncios/:id/integrantes/:i/convite', async ({ ctx, p }) => ({ token: await anuncios.gerarConvite(ctx, p.id, p.i) }), logado);
  rota('POST', '/api/anuncios/:id/integrantes/:i/confirmar', async ({ ctx, p }) => { await anuncios.confirmarIntegrante(ctx, p.id, p.i); return { ok: true }; }, logado);
  rota('DELETE', '/api/vinculos/:i', async ({ ctx, p }) => { await anuncios.retirarVinculo(ctx, p.i); return { ok: true }; }, logado);
  rota('PATCH', '/api/vinculos/:i', async ({ ctx, p, corpo }) => { await anuncios.definirAparecer(ctx, p.i, corpo?.aparecer); return { ok: true }; }, logado);
  rota('GET', '/api/vinculos', ({ ctx }) => anuncios.meusVinculos(ctx), logado);
  rota('GET', '/api/convites/:token', ({ ctx, p }) => anuncios.verConvite(ctx, p.token), logado);
  rota('POST', '/api/convites/:token/aceitar', ({ ctx, p, corpo }) => anuncios.aceitarConvite(ctx, p.token, corpo?.aparecer), logado);

  rota('GET', '/api/conversas', ({ ctx }) => contatos.conversas(ctx), logado);
  rota('GET', '/api/conversas/:id', ({ ctx, p }) => contatos.conversa(ctx, p.id), logado);
  rota('POST', '/api/conversas/:id/mensagens', ({ ctx, p, corpo }) => contatos.enviarMensagem(ctx, p.id, corpo?.texto), logado);
  rota('POST', '/api/conversas/:id/encerrar', async ({ ctx, p }) => { await contatos.encerrar(ctx, p.id); return { ok: true }; }, logado);
  rota('POST', '/api/conversas/:id/reabrir', async ({ ctx, p }) => { await contatos.reabrir(ctx, p.id); return { ok: true }; }, logado);
  rota('GET', '/api/avisos', ({ ctx }) => contatos.avisos(ctx), logado);
  rota('GET', '/api/avisos/contagem', async ({ ctx }) => ({ naoLidos: await contatos.naoLidos(ctx) }), logado);
  rota('POST', '/api/avisos/lidos', async ({ ctx, corpo }) => { await contatos.marcarLidos(ctx, corpo || {}); return { ok: true }; }, logado);
  rota('GET', '/api/bloqueios', ({ ctx }) => contatos.bloqueados(ctx), logado);
  rota('POST', '/api/bloqueios', async ({ ctx, corpo }) => { await contatos.bloquear(ctx, corpo?.usuarioId); return { ok: true }; }, logado);
  rota('DELETE', '/api/bloqueios/:id', async ({ ctx, p }) => { await contatos.desbloquear(ctx, p.id); return { ok: true }; }, logado);

  rota('GET', '/api/push/chave', () => ({ chave: push.chavePublica }));
  rota('GET', '/api/push/assinatura', async ({ ctx }) => ({ ativa: await push.temAssinatura(ctx) }), logado);
  rota('POST', '/api/push/assinatura', async ({ ctx, corpo }) => { await push.assinar(ctx, corpo); return { ok: true }; }, logado);
  rota('DELETE', '/api/push/assinatura', async ({ ctx, corpo }) => { await push.cancelar(ctx, corpo?.endpoint); return { ok: true }; }, logado);

  rota('POST', '/api/denuncias', async ({ ctx, corpo }) => { await denuncias.denunciar(ctx, corpo); return { ok: true }; }, logado);
  rota('GET', '/api/admin/denuncias', ({ ctx, q }) => denuncias.fila(ctx, q.get('estado') || 'aberta'), logado);
  rota('POST', '/api/admin/denuncias/:id/resolver', async ({ ctx, p, corpo }) => { await denuncias.resolver(ctx, p.id, corpo?.resolucao); return { ok: true }; }, logado);
  rota('POST', '/api/admin/anuncios/:id/remover', async ({ ctx, p }) => { await denuncias.removerAnuncio(ctx, p.id); return { ok: true }; }, logado);
  rota('POST', '/api/admin/usuarios/:id/suspender', async ({ ctx, p }) => { await denuncias.suspender(ctx, p.id); return { ok: true }; }, logado);
  rota('POST', '/api/admin/usuarios/:id/reativar', async ({ ctx, p }) => { await denuncias.reativar(ctx, p.id); return { ok: true }; }, logado);
  rota('POST', '/api/admin/recuperacao', async ({ ctx, corpo }) => {
    denuncias.exigirAdmin(ctx);
    await limitar('recuperacao:' + ctx.usuario.id, 30);
    return contas.recuperacaoManual(corpo?.email, corpo?.codigo);
  }, logado);

  // ---------------- infraestrutura HTTP ----------------
  function seguro(req) {
    return config.cookieSeguro || (config.confiarProxy && req.headers['x-forwarded-proto'] === 'https');
  }
  function definirCookie(res, token, restrita = false) {
    const idade = Math.floor((restrita ? 30 * 60_000 : DURACAO_SESSAO) / 1000);
    res.setHeader('Set-Cookie', `sessao=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${idade}${seguro(res.req) ? '; Secure' : ''}`);
  }
  function limparCookie(res) {
    res.setHeader('Set-Cookie', `sessao=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${seguro(res.req) ? '; Secure' : ''}`);
  }
  const lerCookie = req => /(?:^|;\s*)sessao=([^;]+)/.exec(req.headers.cookie || '')?.[1] || null;

  function enviarJson(res, status, corpo) {
    const dados = JSON.stringify(corpo ?? {});
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(dados);
  }

  async function lerCorpo(req) {
    let tamanho = 0;
    const partes = [];
    for await (const parte of req) {
      tamanho += parte.length;
      if (tamanho > LIMITE_CORPO) throw new ErroHttp(413, 'Envio grande demais.');
      partes.push(parte);
    }
    if (!tamanho) return {};
    let dados;
    try { dados = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { throw recusar('JSON inválido.'); }
    if (!dados || typeof dados !== 'object' || Array.isArray(dados)) throw recusar('Envie um objeto JSON.');
    return dados;
  }

  async function api(req, res, url) {
    const metodo = req.method;
    let casou = null, p = {};
    for (const r of rotas) {
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      if (r.metodo !== metodo) { casou ??= 'metodo'; continue; }
      casou = r; try { r.nomes.forEach((n, i) => { p[n] = decodeURIComponent(m[i + 1]); }); } catch { throw recusar('Endereço inválido.'); }
      break;
    }
    if (!casou) throw naoEncontrado('Rota não encontrada.');
    if (casou === 'metodo') throw new ErroHttp(405, 'Método não permitido.');
    let corpo = {};
    if (metodo !== 'GET' && metodo !== 'HEAD') {
      // Proteção contra CSRF: exige JSON (força preflight entre origens) e, se houver Origin, a mesma origem.
      if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new ErroHttp(415, 'Envie JSON.');
      const origem = req.headers.origin;
      if (origem) {
        let host = null;
        try { host = new URL(origem).host; } catch { /* Origin: null ou inválido */ }
        if (host !== req.headers.host) throw proibido('Origem não permitida.');
      }
      corpo = await lerCorpo(req);
    }
    const token = lerCookie(req);
    const ctxBruto = await contas.sessao(token);
    // Sessão restrita (senha temporária) só pode definir a nova senha.
    const ctx = ctxBruto && !ctxBruto.sessao.restrita ? ctxBruto : null;
    if (casou.auth && !ctx) throw ctxBruto ? new ErroHttp(403, 'Defina uma nova senha para continuar.', 'trocar-senha') : naoAutenticado();
    // Atrás do proxy, vale o último endereço de X-Forwarded-For (o que o proxy acrescentou); os anteriores vêm do cliente.
    const ip = config.confiarProxy ? (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || req.socket.remoteAddress : req.socket.remoteAddress;
    const r = await casou.fn({ req, res, p, q: url.searchParams, corpo, ctx, ctxBruto, token, ip });
    if (!res.headersSent) enviarJson(res, 200, r ?? { ok: true });
  }

  function arquivoEstatico(req, res, url) {
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return enviarJson(res, 400, { erro: 'Endereço inválido.' }); }
    if (rel.endsWith('/')) rel += 'index.html';
    const alvo = path.normalize(path.join(pasta, rel));
    if (!alvo.startsWith(pasta + path.sep)) return enviarJson(res, 404, { erro: 'Não encontrado.' });
    let info = null;
    try { info = fs.statSync(alvo); } catch { /* não existe */ }
    if (info?.isFile()) return servir(req, res, alvo, info);
    if (path.extname(rel)) return enviarJson(res, 404, { erro: 'Não encontrado.' });
    const indice = path.join(pasta, 'index.html'); // rotas da SPA
    return servir(req, res, indice, fs.statSync(indice));
  }

  function servir(req, res, arquivo, info) {
    const ext = path.extname(arquivo);
    const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const cabecalhos = { 'Content-Type': TIPOS[ext] || 'application/octet-stream', ETag: etag, 'Cache-Control': 'no-cache' };
    if (ext === '.html') cabecalhos['Content-Security-Policy'] = CSP;
    if (path.basename(arquivo) === 'sw.js') cabecalhos['Service-Worker-Allowed'] = '/';
    if (ext === '.apk') cabecalhos['Content-Disposition'] = 'attachment; filename="garage-rock.apk"';
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, cabecalhos); return res.end(); }
    res.writeHead(200, { ...cabecalhos, 'Content-Length': info.size });
    if (req.method === 'HEAD') return res.end();
    pipeline(fs.createReadStream(arquivo), res, e => { if (e && !res.destroyed) res.destroy(); });
  }

  function assetlinks(res) {
    const { pacote, impressoes } = config.android;
    const corpo = pacote && impressoes.length ? [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: pacote, sha256_cert_fingerprints: impressoes }
    }] : [];
    enviarJson(res, 200, corpo);
  }

  async function tratar(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    try {
      let url;
      try { url = new URL(req.url, 'http://local'); } catch { return enviarJson(res, 400, { erro: 'Endereço inválido.' }); }
      if (url.pathname === '/.well-known/assetlinks.json') return assetlinks(res);
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return enviarJson(res, 405, { erro: 'Método não permitido.' });
      return arquivoEstatico(req, res, url);
    } catch (e) {
      if (e instanceof ErroHttp) return enviarJson(res, e.status, { erro: e.message, codigo: e.codigo });
      console.error(e);
      if (!res.headersSent) enviarJson(res, 500, { erro: 'Erro inesperado. Tente de novo.' });
    }
  }

  const atender = (req, res) => tratar(req, res).catch(e => {
    console.error(e);
    if (!res.headersSent) enviarJson(res, 500, { erro: 'Erro inesperado.' }); else res.destroy();
  });
  const servidor = http.createServer(atender);
  return { servidor, atender, servicos: { contas, anuncios, contatos, perfis, denuncias, push } };
}
