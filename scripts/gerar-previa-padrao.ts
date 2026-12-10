// Gera web/public/previa-padrao.png, a imagem da prévia no WhatsApp quando não há Banda para mostrar (ticket 14).
// Mesmo desenho e mesmas fontes da imagem de cada Banda. Rode de novo se o desenho mudar: npm run previa-padrao
import fs from 'node:fs';
import path from 'node:path';
import { pngDeSvg, svgPadrao } from '../server/previa/imagem.js';

const destino = path.resolve(import.meta.dirname, '..', 'web', 'public', 'previa-padrao.png');
fs.writeFileSync(destino, pngDeSvg(svgPadrao()));
console.log('Gerada', path.relative(process.cwd(), destino));
