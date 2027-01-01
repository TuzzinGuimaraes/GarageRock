// Servidor HTTP em Hono: API JSON em /api, assetlinks e fallback estático da SPA (dist/).
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { getRequestListener } from '@hono/node-server';
import type { Banco } from './db/index.js';
import type { Config } from './config.js';
import type { ServicoPush } from './push.js';
import { ErroHttp, naoAutenticado, proibido, recusar, validar } from './erros.js';
import { criarContas, DURACAO_SESSAO, usuarioPublico, type ContextoSessao } from './dominio/contas.js';
import { criarAnuncios } from './dominio/anuncios.js';
import { criarAlertaDeVagas } from './dominio/alerta-de-vagas.js';
import { criarAvisos } from './dominio/avisos.js';
import { criarBanda } from './dominio/banda.js';
import { criarContatos } from './dominio/contatos.js';
import { criarPerfis } from './dominio/perfis.js';
import { criarDenuncias } from './dominio/denuncias.js';
import { criarAdmin } from './dominio/admin.js';
import { criarEnsaios } from './dominio/ensaios.js';
import { criarEnquetes } from './dominio/enquetes.js';
import { criarRepertorio } from './dominio/repertorio.js';
import { criarEscola } from './dominio/escola.js';
import { criarEstouDisponivel } from './dominio/estou-disponivel.js';
import { criarLimites, type LimitesPersonalizados } from './dominio/limites.js';
import { criarObservabilidade, type EnviadorAlerta, type ServicoObservabilidade } from './dominio/observabilidade.js';
import { criarPrevia, type BandaNaPrevia } from './dominio/previa.js';
import { comMetas, lerModeloDoApp, metasDaBanda, metasDoApp } from './previa/pagina.js';
import { pngDeSvg, svgDaBanda } from './previa/imagem.js';
import type { RespostaEncerrarSessoes, RespostaOutrasSessoes, RespostaSessao } from '../shared/tipos.js';
import { INSTRUMENTOS, ESTILOS, MOTIVOS_DENUNCIA } from '../shared/catalogo.js';
import { erroClienteSchema } from '../shared/schemas.js';

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive', '.woff2': 'font/woff2'
};

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; " +
  "manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";
const LIMITE_CORPO = 1024 * 1024;

// Compara o cabeçalho `Authorization: Bearer <segredo>` em tempo constante: os dois lados viram um hash do mesmo
// tamanho antes do timingSafeEqual, então nem o tamanho nem o começo do segredo vazam pelo tempo de resposta.
function segredoConfere(cabecalho: string | undefined, segredo: string): boolean {
  const hash = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(hash(cabecalho ?? ''), hash(`Bearer ${segredo}`));
}

type EnvHono = {
  Variables: {
    sessao: ContextoSessao | null;
    token: string | null;
    corpo: Record<string, unknown>;
    ip: string;
    requestId: string;
  };
};

export interface OpcoesApp {
  db: Banco;
  config: Config;
  push: ServicoPush;
  agora?: () => number;
  limites?: LimitesPersonalizados;
  observabilidade?: ServicoObservabilidade;
  enviarAlerta?: EnviadorAlerta;
  logar?: (...args: unknown[]) => void;
  aoFundo?: (p: Promise<unknown>) => void;
}

export function criarApp({
  db,
  config,
  agora = Date.now,
  push,
  limites: maximos = {},
  observabilidade: obsExterna,
  enviarAlerta,
  logar = console.error,
  aoFundo: aoFundoBase = p => { void p.catch(e => logar('tarefa em segundo plano falhou', e)); }
}: OpcoesApp) {
  const observabilidade = obsExterna ?? criarObservabilidade({
    db,
    agora,
    logar,
    alertaWebhookUrl: config.alertaWebhookUrl,
    enviarAlerta,
    aoFundo: aoFundoBase
  });
  const aoFundo = (p: Promise<unknown>): void => {
    aoFundoBase(p.catch(e => observabilidade.registrar({ origem: 'fundo', erro: e })));
  };
  const notificar = (id: number, carga: Parameters<ServicoPush['notificar']>[1]): void => { aoFundo(push.notificar(id, carga)); };
  const contas = criarContas({ db, agora });
  const avisos = criarAvisos({ db, agora, notificar });
  const banda = criarBanda({ db, agora, avisos });
  const alerta = criarAlertaDeVagas({ db, agora, banda, avisos, enviarPush: (id, carga) => push.notificar(id, carga), aoFundo });
  const anuncios = criarAnuncios({ db, agora, banda, alerta, avisos });
  const escola = criarEscola({ db, agora, contas, banda, avisos });
  const ensaios = criarEnsaios({ db, agora, banda, avisos, escola });
  const enquetes = criarEnquetes({ db, agora, banda, avisos });
  const repertorio = criarRepertorio({ db, agora, banda });
  const estouDisponivel = criarEstouDisponivel({ db, agora, banda });
  const contatos = criarContatos({ db, agora, anuncios, banda, estouDisponivel, avisos, ensaiosPendentes: id => ensaios.pendentesDe(id), notificar });
  const perfis = criarPerfis({ db, agora, anuncios, contatos, estouDisponivel });
  const denuncias = criarDenuncias({ db, agora, anuncios, contatos, perfis, contas });
  const admin = criarAdmin({ db, agora, contas, observabilidade });
  const previa = criarPrevia({ anuncios });
  const pasta = path.join(config.raiz, 'dist');
  // PNG da prévia quando não há Banda para mostrar ou a geração falha (gerado por scripts/gerar-previa-padrao.ts).
  let previaPadrao: Uint8Array<ArrayBuffer> | undefined;
  // Caminho literal com import.meta.url para a Vercel incluir o arquivo no pacote da função (ver server/previa/imagem.ts).
  const arquivoPadrao = fileURLToPath(new URL('../web/public/previa-padrao.png', import.meta.url));
  const imagemPadrao = () => (previaPadrao ??= new Uint8Array(fs.readFileSync(arquivoPadrao)));
  const limites = criarLimites({ db, agora, maximos });

  const app = new Hono<EnvHono>();

  const seguro = (c: Context<EnvHono>) =>
    config.cookieSeguro || (config.confiarProxy && c.req.header('x-forwarded-proto') === 'https');

  // Endereço público do app, para as URLs absolutas da prévia (og:url e og:image).
  const origem = (c: Context<EnvHono>) => {
    const host = c.req.header('host') || '';
    return /^[\w.-]+(:\d+)?$/.test(host) ? `${seguro(c) ? 'https' : 'http'}://${host}` : '';
  };

  const definirCookie = (c: Context<EnvHono>, token: string) => {
    setCookie(c, 'sessao', token, {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      maxAge: Math.floor(DURACAO_SESSAO / 1000),
      secure: seguro(c)
    });
  };

  const limparCookie = (c: Context<EnvHono>) => {
    setCookie(c, 'sessao', '', {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      maxAge: 0,
      secure: seguro(c)
    });
  };

  // Sessão restrita (entrou com Senha temporária) só chega às rotas de senha nova, sessão e sair.
  const sessaoOuNula = (c: Context<EnvHono>): ContextoSessao | null => {
    const s = c.get('sessao');
    if (s?.sessao.restrita) throw new ErroHttp(403, 'Defina uma senha nova para continuar.', 'troca_de_senha_obrigatoria');
    return s;
  };

  const exigirSessao = (c: Context<EnvHono>): ContextoSessao => {
    const s = sessaoOuNula(c);
    if (!s) throw naoAutenticado();
    return s;
  };

  // Cabeçalhos de segurança em todas as respostas.
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'same-origin');
    c.header('X-Frame-Options', 'DENY');
    c.header('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  });

  // Proteção CSRF, parsing JSON com limite de 1 MB e carga da sessão em /api/*. A rotina não usa cookie nem corpo
  // (é protegida pelo segredo no cabeçalho) e fica de fora, para o cron-job.org não precisar mandar JSON.
  app.use('/api/*', async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set('requestId', requestId);
    c.header('X-Request-Id', requestId);
    const metodo = c.req.method;
    let corpo: Record<string, unknown> = {};
    if (metodo !== 'GET' && metodo !== 'HEAD' && c.req.path !== '/api/rotina') {
      if (!/^application\/json\b/.test(c.req.header('content-type') || '')) {
        throw new ErroHttp(415, 'Envie JSON.');
      }
      const origem = c.req.header('origin');
      if (origem) {
        let host: string | null = null;
        try { host = new URL(origem).host; } catch { /* Origin: null ou inválido */ }
        if (host !== c.req.header('host')) throw proibido('Origem não permitida.');
      }
      const bytes = new Uint8Array(await c.req.arrayBuffer());
      if (bytes.byteLength > LIMITE_CORPO) throw new ErroHttp(413, 'Envio grande demais.');
      if (bytes.byteLength > 0) {
        let dados: unknown;
        try { dados = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { throw recusar('JSON inválido.'); }
        if (!dados || typeof dados !== 'object' || Array.isArray(dados)) throw recusar('Envie um objeto JSON.');
        corpo = dados as Record<string, unknown>;
      }
    }
    const token = getCookie(c, 'sessao') || null;
    const sessao = c.req.path === '/api/ping' ? null : await contas.sessao(token);
    const xff = c.req.header('x-forwarded-for') || '';
    const ip = config.confiarProxy ? (xff.split(',').at(-1)?.trim() || '127.0.0.1') : '127.0.0.1';
    c.set('corpo', corpo);
    c.set('token', token);
    c.set('sessao', sessao);
    c.set('ip', ip);
    await next();
    c.header('X-Request-Id', requestId);
    if (!c.res.headers.has('cache-control')) c.header('Cache-Control', 'no-store');
  });

  // ---------------- assetlinks ----------------
  const responderAssetlinks = (c: Context<EnvHono>) => {
    const { pacote, impressoes } = config.android;
    const corpo = pacote && impressoes.length ? [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: pacote, sha256_cert_fingerprints: impressoes }
    }] : [];
    return c.json(corpo);
  };
  app.get('/.well-known/assetlinks.json', responderAssetlinks);
  app.get('/api/assetlinks', responderAssetlinks);

  // ---------------- rotas públicas e conta ----------------
  app.get('/api/ping', async c => {
    const banco = await db.saudavel();
    return c.json({ ok: banco, banco }, banco ? 200 : 503);
  });
  app.get('/api/catalogo', c => c.json({ instrumentos: INSTRUMENTOS, estilos: ESTILOS, motivos: MOTIVOS_DENUNCIA }));
  app.get('/api/sessao', c => {
    const s = c.get('sessao');
    const corpo: RespostaSessao = { usuario: s ? usuarioPublico(s.usuario) : null, trocaDeSenhaObrigatoria: Boolean(s?.sessao.restrita) };
    return c.json(corpo);
  });
  app.get('/api/suporte', c => c.json({ email: config.emailSuporte }));
  app.post('/api/erros-cliente', async c => {
    const s = c.get('sessao');
    await limites.exigir('erroCliente', s ? `u:${s.usuario.id}` : `ip:${c.get('ip')}`);
    const d = validar(erroClienteSchema, c.get('corpo'));
    await observabilidade.registrar({
      origem: 'cliente',
      requestId: c.get('requestId'),
      rota: d.rota,
      metodo: 'CLIENTE',
      status: null,
      mensagem: d.mensagem,
      pilha: d.pilha,
      usuarioId: s?.usuario.id ?? null
    });
    return c.json({ ok: true }, 202);
  });
  app.post('/api/senha-nova', async c => {
    const s = c.get('sessao');
    if (!s) throw naoAutenticado();
    await limites.exigir('senhaNova', s.usuario.id);
    return c.json({ usuario: await contas.definirSenhaNova(s, c.get('corpo')) });
  });

  app.post('/api/cadastro', async c => {
    await limites.exigir('cadastro', c.get('ip'));
    const r = await contas.cadastrar(c.get('corpo'));
    definirCookie(c, r.token);
    return c.json({ usuario: r.usuario });
  });
  app.post('/api/entrar', async c => {
    const corpo = c.get('corpo');
    const ip = c.get('ip');
    await limites.exigir('entrarIp', ip);
    await limites.exigir('entrar', `${ip}:${String(corpo.email ?? '').trim().toLowerCase()}`);
    const r = await contas.entrar(corpo);
    definirCookie(c, r.token);
    return c.json({ usuario: r.usuario, trocaDeSenhaObrigatoria: r.trocaDeSenhaObrigatoria });
  });
  app.post('/api/sair', async c => {
    await contas.sair(c.get('token'));
    limparCookie(c);
    return c.json({ ok: true });
  });
  app.get('/api/sessoes/outras', async c => {
    const s = exigirSessao(c);
    const corpo: RespostaOutrasSessoes = { outras: await contas.contarOutrasSessoes(s) };
    return c.json(corpo);
  });
  app.delete('/api/sessoes/outras', async c => {
    const s = exigirSessao(c);
    await limites.exigir('encerrarSessoes', s.usuario.id);
    const corpo: RespostaEncerrarSessoes = { encerradas: await contas.encerrarOutrasSessoes(s) };
    return c.json(corpo);
  });

  // ---------------- perfis ----------------
  app.get('/api/perfil', async c => c.json(await perfis.meu(exigirSessao(c))));
  app.put('/api/perfil', async c => {
    const s = exigirSessao(c);
    await perfis.editar(s, c.get('corpo'));
    return c.json(await perfis.meu(s));
  });
  app.put('/api/perfil/intencao', async c => c.json(await perfis.definirIntencao(exigirSessao(c), c.get('corpo'))));
  app.put('/api/perfil/localizacao', async c => c.json(await perfis.definirLocalizacao(exigirSessao(c), c.get('corpo'))));
  app.put('/api/perfil/alerta-vagas', async c => c.json(await perfis.definirAlertaVagas(exigirSessao(c), c.get('corpo'))));
  app.put('/api/perfil/foto', async c => {
    const s = exigirSessao(c);
    await limites.exigir('foto', s.usuario.id);
    await perfis.definirFoto(s, c.get('corpo').foto);
    return c.json({ ok: true });
  });
  app.delete('/api/perfil/foto', async c => {
    await perfis.removerFoto(exigirSessao(c));
    return c.json({ ok: true });
  });
  app.get('/api/perfis/:id', async c => c.json(await perfis.ver(exigirSessao(c), c.req.param('id'))));
  app.get('/api/perfis/:id/foto', async c => {
    const f = await perfis.foto(exigirSessao(c), c.req.param('id'));
    const cache = c.req.query('v') ? 'private, max-age=86400' : 'private, no-cache';
    return new Response(new Uint8Array(f.bytes), {
      status: 200,
      headers: { 'Content-Type': f.tipo, 'Cache-Control': cache, 'Content-Length': String(f.bytes.length) }
    });
  });

  // ---------------- Estou disponível ----------------
  app.get('/api/estou-disponivel', async c => c.json(await estouDisponivel.minha(exigirSessao(c))));
  app.put('/api/estou-disponivel', async c => c.json(await estouDisponivel.publicar(exigirSessao(c), c.get('corpo'))));
  app.post('/api/estou-disponivel/pausa', async c => c.json(await estouDisponivel.pausar(exigirSessao(c), c.get('corpo').pausado)));
  app.post('/api/estou-disponivel/confirmar', async c => c.json(await estouDisponivel.confirmar(exigirSessao(c))));
  app.delete('/api/estou-disponivel', async c => {
    await estouDisponivel.retirar(exigirSessao(c));
    return c.json({ ok: true });
  });

  // ---------------- anúncios, vagas e formação ----------------
  app.get('/api/anuncios', async c => {
    const s = sessaoOuNula(c);
    return c.json(await anuncios.buscar({
      instrumento: c.req.query('instrumento'),
      estilo: c.req.query('estilo'),
      regiao: c.req.query('regiao'),
      regiaoDeQuemVe: s?.usuario.regiao,
      sessao: s
    }));
  });
  app.post('/api/anuncios', async c => {
    const s = exigirSessao(c);
    await limites.exigir('publicarAnuncio', s.usuario.id);
    return c.json(await anuncios.publicar(s, c.get('corpo')));
  });
  app.get('/api/anuncios/:id', async c => {
    const s = sessaoOuNula(c);
    const id = c.req.param('id');
    const d = await anuncios.detalhe(s, id, { temContato: await contatos.temContatoCom(s, Number(id)) });
    return c.json({ ...d, meuContato: await contatos.meuContato(s, d.id), podeVerAutor: Boolean(s) });
  });
  app.put('/api/anuncios/:id', async c => {
    await anuncios.editar(exigirSessao(c), c.req.param('id'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.get('/api/meus-anuncios', async c => c.json(await anuncios.meus(exigirSessao(c))));
  app.post('/api/anuncios/:id/vagas', async c => {
    await anuncios.adicionarVaga(exigirSessao(c), c.req.param('id'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.patch('/api/anuncios/:id/vagas/:vaga', async c => {
    await anuncios.alterarVaga(exigirSessao(c), c.req.param('id'), c.req.param('vaga'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.get('/api/anuncios/:id/vagas/:vaga/disponiveis', async c =>
    c.json(await estouDisponivel.paraVaga(exigirSessao(c), c.req.param('id'), c.req.param('vaga'))));
  app.post('/api/anuncios/:id/vagas/:vaga/convidar', async c => {
    const s = exigirSessao(c);
    await limites.exigir('candidatura', s.usuario.id);
    return c.json(await contatos.convidar(s, c.req.param('id'), c.req.param('vaga'), c.get('corpo')));
  });
  app.post('/api/anuncios/:id/pausa', async c => {
    await anuncios.pausar(exigirSessao(c), c.req.param('id'), c.get('corpo').pausado);
    return c.json({ ok: true });
  });
  app.post('/api/anuncios/:id/confirmar', async c => {
    await anuncios.confirmar(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.get('/api/anuncios/:id/interessados', async c => c.json(await contatos.interessados(exigirSessao(c), c.req.param('id'))));
  app.post('/api/anuncios/:id/interesse', async c => {
    const s = exigirSessao(c);
    await limites.exigir('candidatura', s.usuario.id);
    return c.json(await contatos.demonstrarInteresse(s, c.req.param('id'), c.get('corpo')));
  });
  app.delete('/api/anuncios/:id/interesse', async c => {
    await contatos.retirarInteresse(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/api/anuncios/:id/integrantes', async c => {
    await anuncios.adicionarIntegrante(exigirSessao(c), c.req.param('id'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.delete('/api/anuncios/:id/integrantes/:i', async c => {
    await anuncios.removerIntegrante(exigirSessao(c), c.req.param('id'), c.req.param('i'));
    return c.json({ ok: true });
  });
  app.post('/api/anuncios/:id/integrantes/:i/convite', async c => {
    const s = exigirSessao(c);
    await limites.exigir('gerarConvite', s.usuario.id);
    return c.json({ token: await anuncios.gerarConvite(s, c.req.param('id'), c.req.param('i')) });
  });
  app.post('/api/anuncios/:id/integrantes/:i/confirmar', async c => {
    await anuncios.confirmarIntegrante(exigirSessao(c), c.req.param('id'), c.req.param('i'));
    return c.json({ ok: true });
  });
  app.get('/api/vinculos', async c => c.json(await anuncios.meusVinculos(exigirSessao(c))));
  app.delete('/api/vinculos/:i', async c => {
    await anuncios.retirarVinculo(exigirSessao(c), c.req.param('i'));
    return c.json({ ok: true });
  });
  app.patch('/api/vinculos/:i', async c => {
    await anuncios.definirAparecer(exigirSessao(c), c.req.param('i'), c.get('corpo').aparecer);
    return c.json({ ok: true });
  });
  app.get('/api/convites/:token', async c => {
    const s = exigirSessao(c);
    await limites.exigir('verConvite', `u:${s.usuario.id}`);
    return c.json(await anuncios.verConvite(s, c.req.param('token')));
  });
  app.post('/api/convites/:token/aceitar', async c => c.json(await anuncios.aceitarConvite(exigirSessao(c), c.req.param('token'), c.get('corpo').aparecer)));
  app.post('/api/anuncios/:id/convite-banda', async c => {
    const s = exigirSessao(c);
    await limites.exigir('gerarConvite', s.usuario.id);
    return c.json({ token: await anuncios.gerarConviteBanda(s, c.req.param('id')) });
  });
  // Público: quem recebeu o Link da banda vê a Banda antes de ter conta (ticket 14).
  app.get('/api/convite-banda/:token', async c => {
    await limites.exigir('verConvite', `ip:${c.get('ip')}`);
    return c.json(await anuncios.verConviteBanda(sessaoOuNula(c), c.req.param('token')));
  });
  app.post('/api/convite-banda/:token/entrar', async c => c.json(await anuncios.entrarComConviteBanda(exigirSessao(c), c.req.param('token'), c.get('corpo'))));
  app.post('/api/anuncios/:id/efetivar/:contatoId', async c => {
    await anuncios.efetivarCandidato(exigirSessao(c), c.req.param('id'), c.req.param('contatoId'));
    return c.json({ ok: true });
  });
  app.post('/api/anuncios/:id/transferir-lideranca', async c => {
    const s = exigirSessao(c);
    await limites.exigir('transferirLideranca', s.usuario.id);
    return c.json(await anuncios.transferirLideranca(s, c.req.param('id'), c.get('corpo')));
  });

  // ---------------- repertório leve da banda ----------------
  app.get('/api/anuncios/:id/repertorio', async c => c.json(await repertorio.listar(exigirSessao(c), c.req.param('id'))));
  app.post('/api/anuncios/:id/repertorio', async c => {
    const s = exigirSessao(c);
    await limites.exigir('repertorio', s.usuario.id);
    return c.json(await repertorio.adicionar(s, c.req.param('id'), c.get('corpo')), 201);
  });
  app.patch('/api/anuncios/:id/repertorio/:musicaId', async c => {
    const s = exigirSessao(c);
    await limites.exigir('repertorio', s.usuario.id);
    return c.json(await repertorio.editar(s, c.req.param('id'), c.req.param('musicaId'), c.get('corpo')));
  });
  app.delete('/api/anuncios/:id/repertorio/:musicaId', async c => {
    await repertorio.remover(exigirSessao(c), c.req.param('id'), c.req.param('musicaId'));
    return c.json({ ok: true });
  });

  // ---------------- ensaios, enquetes e tryouts ----------------
  app.get('/api/ensaios/enquetes', async c => c.json(await enquetes.listar(exigirSessao(c))));
  app.post('/api/ensaios/enquetes', async c => {
    const s = exigirSessao(c);
    await limites.exigir('ensaio', s.usuario.id);
    return c.json(await enquetes.criar(s, c.get('corpo')), 201);
  });
  app.post('/api/ensaios/enquetes/:id/voto', async c => {
    await enquetes.votar(exigirSessao(c), c.req.param('id'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.post('/api/ensaios/enquetes/:id/confirmar', async c => c.json(await enquetes.confirmar(exigirSessao(c), c.req.param('id'), c.get('corpo'))));
  app.delete('/api/ensaios/enquetes/:id', async c => {
    await enquetes.cancelar(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });

  app.get('/api/ensaios', async c => c.json(await ensaios.listar(exigirSessao(c))));
  app.post('/api/ensaios', async c => {
    const s = exigirSessao(c);
    await limites.exigir('ensaio', s.usuario.id);
    return c.json(await ensaios.criar(s, c.get('corpo')), 201);
  });
  app.patch('/api/ensaios/:id', async c => c.json({ ok: true, ...await ensaios.editar(exigirSessao(c), c.req.param('id'), c.get('corpo')) }));
  app.delete('/api/ensaios/:id', async c => {
    await ensaios.cancelar(exigirSessao(c), c.req.param('id'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.post('/api/ensaios/:id/pendencias', async c => {
    const s = exigirSessao(c);
    await limites.exigir('ensaio', s.usuario.id);
    return c.json(await ensaios.trazerPendencia(s, c.req.param('id'), c.get('corpo')), 201);
  });
  app.post('/api/ensaios/:id/presenca', async c => {
    await ensaios.responderPresenca(exigirSessao(c), c.req.param('id'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.post('/api/ensaios/:id/notas', async c => {
    const s = exigirSessao(c);
    await limites.exigir('ensaio', s.usuario.id);
    return c.json(await ensaios.adicionarNota(s, c.req.param('id'), c.get('corpo')), 201);
  });
  app.patch('/api/ensaios/:id/notas/:notaId', async c => {
    await ensaios.alterarNota(exigirSessao(c), c.req.param('id'), c.req.param('notaId'), c.get('corpo').concluido);
    return c.json({ ok: true });
  });
  app.delete('/api/ensaios/:id/notas/:notaId', async c => {
    await ensaios.removerNota(exigirSessao(c), c.req.param('id'), c.req.param('notaId'));
    return c.json({ ok: true });
  });

  // ---------------- conversas, avisos e bloqueios ----------------
  app.get('/api/conversas', async c => c.json(await contatos.conversas(exigirSessao(c))));
  app.get('/api/conversas/:id', async c => c.json(await contatos.conversa(exigirSessao(c), c.req.param('id'))));
  app.post('/api/conversas/:id/mensagens', async c => {
    const s = exigirSessao(c);
    await limites.exigir('mensagem', s.usuario.id);
    return c.json(await contatos.enviarMensagem(s, c.req.param('id'), c.get('corpo').texto));
  });
  app.post('/api/conversas/:id/decisao', async c => c.json(await contatos.decidir(exigirSessao(c), c.req.param('id'), c.get('corpo').decisao)));
  app.post('/api/conversas/:id/lida', async c => {
    await contatos.marcarConversaLida(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/api/conversas/:id/encerrar', async c => {
    await contatos.encerrar(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/api/conversas/:id/reabrir', async c => {
    await contatos.reabrir(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.get('/api/avisos', async c => c.json(await avisos.listar(exigirSessao(c))));
  app.get('/api/avisos/contagem', async c => c.json(await contatos.contagens(exigirSessao(c))));
  app.post('/api/avisos/lidos', async c => {
    await contatos.marcarLidos(exigirSessao(c), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.get('/api/bloqueios', async c => c.json(await contatos.bloqueados(exigirSessao(c))));
  app.post('/api/bloqueios', async c => {
    await contatos.bloquear(exigirSessao(c), c.get('corpo').usuarioId);
    return c.json({ ok: true });
  });
  app.delete('/api/bloqueios/:id', async c => {
    await contatos.desbloquear(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });

  // ---------------- push ----------------
  app.get('/api/push/chave', c => c.json({ chave: push.chavePublica }));
  app.get('/api/push/assinatura', async c => c.json({ ativa: await push.temAssinatura(exigirSessao(c)) }));
  app.post('/api/push/assinatura', async c => {
    await push.assinar(exigirSessao(c), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.delete('/api/push/assinatura', async c => {
    await push.cancelar(exigirSessao(c), c.get('corpo').endpoint);
    return c.json({ ok: true });
  });

  // ---------------- denúncias e moderação ----------------
  app.post('/api/denuncias', async c => {
    const s = exigirSessao(c);
    await limites.exigir('denuncia', s.usuario.id);
    await denuncias.denunciar(s, c.get('corpo'));
    return c.json({ ok: true });
  });
  app.get('/api/admin/denuncias', async c => c.json(await denuncias.fila(exigirSessao(c), c.req.query('estado') || 'aberta')));
  app.post('/api/admin/denuncias/:id/resolver', async c => {
    await denuncias.resolver(exigirSessao(c), c.req.param('id'), c.get('corpo').resolucao);
    return c.json({ ok: true });
  });
  app.post('/api/admin/anuncios/:id/remover', async c => {
    await denuncias.removerAnuncio(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/api/admin/usuarios/:id/suspender', async c => {
    await denuncias.suspender(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/api/admin/usuarios/:id/reativar', async c => {
    await denuncias.reativar(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });

  // ---------------- escolas parceiras (Admin e Painel /escola) ----------------
  app.get('/api/admin/visao-geral', async c =>
    c.json(await admin.visaoGeral(exigirSessao(c), c.req.query('semanas'))));
  app.get('/api/admin/contas', async c =>
    c.json(await admin.listarContas(exigirSessao(c), {
      q: c.req.query('q'),
      filtro: c.req.query('filtro'),
      limite: c.req.query('limite'),
      offset: c.req.query('offset')
    })));
  app.post('/api/admin/contas/:id/senha-temporaria', async c =>
    c.json(await admin.gerarSenhaTemporaria(exigirSessao(c), c.req.param('id'))));
  app.get('/api/admin/erros', async c =>
    c.json(await admin.listarErros(exigirSessao(c), {
      origem: c.req.query('origem'),
      limite: c.req.query('limite')
    })));
  app.delete('/api/admin/erros/:id', async c => {
    await admin.descartarErro(exigirSessao(c), c.req.param('id'));
    return c.json({ ok: true });
  });

  app.get('/api/admin/escolas', async c => c.json(await escola.listarEscolasAdmin(exigirSessao(c))));
  app.post('/api/admin/escolas', async c => c.json(await escola.criarEscolaAdmin(exigirSessao(c), c.get('corpo')), 201));
  app.patch('/api/admin/escolas/:id', async c =>
    c.json(await escola.atualizarEscolaAdmin(exigirSessao(c), c.req.param('id'), c.get('corpo'))));
  app.post('/api/admin/escolas/:id/gestores', async c =>
    c.json(await escola.adicionarGestorAdmin(exigirSessao(c), c.req.param('id'), c.get('corpo')), 201));

  app.get('/api/escola/minhas', async c => c.json(await escola.minhasEscolas(exigirSessao(c))));
  app.get('/api/escola/:id/gestores', async c => c.json(await escola.listarGestores(exigirSessao(c), c.req.param('id'))));
  app.post('/api/escola/:id/gestores', async c =>
    c.json(await escola.adicionarGestor(exigirSessao(c), c.req.param('id'), c.get('corpo')), 201));
  app.delete('/api/escola/:id/gestores/:usuarioId', async c => {
    await escola.removerGestor(exigirSessao(c), c.req.param('id'), c.req.param('usuarioId'));
    return c.json({ ok: true });
  });
  app.get('/api/escola/:id/alunos', async c => c.json(await escola.listarAlunos(exigirSessao(c), c.req.param('id'))));
  app.post('/api/escola/:id/alunos', async c => {
    const s = exigirSessao(c);
    await limites.exigir('criarAlunoEscola', s.usuario.id);
    return c.json(await escola.cadastrarAluno(s, c.req.param('id'), c.get('corpo')), 201);
  });
  app.post('/api/escola/:id/alunos/lote', async c => {
    const s = exigirSessao(c);
    await limites.exigir('importarAlunosLote', s.usuario.id);
    return c.json(await escola.importarAlunosLote(s, c.req.param('id'), c.get('corpo')), 201);
  });
  app.post('/api/escola/:id/alunos/vincular', async c =>
    c.json(await escola.vincularAluno(exigirSessao(c), c.req.param('id'), c.get('corpo')), 201));
  app.delete('/api/escola/:id/alunos/:usuarioId', async c => {
    await escola.desvincularAluno(exigirSessao(c), c.req.param('id'), c.req.param('usuarioId'));
    return c.json({ ok: true });
  });
  app.post('/api/escola/:id/alunos/:usuarioId/senha-temporaria', async c => {
    const s = exigirSessao(c);
    await limites.exigir('senhaTemporariaEscola', s.usuario.id);
    return c.json(await escola.gerarSenhaTemporariaAluno(s, c.req.param('id'), c.req.param('usuarioId')));
  });
  app.get('/api/escola/:id/salas', async c => c.json(await escola.listarSalas(exigirSessao(c), c.req.param('id'))));
  app.post('/api/escola/:id/salas', async c =>
    c.json(await escola.criarSala(exigirSessao(c), c.req.param('id'), c.get('corpo')), 201));
  app.patch('/api/escola/:id/salas/:salaId', async c =>
    c.json(await escola.editarSala(exigirSessao(c), c.req.param('id'), c.req.param('salaId'), c.get('corpo'))));
  app.post('/api/escola/:id/salas/:salaId/bloqueios', async c =>
    c.json(await escola.criarBloqueio(exigirSessao(c), c.req.param('id'), c.req.param('salaId'), c.get('corpo')), 201));
  app.delete('/api/escola/:id/bloqueios/:bloqueioId', async c => {
    await escola.removerBloqueio(exigirSessao(c), c.req.param('id'), c.req.param('bloqueioId'));
    return c.json({ ok: true });
  });
  app.get('/api/escola/:id/reservas', async c =>
    c.json(await escola.listarReservas(exigirSessao(c), c.req.param('id'), c.req.query('status'))));
  app.post('/api/escola/:id/reservas/:ensaioId/aprovar', async c => {
    await escola.aprovarReserva(exigirSessao(c), c.req.param('id'), c.req.param('ensaioId'));
    return c.json({ ok: true });
  });
  app.post('/api/escola/:id/reservas/:ensaioId/recusar', async c => {
    await escola.recusarReserva(exigirSessao(c), c.req.param('id'), c.req.param('ensaioId'), c.get('corpo'));
    return c.json({ ok: true });
  });
  app.patch('/api/escola/:id/reservas/:ensaioId/comparecimento', async c =>
    c.json(await escola.registrarComparecimento(exigirSessao(c), c.req.param('id'), c.req.param('ensaioId'), c.get('corpo'))));
  app.get('/api/escola/:id/bandas', async c => c.json(await escola.listarBandasEscola(exigirSessao(c), c.req.param('id'))));
  app.post('/api/escola/:id/bandas', async c => {
    const s = exigirSessao(c);
    await limites.exigir('criarBandaEscola', s.usuario.id);
    return c.json(await escola.criarBandaEscola(s, c.req.param('id'), c.get('corpo')), 201);
  });
  app.post('/api/escola/:id/bandas/:bandaId/transferir-lideranca', async c =>
    c.json(await escola.transferirLiderancaBanda(exigirSessao(c), c.req.param('id'), c.req.param('bandaId'), c.get('corpo'))));
  app.get('/api/escola/:id/agenda', async c =>
    c.json(await escola.agendaSemana(exigirSessao(c), c.req.param('id'), c.req.query('semana'))));
  app.get('/api/escola/:id/visao-geral', async c =>
    c.json(await escola.visaoGeral(exigirSessao(c), c.req.param('id'), c.req.query('mes'))));

  // Salas das escolas vinculadas e aceite de sugestão de horário no app do músico
  app.get('/api/minhas-escolas/salas', async c => c.json(await escola.salasDasMinhasEscolas(exigirSessao(c))));
  app.post('/api/ensaios/:id/sugestoes/:sugestaoId/aceitar', async c =>
    c.json(await escola.aceitarSugestaoHorario(exigirSessao(c), c.req.param('id'), c.req.param('sugestaoId'))));

  // ---------------- prévia no WhatsApp (ticket 14) ----------------
  // Imagem 1200 × 630 da Banda. Com a versão certa na URL, o cache é longo: a versão muda com nome, estilos ou Região.
  // Banda no Mural com outra versão (ou sem) vai para a URL da versão certa, sem gerar o PNG: uma `v` qualquer não
  // custa uma imagem nova. Fora do Mural, só a versão certa mostra a Banda; o resto recebe a imagem padrão.
  app.get('/api/anuncios/:id/imagem.png', async c => {
    const r = await previa.paraImagem(c.req.param('id'), c.req.query('v'));
    if (r && !r.versaoCerta) {
      return new Response(null, {
        status: 302,
        headers: { Location: `/api/anuncios/${r.banda.id}/imagem.png?v=${r.banda.versao}`, 'Cache-Control': 'public, max-age=300' }
      });
    }
    // Daqui em diante, a Banda (se houver) veio com a versão certa na URL: só o render de PNG consome cota.
    let png: Uint8Array<ArrayBuffer> | undefined;
    if (r) {
      await limites.exigir('previaImagem', c.get('ip'));
      try {
        png = new Uint8Array(pngDeSvg(svgDaBanda(r.banda)));
      } catch (e) {
        aoFundo(observabilidade.registrar({
          origem: 'previa',
          requestId: c.get('requestId'),
          rota: c.req.path,
          metodo: c.req.method,
          erro: e
        }));
      }
    }
    const daBanda = Boolean(png);
    png ??= imagemPadrao();
    return new Response(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': String(png.byteLength),
        'Cache-Control': daBanda ? 'public, max-age=31536000, s-maxage=31536000, immutable' : 'public, max-age=3600'
      }
    });
  });

  // ---------------- rotina de hora em hora (ticket 15) ----------------
  // Chamada pelo cron-job.org com `Authorization: Bearer <ROTINA_SEGREDO>`. Sem o segredo configurado, falha fechada.
  app.post('/api/rotina', async c => {
    if (!config.rotinaSegredo) throw new ErroHttp(503, 'Rotina desligada: defina ROTINA_SEGREDO.', 'rotina_desligada');
    if (!segredoConfere(c.req.header('authorization'), config.rotinaSegredo)) {
      await limites.exigir('rotinaInvalida', c.get('ip'));
      throw new ErroHttp(401, 'Segredo da rotina inválido.', 'segredo_invalido');
    }
    // Primeiro as séries ganham as ocorrências que faltam (sempre 8 semanas à frente), depois saem os lembretes e a limpeza.
    try {
      const ocorrencias = await ensaios.estenderSeries();
      const lembretes = await ensaios.enviarLembretes();
      const tentativasLimpas = await limites.limparExpiradas();
      const errosLimpos = await observabilidade.limparAntigos(30);
      return c.json({ ...lembretes, ocorrencias, tentativasLimpas, errosLimpos });
    } catch (e) {
      if (e instanceof ErroHttp) throw e;
      await observabilidade.registrar({
        origem: 'rotina',
        requestId: c.get('requestId'),
        rota: c.req.path,
        metodo: c.req.method,
        status: 500,
        erro: e
      });
      return c.json({ erro: 'Erro inesperado. Tente de novo.' }, 500);
    }
  });

  // 404 explícito para rotas /api/* desconhecidas.
  app.all('/api/*', c => c.json({ erro: 'Rota não encontrada.', codigo: 'nao-encontrado' }, 404));

  // HTML do Anúncio e do Link da banda com as metatags og: (na Vercel, rewrites para a função). O resto segue estático.
  // Se a busca da Banda falhar, a página sai com as metatags do app: o app abre do mesmo jeito.
  const paginaComPrevia = async (c: Context<EnvHono>, tipo: 'anuncio' | 'link-da-banda', buscar: () => Promise<BandaNaPrevia | null>) => {
    let banda: BandaNaPrevia | null = null;
    try {
      banda = await buscar();
    } catch (e) {
      aoFundo(observabilidade.registrar({
        origem: 'previa',
        rota: c.req.path,
        metodo: c.req.method,
        erro: e
      }));
    }
    const url = origem(c) + c.req.path;
    const metas = banda ? metasDaBanda(banda, tipo, origem(c), url) : metasDoApp(origem(c), url);
    c.header('Content-Security-Policy', CSP);
    c.header('Cache-Control', 'no-cache');
    return c.html(comMetas(await lerModeloDoApp(pasta, origem(c)), metas));
  };
  app.get('/anuncio/:id', c => paginaComPrevia(c, 'anuncio', () => previa.doAnuncio(c.req.param('id'))));
  app.get('/entrar-banda/:token', c => paginaComPrevia(c, 'link-da-banda', () => previa.doLinkDaBanda(c.req.param('token'))));

  // Arquivos estáticos e fallback da SPA (em produção na Vercel a CDN serve dist/ diretamente).
  app.get('*', c => {
    let rel: string;
    try { rel = decodeURIComponent(c.req.path); } catch { return c.json({ erro: 'Endereço inválido.' }, 400); }
    if (rel.endsWith('/')) rel += 'index.html';
    const alvo = path.normalize(path.join(pasta, rel));
    if (!alvo.startsWith(pasta + path.sep)) return c.json({ erro: 'Não encontrado.' }, 404);
    let info: fs.Stats | null = null;
    try { info = fs.statSync(alvo); } catch { /* não existe */ }
    const arquivo = info?.isFile() ? alvo : (!path.extname(rel) ? path.join(pasta, 'index.html') : null);
    if (!arquivo || !fs.existsSync(arquivo)) return c.json({ erro: 'Não encontrado.' }, 404);
    const stat = fs.statSync(arquivo);
    const ext = path.extname(arquivo);
    const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    const headers: Record<string, string> = {
      'Content-Type': TIPOS[ext] || 'application/octet-stream',
      ETag: etag,
      'Cache-Control': arquivo.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
    };
    if (ext === '.html') headers['Content-Security-Policy'] = CSP;
    if (path.basename(arquivo) === 'sw.js') headers['Service-Worker-Allowed'] = '/';
    if (ext === '.apk') headers['Content-Disposition'] = 'attachment; filename="garage-rock.apk"';
    if (c.req.header('if-none-match') === etag) return new Response(null, { status: 304, headers });
    const bytes = fs.readFileSync(arquivo);
    headers['Content-Length'] = String(bytes.byteLength);
    return new Response(c.req.method === 'HEAD' ? null : new Uint8Array(bytes), { status: 200, headers });
  });

  app.onError(async (e, c) => {
    const requestId = c.get('requestId');
    if (requestId) c.header('X-Request-Id', requestId);
    if (e instanceof ErroHttp) {
      if (e.retryAfterSeg) c.header('Retry-After', String(e.retryAfterSeg));
      return c.json({ erro: e.message, codigo: e.codigo }, e.status);
    }
    await observabilidade.registrar({
      origem: 'servidor',
      requestId,
      rota: c.req.path,
      metodo: c.req.method,
      status: 500,
      erro: e,
      usuarioId: c.get('sessao')?.usuario.id ?? null
    });
    return c.json({ erro: 'Erro inesperado. Tente de novo.' }, 500);
  });

  const listener = getRequestListener(app.fetch);
  // Devolve a promessa do listener de propósito: o handler da Vercel espera a resposta terminar.
  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  const atender: http.RequestListener = (req, res) => {
    try {
      const u = new URL(req.url || '/', 'http://local');
      decodeURIComponent(u.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ erro: 'Endereço inválido.' }));
      return;
    }
    return listener(req, res);
  };

  const servidor = http.createServer(atender);
  return { app, servidor, atender, servicos: { contas, anuncios, contatos, perfis, denuncias, admin, escola, repertorio, push, limites, observabilidade } };
}
