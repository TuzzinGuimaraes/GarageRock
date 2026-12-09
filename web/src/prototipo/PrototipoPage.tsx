// PROTÓTIPO DESCARTÁVEL (ticket 07). Pergunta: qual identidade visual o Garage Rock adota?
// Plano: três variantes (A Cartaz de Rua, B Palco Noturno, C Disco & Capa) numa rota nova (sub-shape B da skill prototype),
// trocadas por ?variante=, com ?tela= e ?tema=. Só existe em desenvolvimento (App.tsx). Estado em memória, sem API.
import { useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/fraunces/600-italic.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import './prototipo.css';
import { TELAS, useMidia, type PropsTela, type Tela } from './base.tsx';
import { VarianteA } from './VarianteA.tsx';
import { VarianteB } from './VarianteB.tsx';
import { VarianteC } from './VarianteC.tsx';

const VARIANTES = [
  { id: 'A', nome: 'Cartaz de Rua', Comp: VarianteA },
  { id: 'B', nome: 'Palco Noturno', Comp: VarianteB },
  { id: 'C', nome: 'Disco & Capa', Comp: VarianteC }
] as const;

function Barra({ variante, ir }: { variante: number; ir: (p: Record<string, string>) => void }) {
  const [p] = useSearchParams();
  const tela = p.get('tela') ?? 'mural';
  const tema = p.get('tema') ?? 'claro';
  const ciclar = (d: number) => ir({ variante: VARIANTES[(variante + d + VARIANTES.length) % VARIANTES.length]!.id });
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      if (e.key === 'ArrowLeft') ciclar(-1);
      if (e.key === 'ArrowRight') ciclar(1);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  });
  return (
    <div className="proto-barra" role="toolbar" aria-label="Controles do protótipo">
      <button type="button" onClick={() => ciclar(-1)} aria-label="Variante anterior"><ChevronLeft size={18} /></button>
      <strong>{VARIANTES[variante]!.id} ({VARIANTES[variante]!.nome})</strong>
      <button type="button" onClick={() => ciclar(1)} aria-label="Próxima variante"><ChevronRight size={18} /></button>
      <select value={tela} onChange={e => ir({ tela: e.target.value })} aria-label="Tela">
        {TELAS.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
      </select>
      <button type="button" onClick={() => ir({ tema: tema === 'claro' ? 'escuro' : 'claro' })}>Tema: {tema}</button>
    </div>
  );
}

export function PrototipoPage(): ReactNode {
  const [p, setP] = useSearchParams();
  const i = Math.max(0, VARIANTES.findIndex(v => v.id === (p.get('variante') ?? 'A').toUpperCase()));
  const tela = (TELAS.some(t => t.id === p.get('tela')) ? p.get('tela') : 'mural') as Tela;
  const tema = p.get('tema') === 'escuro' ? 'escuro' : 'claro';
  const passo = Math.min(4, Math.max(1, Number(p.get('passo')) || 1));
  const desktop = useMidia('(min-width: 1024px)');
  const ir = (extra: Record<string, string>) => setP(prev => { const n = new URLSearchParams(prev); for (const [k, v] of Object.entries(extra)) n.set(k, v); return n; }, { replace: true });
  const props: PropsTela = {
    desktop, tela, passo,
    ir: (t, extra) => ir({ tela: t, ...extra }),
    setPasso: n => ir({ passo: String(n) })
  };
  const { Comp, id } = VARIANTES[i]!;
  return (
    <div className={`proto v-${id.toLowerCase()}`} data-tema={tema} data-desktop={desktop}>
      <Comp {...props} />
      {p.get('barra') === '0' ? null : <Barra variante={i} ir={ir} />}
    </div>
  );
}
