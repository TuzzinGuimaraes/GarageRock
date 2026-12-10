// HTML da prévia no WhatsApp (ticket 14): o index.html do app com as metatags og: preenchidas. O app em si não muda.
import fs from 'node:fs';
import path from 'node:path';
import { escaparXml } from '../../shared/capa.js';
import { juntar } from '../dominio/comum.js';
import type { BandaNaPrevia } from '../dominio/previa.js';

export interface Metas {
  titulo: string;
  descricao: string;
  imagem: string;
  textoDaImagem: string;
  url: string;
}

const DESCRICAO_DO_APP = 'Ache ou forme uma banda para tocar junto, ao vivo, em Brasília.';

/** Metatags do app, para Banda removida, Líder suspenso, link inválido ou Anúncio fora do Mural. */
export function metasDoApp(origem: string, url: string): Metas {
  return {
    titulo: 'Garage Rock',
    descricao: DESCRICAO_DO_APP,
    imagem: `${origem}/previa-padrao.png`,
    textoDaImagem: 'Garage Rock',
    url
  };
}

export function metasDaBanda(b: BandaNaPrevia, pagina: 'anuncio' | 'link-da-banda', origem: string, url: string): Metas {
  const procura = b.formacaoAberta ? 'Formação em aberto' : b.vagas.length ? `Procura ${juntar(b.vagas)}` : '';
  return {
    titulo: pagina === 'link-da-banda' ? `Convite para entrar na banda ${b.titulo}` : b.titulo,
    descricao: [b.estilos.join(', '), b.regiao, procura].filter(Boolean).join(' · '),
    imagem: `${origem}/api/anuncios/${b.id}/imagem.png?v=${b.versao}`,
    textoDaImagem: `Capa da banda ${b.titulo}`,
    url
  };
}

const meta = (atributo: 'name' | 'property', chave: string, valor: string) =>
  `<meta ${atributo}="${chave}" content="${escaparXml(valor)}" />`;

/**
 * O HTML do app com descrição e metatags og: e twitter: no lugar das que já houver. Todo texto sai escapado.
 * O <title> continua o do app: a mesma página segue aberta enquanto a pessoa navega para outras telas.
 */
export function comMetas(modelo: string, m: Metas): string {
  const tags = [
    meta('name', 'description', m.descricao),
    meta('property', 'og:site_name', 'Garage Rock'),
    meta('property', 'og:locale', 'pt_BR'),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:title', m.titulo),
    meta('property', 'og:description', m.descricao),
    meta('property', 'og:url', m.url),
    meta('property', 'og:image', m.imagem),
    meta('property', 'og:image:type', 'image/png'),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', m.textoDaImagem),
    meta('name', 'twitter:card', 'summary_large_image')
  ].join('\n  ');
  const limpo = modelo
    .replace(/<meta\s+(?:name="(?:description|twitter:[^"]*)"|property="og:[^"]*")[^>]*>\s*/gi, '');
  const charset = /<meta charset="[^"]*"\s*\/?>/i;
  return charset.test(limpo)
    ? limpo.replace(charset, c => `${c}\n  ${tags}`)
    : limpo.replace(/<head>/i, h => `${h}\n  ${tags}`);
}

// Sem o index.html no pacote (erro de configuração), a pessoa ainda acha o caminho para o app.
const MODELO_MINIMO = '<!doctype html>\n<html lang="pt-BR">\n<head>\n  <meta charset="utf-8" />\n</head>\n' +
  '<body>\n  <div id="root"></div>\n  <p><a href="/">Abrir o Garage Rock</a></p>\n</body>\n</html>\n';

let modeloDaCdn: string | undefined;
const modelosDoDisco = new Map<string, string>();

/**
 * O index.html do build do app. Localmente (e nos testes) ele está em `dist/`. Na Vercel, a função é empacotada antes do
 * build da PWA, então o `dist/` não existe no pacote: o modelo vem do próprio deploy, onde `/index.html` é arquivo estático
 * (servido antes dos rewrites). Os dois ficam na memória da instância: o build não muda com o servidor no ar (um build
 * novo pede reiniciar o servidor local), e o deploy é imutável, então os nomes dos assets batem.
 */
export async function lerModeloDoApp(pasta: string, origem: string): Promise<string> {
  const doDisco = modelosDoDisco.get(pasta);
  if (doDisco) return doDisco;
  try {
    const html = fs.readFileSync(path.join(pasta, 'index.html'), 'utf8');
    modelosDoDisco.set(pasta, html);
    return html;
  } catch { /* segue para a CDN */ }
  if (modeloDaCdn) return modeloDaCdn;
  try {
    const r = await fetch(`${origem}/index.html`, { signal: AbortSignal.timeout(3000) });
    const html = r.ok ? await r.text() : '';
    if (/<div id="root">/i.test(html)) return (modeloDaCdn = html);
    console.error('prévia: /index.html do deploy respondeu', r.status);
  } catch (e) {
    console.error('prévia: falhou ao buscar /index.html do deploy', e);
  }
  return MODELO_MINIMO;
}
