// Validação na fronteira de confiança: tudo o que vem do cliente passa por aqui.
import { recusar } from '../erros.js';
import { INSTRUMENTOS, ESTILOS, TIPOS_REFERENCIA } from './catalogo.js';

export const normalizar = s => String(s ?? '').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');

export function texto(valor, rotulo, { min = 0, max = 200, obrigatorio = min > 0 } = {}) {
  if (valor != null && typeof valor !== 'string') throw recusar(`${rotulo}: valor inválido.`);
  const v = (valor ?? '').trim().replace(/\r\n/g, '\n');
  if (obrigatorio && !v) throw recusar(`Preencha ${rotulo.toLowerCase()}.`);
  if (v.length < min) throw recusar(`${rotulo} precisa de pelo menos ${min} caracteres.`);
  if (v.length > max) throw recusar(`${rotulo} pode ter no máximo ${max} caracteres.`);
  return v;
}

export function email(valor) {
  const v = texto(valor, 'E-mail', { min: 3, max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw recusar('Informe um e-mail válido.');
  return v;
}

export function senha(valor, rotulo = 'A senha') {
  if (typeof valor !== 'string' || valor.length < 8) throw recusar(`${rotulo} precisa de pelo menos 8 caracteres.`);
  if (valor.length > 200) throw recusar(`${rotulo} é longa demais.`);
  return valor;
}

function daLista(valores, lista, rotulo, { min = 0, max = 10 } = {}) {
  if (!Array.isArray(valores)) throw recusar(`${rotulo}: valor inválido.`);
  const unicos = [...new Set(valores)];
  if (unicos.some(v => !lista.includes(v))) throw recusar(`${rotulo}: escolha opções da lista.`);
  if (unicos.length < min) throw recusar(min === 1 ? `Escolha pelo menos um item em ${rotulo.toLowerCase()}.` : `${rotulo}: escolha pelo menos ${min}.`);
  if (unicos.length > max) throw recusar(`${rotulo}: no máximo ${max}.`);
  return unicos;
}

export const instrumentos = (v, opcoes) => daLista(v, INSTRUMENTOS, 'Instrumentos', opcoes);
export const estilos = (v, opcoes) => daLista(v, ESTILOS, 'Estilos', opcoes);

export function referencias(valor) {
  if (valor == null) return [];
  if (!Array.isArray(valor) || valor.length > 5) throw recusar('Referências: até 5 links.');
  return valor.map(r => {
    if (!r || typeof r !== 'object') throw recusar('Referência inválida.');
    if (!TIPOS_REFERENCIA.includes(r.tipo)) throw recusar('Indique se o link é referência ou gravação própria.');
    const url = texto(r.url, 'Link', { min: 1, max: 500 });
    let u;
    try { u = new URL(url); } catch { throw recusar('Use um link completo, começando com https://.'); }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw recusar('Use um link http ou https.');
    return { tipo: r.tipo, url: u.href, titulo: texto(r.titulo, 'Descrição do link', { max: 80 }) };
  });
}

export function id(valor, rotulo = 'Identificador') {
  const n = Number(valor);
  if (!Number.isSafeInteger(n) || n <= 0) throw recusar(`${rotulo} inválido.`);
  return n;
}
