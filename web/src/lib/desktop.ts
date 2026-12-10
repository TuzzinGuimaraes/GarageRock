// Moldura de desktop (ADR 0004): a partir de 1024 px a lista e o detalhe aparecem lado a lado.
import { useSyncExternalStore } from 'react';

const CONSULTA = '(min-width: 1024px)';

function assinar(aviso: () => void) {
  const mq = window.matchMedia(CONSULTA);
  mq.addEventListener('change', aviso);
  return () => mq.removeEventListener('change', aviso);
}

export function useDesktop(): boolean {
  return useSyncExternalStore(assinar, () => window.matchMedia(CONSULTA).matches, () => false);
}
