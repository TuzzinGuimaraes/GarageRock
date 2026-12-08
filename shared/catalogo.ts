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

export const DECISOES_CANDIDATURA = ['pendente', 'aprovado', 'recusado'] as const;

export type Instrumento = (typeof INSTRUMENTOS)[number];
export type Estilo = (typeof ESTILOS)[number];
export type TipoReferencia = (typeof TIPOS_REFERENCIA)[number];
export type MotivoDenuncia = keyof typeof MOTIVOS_DENUNCIA;
export type DecisaoCandidatura = (typeof DECISOES_CANDIDATURA)[number];
export type EstadoCandidatura = 'pendente' | 'aprovado' | 'recusado' | 'retirado' | 'vaga-fechada' | 'encerrado';
export type SituacaoAnuncio = 'no-mural' | 'pausado' | 'sem-vagas' | 'expirado' | 'removido' | 'suspenso';
export type EstadoIntegrante = 'sem-conta' | 'convidado' | 'aceito' | 'vinculado';
