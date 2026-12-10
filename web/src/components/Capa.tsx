// Capa quadrada gerada para a Banda (sem foto). Decorativa por padrão: o nome da Banda já aparece ao lado.
// O desenho vem de `shared/capa.ts`, o mesmo da imagem da prévia no WhatsApp.
import { createElement, type ReactNode } from 'react';
import { desenhoDaCapa, type ElementoSvg } from '@shared/capa';

const TAMANHOS = { mini: 'h-10 w-10', pequena: 'h-14 w-14', media: 'h-[72px] w-[72px]', grande: 'h-28 w-28', encarte: 'h-56 w-56' } as const;

// Atributos do SVG no nome do React (stroke-width → strokeWidth).
const doReact = (atributos: ElementoSvg['atributos']) =>
  Object.fromEntries(Object.entries(atributos).map(([k, v]) => [k.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase()), v]));

function desenhar(elementos: ElementoSvg[]): ReactNode[] {
  return elementos.map((e, i) => {
    if (e.tipo === 'g') return createElement('g', { key: i, ...doReact(e.atributos) }, desenhar(e.filhos));
    if (e.tipo === 'text') return createElement('text', { key: i, ...doReact(e.atributos), className: 'font-display' }, e.texto);
    return createElement(e.tipo, { key: i, ...doReact(e.atributos) });
  });
}

interface Props {
  nome: string;
  estilos: readonly string[];
  tamanho?: keyof typeof TAMANHOS;
  /** Só use com `rotulo` quando a capa estiver sozinha, sem o nome da Banda por perto. */
  rotulo?: boolean;
}

export function Capa({ nome, estilos, tamanho = 'media', rotulo = false }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      role={rotulo ? 'img' : undefined}
      aria-label={rotulo ? `Capa de ${nome}` : undefined}
      aria-hidden={rotulo ? undefined : true}
      className={`block flex-none shadow-[0_2px_8px_rgba(0,0,0,0.22)] ${TAMANHOS[tamanho]}`}
    >
      {desenhar(desenhoDaCapa(nome, estilos))}
    </svg>
  );
}
