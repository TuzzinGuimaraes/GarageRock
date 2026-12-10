// Capa quadrada gerada para a Banda (sem foto). Decorativa por padrão: o nome da Banda já aparece ao lado.
import { descreverCapa } from '../lib/capa.ts';

const CREME = '#FAF6EF';
const TAMANHOS = { mini: 'h-10 w-10', pequena: 'h-14 w-14', media: 'h-[72px] w-[72px]', grande: 'h-28 w-28', encarte: 'h-56 w-56' } as const;

function Forma({ forma, a, b }: { forma: number; a: string; b: string }) {
  switch (forma) {
    case 0:
      return <>{[0, 1, 2].map(i => <circle key={i} cx={30 + i * 20} cy={50} r={28 - i * 7} fill={i % 2 ? a : b} stroke={CREME} strokeWidth="2" />)}</>;
    case 1:
      return <>{[0, 1, 2, 3, 4].map(i => <rect key={i} x={i * 20} y="0" width="10" height="100" fill={i % 2 ? b : CREME} opacity="0.9" />)}</>;
    case 2:
      return <><path d="M0 100A100 100 0 0 1 100 0V100z" fill={b} /><path d="M0 100A60 60 0 0 1 60 40L100 40V100z" fill={CREME} opacity="0.9" /><circle cx="25" cy="25" r="14" fill={CREME} /></>;
    case 3:
      return <>{[0, 1, 2, 3, 4].map(i => <circle key={i} cx="50" cy="50" r={46 - i * 9} fill="none" stroke={i % 2 ? CREME : b} strokeWidth="5" />)}</>;
    case 4:
      return <><path d="M0 0H100L0 100z" fill={b} /><circle cx="68" cy="68" r="22" fill={CREME} opacity="0.92" /><circle cx="68" cy="68" r="9" fill={a} /></>;
    case 5:
      return <>{[0, 1, 2, 3].flatMap(r => [0, 1, 2, 3].map(c => <circle key={`${r}${c}`} cx={13 + c * 25} cy={13 + r * 25} r={(r + c) % 2 ? 6 : 10} fill={(r + c) % 2 ? CREME : b} />))}</>;
    case 6:
      return <>{[0, 1, 2].map(i => <path key={i} d={`M${i * 33} 100L${16 + i * 33} 30L${33 + i * 33} 100z`} fill={i % 2 ? CREME : b} opacity="0.92" />)}<rect y="84" width="100" height="16" fill={b} /></>;
    default:
      return <>{[0, 1, 2, 3, 4, 5].map(i => <path key={i} d={`M50 50L${50 + 70 * Math.cos((i * Math.PI) / 3)} ${50 + 70 * Math.sin((i * Math.PI) / 3)}L${50 + 70 * Math.cos(((i + 1) * Math.PI) / 3)} ${50 + 70 * Math.sin(((i + 1) * Math.PI) / 3)}z`} fill={i % 2 ? b : CREME} opacity="0.9" />)}<circle cx="50" cy="50" r="16" fill={a} /></>;
  }
}

interface Props {
  nome: string;
  estilos: readonly string[];
  tamanho?: keyof typeof TAMANHOS;
  /** Só use com `rotulo` quando a capa estiver sozinha, sem o nome da Banda por perto. */
  rotulo?: boolean;
}

export function Capa({ nome, estilos, tamanho = 'media', rotulo = false }: Props) {
  const d = descreverCapa(nome, estilos);
  return (
    <svg
      viewBox="0 0 100 100"
      role={rotulo ? 'img' : undefined}
      aria-label={rotulo ? `Capa de ${nome}` : undefined}
      aria-hidden={rotulo ? undefined : true}
      className={`block flex-none shadow-[0_2px_8px_rgba(0,0,0,0.22)] ${TAMANHOS[tamanho]}`}
    >
      <rect width="100" height="100" fill={d.cor1} />
      <g transform={`rotate(${d.giro} 50 50)`}><Forma forma={d.forma} a={d.cor1} b={d.cor2} /></g>
      <rect x="0" y="76" width="100" height="24" fill="#1C1B1F" opacity="0.78" />
      <text x="50" y="94" textAnchor="middle" fontSize="19" fontWeight="700" fill={CREME} className="font-display" letterSpacing="2">{d.iniciais}</text>
    </svg>
  );
}
