// Tipos de resposta da API compartilhados entre servidor e cliente React.
import type { DecisaoCandidatura, EstadoCandidatura, EstadoIntegrante, Intencao, Nivel, NivelVaga, Regiao, SituacaoAnuncio, TipoReferencia } from './catalogo.js';
export type { DecisaoCandidatura, EstadoCandidatura, EstadoIntegrante, Intencao, Nivel, NivelVaga, Regiao, SituacaoAnuncio, TipoReferencia };

export interface Referencia {
  tipo: TipoReferencia;
  url: string;
  titulo: string;
}

export interface UsuarioCurto {
  id: number;
  nome: string;
  instrumentos: string[];
  temFoto: boolean;
  fotoVersao: number;
}

export interface UsuarioPublico extends UsuarioCurto {
  papel: 'usuario' | 'admin';
  /** Vazia em contas antigas: o app pergunta uma vez. */
  intencao: Intencao | null;
  /** Vazios em contas antigas: o app convida a completar. */
  regiao: Regiao | null;
  nivel: Nivel | null;
}

export interface RespostaSessao {
  usuario: UsuarioPublico | null;
  trocaDeSenhaObrigatoria: boolean;
}

export interface PerfilPublico extends UsuarioCurto {
  descricao: string;
  experiencia: string;
  referencias: Referencia[];
  souEu?: boolean;
  bloqueado?: boolean;
}

export interface PerfilMeu extends PerfilPublico {
  email: string;
  intencao: Intencao | null;
  regiao: Regiao | null;
  nivel: Nivel | null;
}

export interface VagaAberta {
  id: number;
  instrumento: string;
  nivel: NivelVaga;
}

export interface VagaGestao extends VagaAberta {
  aberta: boolean;
}

export type PapelIntegrante = 'lider' | 'integrante';
export type StatusPresenca = 'pendente' | 'confirmado' | 'recusado';
export type MomentoNota = 'pauta' | 'pos_ensaio';

export interface IntegrantePublico {
  id: number;
  instrumento: string;
  nome: string;
  perfilId?: number;
  estado?: EstadoIntegrante;
  papel?: PapelIntegrante;
}

export interface AnuncioResumo {
  id: number;
  titulo: string;
  estilos: string[];
  objetivo: string;
  frequencia: string;
  /** Região da Banda; vazia em Anúncio antigo. */
  regiao: Regiao | null;
  vagasAbertas: VagaAberta[];
  formacaoAberta: boolean;
  jaTem: string[];
  publicadoEm: number;
  autor: { id: number; nome: string };
}

export interface MeuContato {
  id: number;
  ativos: (number | null)[];
  instrumentosOferecidos: string[];
  decisao: DecisaoCandidatura;
  estadoCandidatura: EstadoCandidatura;
  encerrado: boolean;
}

export interface AnuncioDetalhe extends AnuncioResumo {
  descricao: string;
  objetivo: string;
  frequencia: string;
  horarios: string;
  referencias: Referencia[];
  situacao: SituacaoAnuncio;
  souAutor: boolean;
  autor: {
    id: number;
    nome: string;
    instrumentos?: string[];
    temFoto?: boolean;
    fotoVersao?: number;
  };
  integrantes: IntegrantePublico[];
  vagas?: VagaGestao[];
  meuContato?: MeuContato | null;
  podeVerAutor?: boolean;
}

export interface MeuAnuncio extends AnuncioResumo {
  estado: SituacaoAnuncio;
  visivel: boolean;
  confirmar: boolean;
  confirmarAte: number;
  pausado: boolean;
  removido: boolean;
  vagas: VagaGestao[];
  meuPapel?: PapelIntegrante;
  totalIntegrantes?: number;
}

export interface Vinculo {
  id: number;
  anuncioId: number;
  titulo: string;
  instrumento: string;
  estado: EstadoIntegrante;
  aparecer: boolean;
}

export interface CandidatoResumo {
  contatoId: number;
  usuario: UsuarioCurto;
  ativos: { vagaId: number | null; instrumento: string | null }[];
  instrumentosOferecidos: string[];
  decisao: DecisaoCandidatura;
  estadoCandidatura: EstadoCandidatura;
  encerrado: boolean;
  /** Há um Ensaio de Tryout marcado e não cancelado para este Candidato. */
  comTryout: boolean;
}

export type EventoConversa =
  | { tipo: 'interesse' | 'retirada'; em: number; de: number; instrumentos: string[] }
  | { tipo: 'mensagem'; id: number; de: number; texto: string; em: number };

export interface ConversaResumo {
  id: number;
  anuncio: { id: number; titulo: string; formacaoAberta: boolean };
  souAutor: boolean;
  outro: UsuarioCurto;
  ativos: (string | null)[];
  instrumentosOferecidos: string[];
  decisao: DecisaoCandidatura;
  estadoCandidatura: EstadoCandidatura;
  ultima: { de: number; texto: string; em: number } | null;
  naoLidos: number;
  encerrado: boolean;
  em: number;
}

export interface ProximoEnsaioResumo {
  id: number;
  titulo: string;
  dataInicio: number;
  duracaoMin: number;
  localTexto: string;
  instrumentos: string[];
  status: StatusPresenca;
  meuStatus: StatusPresenca;
}

export interface ConversaDetalhe {
  id: number;
  anuncio: { id: number; titulo: string; situacao: SituacaoAnuncio; formacaoAberta: boolean };
  souAutor: boolean;
  outro: UsuarioCurto;
  ativos: (string | null)[];
  instrumentosOferecidos: string[];
  porVaga: boolean;
  decisao: DecisaoCandidatura;
  decididoEm: number | null;
  estadoCandidatura: EstadoCandidatura;
  eventos: EventoConversa[];
  encerrado: 'eu' | 'outro' | null;
  bloqueio: 'eu' | 'outro' | null;
  proximoEnsaio?: ProximoEnsaioResumo | null;
}

export interface Aviso {
  id: number;
  tipo: 'interesse' | 'decisao' | 'convite' | 'ensaio';
  contatoId: number | null;
  anuncioId: number | null;
  ensaioId?: number | null;
  ensaio?: ProximoEnsaioResumo | null;
  de: UsuarioCurto;
  resumo: string;
  titulo: string;
  lido: boolean;
  em: number;
}

export interface Contagens {
  naoLidos: number;
  conversasNaoLidas: number;
  ensaiosPendentes?: number;
}

export interface Bloqueado {
  id: number;
  nome: string;
}

export interface ConviteDetalhe {
  instrumento: string;
  nome: string;
  anuncio: { id: number; titulo: string };
  autor: string;
  souAutor: boolean;
}

export interface ConviteBandaDetalhe {
  anuncio: { id: number; titulo: string; estilos: string[] };
  autor: string;
  souAutor: boolean;
  jaIntegrante: boolean;
}

export interface EnsaioParticipante {
  usuarioId: number;
  nome: string;
  temFoto: boolean;
  fotoVersao: number;
  contatoId: number | null;
  tipo: 'integrante' | 'candidato';
  instrumentos: string[];
  status: StatusPresenca;
  respondidoEm: number | null;
}

export interface EnsaioNota {
  id: number;
  autorId: number;
  autorNome: string;
  momento: MomentoNota;
  texto: string;
  concluido: boolean;
  criadoEm: number;
}

export interface Ensaio {
  id: number;
  banda: { id: number; titulo: string };
  criadorId: number;
  titulo: string;
  dataInicio: number;
  duracaoMin: number;
  localTexto: string;
  observacoes: string;
  criadoEm: number;
  meuTipo: 'integrante' | 'candidato';
  meuStatus: StatusPresenca;
  podeGerir: boolean;
  podeCancelar: boolean;
  participantes: EnsaioParticipante[];
  notas: EnsaioNota[];
}

export interface DenunciaAdmin {
  id: number;
  alvoTipo: 'perfil' | 'anuncio' | 'mensagem';
  alvoId: number;
  motivo: string;
  detalhe: string;
  registro: Record<string, unknown>;
  criadaEm: number;
  estado: 'aberta' | 'resolvida';
  resolucao: string | null;
  denunciante: string;
  alvoUsuario: { id: number; nome: string; suspenso: boolean } | null;
  anuncioRemovido?: boolean;
  outrasDenuncias: number;
}
