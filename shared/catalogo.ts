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

// Regiões do piloto (ADR 0005): as Regiões Administrativas do DF, com o Plano Piloto como opção única, mais o Entorno e Fora do DF.
export const REGIOES = [
  'Plano Piloto', 'Gama', 'Taguatinga', 'Brazlândia', 'Sobradinho', 'Planaltina', 'Paranoá', 'Núcleo Bandeirante',
  'Ceilândia', 'Guará', 'Cruzeiro', 'Samambaia', 'Santa Maria', 'São Sebastião', 'Recanto das Emas', 'Lago Sul',
  'Riacho Fundo', 'Lago Norte', 'Candangolândia', 'Águas Claras', 'Riacho Fundo II', 'Sudoeste/Octogonal', 'Varjão',
  'Park Way', 'SCIA/Estrutural', 'Sobradinho II', 'Jardim Botânico', 'Itapoã', 'SIA', 'Vicente Pires', 'Fercal',
  'Sol Nascente/Pôr do Sol', 'Arniqueira', 'Arapoanga', 'Água Quente', 'Entorno (GO)', 'Fora do DF'
] as const;

// Quanto o músico já toca. A Vaga também aceita "Qualquer nível", que é o padrão.
export const NIVEIS = ['Iniciante', 'Intermediário', 'Experiente'] as const;
export const NIVEL_QUALQUER = 'Qualquer nível';
export const NIVEIS_VAGA = [NIVEL_QUALQUER, ...NIVEIS] as const;
export const CIDADE_PILOTO = 'Brasília';

export const DECISOES_CANDIDATURA = ['pendente', 'aprovado', 'recusado'] as const;

export const TURNOS_DISPONIBILIDADE = ['Semana (manhã/tarde)', 'Semana à noite', 'Sábado', 'Domingo'] as const;

export type TurnoDisponibilidade = (typeof TURNOS_DISPONIBILIDADE)[number];

export type Regiao = (typeof REGIOES)[number];
export type Nivel = (typeof NIVEIS)[number];
export type NivelVaga = (typeof NIVEIS_VAGA)[number];
export type Intencao = (typeof INTENCOES)[number];
export type Instrumento = (typeof INSTRUMENTOS)[number];
export type Estilo = (typeof ESTILOS)[number];
export type TipoReferencia = (typeof TIPOS_REFERENCIA)[number];
export type MotivoDenuncia = keyof typeof MOTIVOS_DENUNCIA;
export type DecisaoCandidatura = (typeof DECISOES_CANDIDATURA)[number];
export type EstadoCandidatura = 'pendente' | 'aprovado' | 'recusado' | 'retirado' | 'vaga-fechada' | 'encerrado';
export type SituacaoAnuncio = 'no-mural' | 'pausado' | 'sem-vagas' | 'expirado' | 'removido' | 'suspenso';
export type EstadoIntegrante = 'sem-conta' | 'convidado' | 'aceito' | 'vinculado';
