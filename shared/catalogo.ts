// Catálogo e constantes de domínio compartilhados entre API e PWA.
export const INSTRUMENTOS = [
  'Voz', 'Guitarra', 'Violão', 'Baixo', 'Bateria', 'Percussão', 'Teclado', 'Piano', 'Sanfona',
  'Cavaquinho', 'Pandeiro', 'Alfaia', 'Zabumba', 'Triângulo', 'Saxofone', 'Trompete', 'Trombone',
  'Flauta', 'Clarinete', 'Violino', 'Violoncelo', 'Contrabaixo acústico', 'Bandolim', 'Ukulele',
  'Gaita', 'DJ / eletrônicos', 'Outro'
] as const;

export const ESTILOS = [
  'Axé', 'Blues', 'Brega', 'Choro', 'Coco', 'Eletrônica', 'Erudita', 'Experimental', 'Forró',
  'Frevo', 'Funk', 'Gospel', 'Indie', 'Jazz', 'Manguebeat', 'Maracatu', 'Metal', 'MPB', 'Pagode',
  'Pop', 'Punk', 'Rap / hip-hop', 'Reggae', 'Rock', 'Samba', 'Sertanejo', 'Soul / R&B', 'Outro'
] as const;

export const TIPOS_REFERENCIA = ['referencia', 'gravacao'] as const;

export const MOTIVOS_DENUNCIA = {
  menoridade: 'Suspeita de menoridade',
  assedio: 'Assédio ou ofensa',
  golpe: 'Golpe ou spam',
  falso: 'Perfil ou anúncio falso',
  improprio: 'Conteúdo impróprio',
  outro: 'Outro motivo'
} as const;

// O que a pessoa veio fazer no app (ticket 10). Decide o primeiro caminho depois do cadastro.
export const INTENCOES = ['achar', 'completar', 'organizar'] as const;

export const ROTULOS_INTENCAO: Record<(typeof INTENCOES)[number], { titulo: string; texto: string }> = {
  achar: { titulo: 'Achar banda', texto: 'Quero ver as bandas que procuram alguém para tocar.' },
  completar: { titulo: 'Completar a minha', texto: 'Já tenho banda e faltam músicos. Vou abrir Vagas.' },
  organizar: { titulo: 'Organizar a minha', texto: 'Já tocamos juntos. Quero marcar ensaios e chamar a banda.' }
};

export const DECISOES_CANDIDATURA = ['pendente', 'aprovado', 'recusado'] as const;

export type Intencao = (typeof INTENCOES)[number];
export type Instrumento = (typeof INSTRUMENTOS)[number];
export type Estilo = (typeof ESTILOS)[number];
export type TipoReferencia = (typeof TIPOS_REFERENCIA)[number];
export type MotivoDenuncia = keyof typeof MOTIVOS_DENUNCIA;
export type DecisaoCandidatura = (typeof DECISOES_CANDIDATURA)[number];
export type EstadoCandidatura = 'pendente' | 'aprovado' | 'recusado' | 'retirado' | 'vaga-fechada' | 'encerrado';
export type SituacaoAnuncio = 'no-mural' | 'pausado' | 'sem-vagas' | 'expirado' | 'removido' | 'suspenso';
export type EstadoIntegrante = 'sem-conta' | 'convidado' | 'aceito' | 'vinculado';
