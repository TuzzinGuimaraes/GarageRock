// Controle de aparência (Dispositivo / Claro / Escuro) sincronizado com localStorage e prefers-color-scheme.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type PreferenciaTema = 'sistema' | 'claro' | 'escuro';
export type TemaEfetivo = 'claro' | 'escuro';

const CHAVE = 'bandify_tema';

function lerPreferencia(): PreferenciaTema {
  try {
    const v = localStorage.getItem(CHAVE);
    if (v === 'claro' || v === 'escuro' || v === 'sistema') return v;
  } catch { /* ignore */ }
  return 'sistema';
}

function sistemaEscuro(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}

function aplicarNoDom(efetivo: TemaEfetivo) {
  const root = document.documentElement;
  root.classList.toggle('escuro', efetivo === 'escuro');
  root.classList.toggle('claro', efetivo === 'claro');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', efetivo === 'escuro' ? '#121115' : '#FAF6EF');
}

interface TemaContextValue {
  preferencia: PreferenciaTema;
  efetivo: TemaEfetivo;
  definirPreferencia: (pref: PreferenciaTema) => void;
}

const TemaContext = createContext<TemaContextValue | null>(null);

export function TemaProvider({ children }: { children: ReactNode }) {
  const [preferencia, setPreferencia] = useState<PreferenciaTema>(lerPreferencia);
  const [sysDark, setSysDark] = useState<boolean>(sistemaEscuro);

  const efetivo: TemaEfetivo = preferencia === 'sistema' ? (sysDark ? 'escuro' : 'claro') : preferencia;

  useEffect(() => {
    aplicarNoDom(efetivo);
  }, [efetivo]);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const definirPreferencia = useCallback((pref: PreferenciaTema) => {
    setPreferencia(pref);
    try {
      if (pref === 'sistema') localStorage.removeItem(CHAVE);
      else localStorage.setItem(CHAVE, pref);
    } catch { /* ignore */ }
  }, []);

  return (
    <TemaContext.Provider value={{ preferencia, efetivo, definirPreferencia }}>
      {children}
    </TemaContext.Provider>
  );
}

export function useTema() {
  const ctx = useContext(TemaContext);
  if (!ctx) throw new Error('useTema deve ser usado dentro de TemaProvider');
  return ctx;
}
