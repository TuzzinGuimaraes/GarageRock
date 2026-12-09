// PROTÓTIPO DESCARTÁVEL (ticket 07): dados fictícios, ícones e estado em memória compartilhados pelas três variantes.
// Nada aqui chama a API. Não promover para produção.
import { useEffect, useState } from 'react';
import { Drum, Guitar, Mic, Music, Piano } from 'lucide-react';

export type Nivel = 'Iniciante' | 'Intermediário' | 'Experiente' | 'Qualquer nível';
export type Regiao = 'Asa Norte / Plano Piloto' | 'Taguatinga' | 'Guará';
export const REGIOES: Regiao[] = ['Asa Norte / Plano Piloto', 'Taguatinga', 'Guará'];
export const NIVEIS: Nivel[] = ['Iniciante', 'Intermediário', 'Experiente'];

export interface Vaga { instrumento: string; nivel: Nivel }
export interface Banda {
  id: string; nome: string; estilos: string[]; regiao: Regiao; lider: string; objetivo: string;
  frequencia: string; descricao: string; vagas: Vaga[]; formacao: { instrumento: string; nome: string }[]; aberta?: boolean;
}

export const BANDAS: Banda[] = [
  {
    id: 'ruidos', nome: 'Os Ruídos', estilos: ['Rock', 'Indie'], regiao: 'Asa Norte / Plano Piloto', lider: 'Lia Líder',
    objetivo: 'Repertório autoral', frequencia: 'Semanal, sábados à tarde',
    descricao: 'Guitarra e baixo já ensaiando. Queremos compor músicas próprias e tocar em bares até o meio do ano.',
    vagas: [{ instrumento: 'Voz', nivel: 'Iniciante' }, { instrumento: 'Bateria', nivel: 'Qualquer nível' }],
    formacao: [{ instrumento: 'Guitarra', nome: 'Lia' }, { instrumento: 'Baixo', nome: 'Caio' }]
  },
  {
    id: 'choro', nome: 'Choro de Quintal', estilos: ['Choro', 'MPB', 'Samba'], regiao: 'Taguatinga', lider: 'Zeca Violão',
    objetivo: 'Tocar por diversão', frequencia: 'Quinzenal, domingos',
    descricao: 'Roda de choro descontraída, repertório clássico e algumas autorais. Quem chega aprende junto.',
    vagas: [{ instrumento: 'Pandeiro', nivel: 'Qualquer nível' }, { instrumento: 'Cavaquinho', nivel: 'Intermediário' }, { instrumento: 'Flauta', nivel: 'Experiente' }],
    formacao: [{ instrumento: 'Violão', nome: 'Zeca' }]
  },
  {
    id: 'ferrugem', nome: 'Ferrugem', estilos: ['Metal', 'Punk'], regiao: 'Guará', lider: 'Caio Baixista',
    objetivo: 'Shows locais', frequencia: 'Semanal, quartas à noite',
    descricao: 'Começando do zero, qualquer instrumento. Som pesado e rápido.',
    vagas: [], formacao: [], aberta: true
  }
];

export const nomeRegiaoCurto = (r: Regiao) => (r === 'Asa Norte / Plano Piloto' ? 'Asa Norte' : r);

/** Mural ordenado pela Região: a mesma Região primeiro, sem esconder nenhum Anúncio (ADR 0005). */
export function ordenarPorRegiao(regiao: Regiao): Banda[] {
  return [...BANDAS].sort((a, b) => Number(b.regiao === regiao) - Number(a.regiao === regiao));
}

export const VAGAS_ROTULO = (b: Banda) => (b.aberta ? 'Formação em aberto' : `${b.vagas.length} ${b.vagas.length === 1 ? 'Vaga' : 'Vagas'}`);

export const ENSAIO = {
  quando: 'Sáb 13/12 · 15h', dia: 'SÁB', diaNum: '13', mes: 'DEZ', hora: '15h', fim: '17h', duracao: '2h', local: 'Estúdio Som da Asa, Asa Norte',
  tipo: 'Tryout com Rui', pauta: ['Fechar o refrão de “Cabo de Guerra”', 'Testar bateria com Rui', 'Combinar data do primeiro show'],
  presenca: [{ nome: 'Lia', r: 'Vou' }, { nome: 'Caio', r: 'Vou' }, { nome: 'Rui', r: 'Vou' }]
};

export const OUTROS_ENSAIOS = [
  { quando: 'Sáb 20/12 · 15h', local: 'Estúdio Som da Asa', tipo: 'Ensaio' },
  { quando: 'Sáb 27/12 · 15h', local: 'Estúdio Som da Asa', tipo: 'Ensaio' }
];

/* ---------- Candidaturas (estado em memória) ---------- */
export type EstadoCand = 'pendente' | 'aprovada' | 'tryout' | 'efetivada' | 'recusada';
export interface Cand { id: string; nome: string; instrumento: string; nivel: Nivel; regiao: Regiao; frase: string; estado: EstadoCand }

export const ACAO: Record<EstadoCand, string | null> = { pendente: 'Aprovar', aprovada: 'Agendar tryout', tryout: 'Efetivar', efetivada: null, recusada: null };
export const ROTULO_ESTADO: Record<EstadoCand, string> = {
  pendente: 'Aguardando você', aprovada: 'Aprovada', tryout: 'Tryout sáb 13/12 · Vai', efetivada: 'Integrante', recusada: 'Recusada'
};
const PROXIMO: Record<EstadoCand, EstadoCand> = { pendente: 'aprovada', aprovada: 'tryout', tryout: 'efetivada', efetivada: 'efetivada', recusada: 'recusada' };

export function useCandidaturas() {
  const [lista, setLista] = useState<Cand[]>([
    { id: 'duda', nome: 'Duda Candidata', instrumento: 'Voz', nivel: 'Iniciante', regiao: 'Taguatinga', frase: 'Canto no coral da escola e quero tentar rock.', estado: 'pendente' },
    { id: 'rui', nome: 'Rui Candidato', instrumento: 'Bateria', nivel: 'Intermediário', regiao: 'Asa Norte / Plano Piloto', frase: 'Seis anos de bateria, kit próprio.', estado: 'tryout' }
  ]);
  const avancar = (id: string) => setLista(l => l.map(c => (c.id === id ? { ...c, estado: PROXIMO[c.estado] } : c)));
  const recusar = (id: string) => setLista(l => l.map(c => (c.id === id ? { ...c, estado: 'recusada' } : c)));
  const reiniciar = () => setLista(l => l.map(c => (c.id === 'duda' ? { ...c, estado: 'pendente' } : { ...c, estado: 'tryout' })));
  return { lista, avancar, recusar, reiniciar };
}

/* ---------- Estilos e capas geradas ---------- */
export const COR_ESTILO: Record<string, string> = {
  Rock: '#D1342F', Indie: '#1F8A9B', Choro: '#D08A1C', MPB: '#2F9A58', Samba: '#E2641F', Metal: '#4B4B58', Punk: '#DB2E86'
};
export function hash(s: string) { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
export const corBanda = (b: Banda) => COR_ESTILO[b.estilos[0]] ?? '#7C3AED';
export const corBanda2 = (b: Banda) => COR_ESTILO[b.estilos[1] ?? b.estilos[0]] ?? '#7C3AED';

/* ---------- Ícones por instrumento ---------- */
export function IconeInstrumento({ nome, tamanho = 20, traco = 2 }: { nome: string; tamanho?: number; traco?: number }) {
  const p = { size: tamanho, strokeWidth: traco, 'aria-hidden': true } as const;
  const svg = (children: React.ReactNode) => (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={traco} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  );
  switch (nome) {
    case 'Guitarra': case 'Violão': case 'Baixo': return <Guitar {...p} />;
    case 'Bateria': return <Drum {...p} />;
    case 'Voz': return <Mic {...p} />;
    case 'Teclado': return <Piano {...p} />;
    case 'Pandeiro': return svg(<><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2" /></>);
    case 'Cavaquinho': return svg(<><ellipse cx="9" cy="15" rx="5" ry="4.5" transform="rotate(-45 9 15)" /><path d="M12.5 11.5 20 4M18 3l3 3" /><circle cx="9" cy="15" r="1" /></>);
    case 'Flauta': return svg(<><path d="M3 18 18 3l3 3L6 21z" /><circle cx="9" cy="15" r=".6" /><circle cx="12" cy="12" r=".6" /><circle cx="15" cy="9" r=".6" /></>);
    default: return <Music {...p} />;
  }
}

/** Alvo mínimo de toque de 44 px e texto de 12 px valem para as três variantes (classe .alvo em prototipo.css). */
export function useMidia(consulta: string) {
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia(consulta).matches);
  useEfeitoMidia(consulta, setV);
  return v;
}
function useEfeitoMidia(consulta: string, set: (v: boolean) => void) {
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const f = () => set(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [consulta, set]);
}

export type Tela = 'mural' | 'banda' | 'inicio' | 'minha' | 'jornada';
export const TELAS: { id: Tela; nome: string }[] = [
  { id: 'mural', nome: '1 Mural do visitante' }, { id: 'banda', nome: '2 Detalhe da Banda' }, { id: 'inicio', nome: '3 Início do Líder' },
  { id: 'minha', nome: '4 Minha banda (triagem)' }, { id: 'jornada', nome: '5 Jornada do iniciante' }
];

export interface PropsTela {
  desktop: boolean;
  ir: (t: Tela, extra?: Record<string, string>) => void;
  tela: Tela;
  passo: number;
  setPasso: (n: number) => void;
}
