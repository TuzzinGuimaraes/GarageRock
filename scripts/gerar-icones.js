// Gera os PNGs do manifesto, do iOS e o badge das notificações a partir de web/public/icones/icone.svg e icone-badge.svg.
// Uso: npm run icones   (CHROMIUM_PATH aponta para um Chromium/Chrome local, se necessário)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const pasta = path.resolve(import.meta.dirname, '..', 'web', 'public', 'icones');
const svg = fs.readFileSync(path.join(pasta, 'icone.svg'), 'utf8');
const saidas = [
  ['icone-192.png', 192, 0], ['icone-512.png', 512, 0], ['apple-touch-icon.png', 180, 0],
  ['icone-maskable-512.png', 512, 0.1] // margem segura para ícones adaptativos do Android
];

const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const pagina = await navegador.newPage();
for (const [nome, tamanho, margem] of saidas) {
  await pagina.setViewportSize({ width: tamanho, height: tamanho });
  const m = Math.round(tamanho * margem);
  await pagina.setContent(`<body style="margin:0;background:#1C1B1F"><div style="padding:${m}px">${svg.replace('<svg ', `<svg style="display:block" width="${tamanho - 2 * m}" height="${tamanho - 2 * m}" `)}</div></body>`);
  await pagina.screenshot({ path: path.join(pasta, nome), omitBackground: false });
  console.log('gerado', nome);
}
// Badge: branco sobre transparente, sem fundo (o Android usa só o canal alfa).
const badge = fs.readFileSync(path.join(pasta, 'icone-badge.svg'), 'utf8');
await pagina.setViewportSize({ width: 96, height: 96 });
await pagina.setContent(`<body style="margin:0;background:transparent">${badge.replace('<svg ', '<svg style="display:block" width="96" height="96" ')}</body>`);
await pagina.screenshot({ path: path.join(pasta, 'badge-96.png'), omitBackground: true });
console.log('gerado badge-96.png');
await navegador.close();
