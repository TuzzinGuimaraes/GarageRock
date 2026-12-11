// Tipos de resposta da API compartilhados entre servidor e cliente React.
import type { DecisaoCandidatura, EstadoCandidatura, EstadoIntegrante, Intencao, Nivel, NivelVaga, Regiao, SituacaoAnuncio, TipoReferencia, TurnoDisponibilidade } from './catalogo.js';
export type { DecisaoCandidatura, EstadoCandidatura, EstadoIntegrante, Intencao, Nivel, NivelVaga, Regiao, SituacaoAnuncio, TipoReferencia, TurnoDisponibilidade };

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
  /** "Avise-me de vagas": Aviso quando abre uma Vaga compatível. */
  alertaVagas: boolean;
  /** Turnos habituais de ensaio escolhidos pelo músico (opcional). */
  disponibilidade: TurnoDisponibilidade[];
}

export interface RespostaSessao {
  usuario: UsuarioPublico | null;
  trocaDeSenhaObrigatoria: boolean;
}

export interface RespostaOutrasSessoes {
  outras: number;
}

export interface RespostaEncerrarSessoes {
  encerradas: number;
}

export interface PerfilPublico extends UsuarioCurto {
  descricao: string;
  experiencia: string;
  disponibilidade: TurnoDisponibilidade[];
  referencias: Referencia[];
  souEu?: boolean;
  bloqueado?: boolean;
}

export interface PerfilMeu extends PerfilPublico {
  email: string;
  intencao: Intencao | null;
  regiao: Regiao | null;
  nivel: Nivel | null;
  alertaVagas: boolean;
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
  /** Turnos habituais de ensaio da Banda (opcional). */
  disponibilidade: TurnoDisponibilidade[];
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

/** De onde veio a Candidatura: o músico se candidatou ou a Banda o convidou pelo Estou disponível. */
export type OrigemCandidatura = 'candidatura' | 'convite';

/** A oferta Estou disponível de quem está na sessão. */
export interface EstouDisponivel {
  instrumentos: string[];
  nivel: Nivel;
  regiao: Regiao;
  disponibilidade: TurnoDisponibilidade[];
  frase: string;
  pausado: boolean;
  /** 30 dias sem confirmar: as Bandas deixam de ver até "Ainda estou procurando". */
  expirada: boolean;
  /** A partir de 23 dias sem confirmar, o Início pede a confirmação. */
  pedirConfirmacao: boolean;
  confirmadoEm: number;
  expiraEm: number;
  criadoEm: number;
}

/** Músico com Estou disponível para uma Vaga, como o Líder vê. */
export interface MusicoDisponivel {
  usuario: UsuarioCurto;
  instrumentos: string[];
  nivel: Nivel;
  regiao: Regiao;
  disponibilidade: TurnoDisponibilidade[];
  frase: string;
  confirmadoEm: number;
  /** Candidatura dele neste Anúncio, se já existe: o convite a reaproveita. */
  contatoId: number | null;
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
  origem: OrigemCandidatura;
}

export type EventoConversa =
  | { tipo: 'interesse' | 'retirada'; em: number; de: number; instrumentos: string[] }
  /** A Banda convidou o músico pelo Estou disponível (`de` é o Líder). */
  | { tipo: 'convite'; em: number; de: number; instrumentos: string[] }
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
  origem: OrigemCandidatura;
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
  origem: OrigemCandidatura;
}

export type TipoAviso = 'interesse' | 'decisao' | 'convite' | 'ensaio' | 'vaga';

/** O que aconteceu, gravado no Aviso pelo módulo Avisos (ticket 15). Avisos mais antigos não têm evento. */
export type EventoAviso =
  | 'candidatura'
  | 'convite-estou-disponivel'
  | 'candidatura-aprovada'
  | 'candidatura-recusada'
  | 'candidatura-reaberta'
  | 'convite-de-formacao-aceito'
  | 'entrou-pelo-link-da-banda'
  | 'efetivado'
  | 'vaga-nova'
  | 'ensaio-marcado'
  | 'tryout'
  | 'ensaio-cancelado'
  | 'presenca'
  | 'lembrete'
  | 'serie-marcada'
  | 'serie-cancelada'
  | 'enquete-aberta'
  | 'enquete-confirmada'
  | 'enquete-cancelada';

export interface Aviso {
  id: number;
  tipo: TipoAviso;
  evento: EventoAviso | null;
  /** Para onde o Aviso leva (o mesmo destino do push). */
  url: string;
  contatoId: number | null;
  anuncioId: number | null;
  ensaioId?: number | null;
  ensaio?: ProximoEnsaioResumo | null;
  /** Aviso de tipo `vaga`: a Vaga que abriu, como está agora, e a Região da Banda. */
  vaga?: VagaGestao | null;
  regiao?: Regiao | null;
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

/** Link da banda: aberto também sem conta, só com dados públicos da Banda (ticket 14). */
export interface ConviteBandaDetalhe {
  anuncio: { id: number; titulo: string; estilos: string[]; regiao: Regiao | null };
  autor: string;
  /** Formação pública: quem toca o quê, como aparece no Anúncio. */
  formacao: { instrumento: string; nome: string }[];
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
  /** Ocorrência de um Ensaio que se repete toda semana, numa série que continua (ticket 16). */
  repete: boolean;
  /** A série da ocorrência, quando `repete`: a tela agrupa as ocorrências da mesma série. */
  serieId: number | null;
  participantes: EnsaioParticipante[];
  notas: EnsaioNota[];
  /** Só no próximo Ensaio da Banda, para Integrantes: os itens de Pauta não concluídos do último que já passou. */
  pendencias: PendenciasDaPauta | null;
}

export interface PendenciasDaPauta {
  ensaio: { id: number; titulo: string; dataInicio: number };
  itens: EnsaioNota[];
}

/** Editar ou cancelar uma ocorrência de um Ensaio que se repete vale "Só este" ou "Este e os próximos". */
export type AlcanceEnsaio = 'so-este' | 'este-e-proximos';

export type VotoEnquete = 'posso' | 'nao_posso';

export interface EnqueteOpcaoVoto {
  usuarioId: number;
  nome: string;
  voto: VotoEnquete;
}

export interface EnqueteOpcao {
  id: number;
  dataInicio: number;
  ordem: number;
  posso: number;
  naoPosso: number;
  meuVoto: VotoEnquete | null;
  votos: EnqueteOpcaoVoto[];
}

export interface EnqueteEnsaio {
  id: number;
  banda: { id: number; titulo: string };
  criadorId: number;
  criadorNome: string;
  titulo: string;
  duracaoMin: number;
  localTexto: string;
  observacoes: string;
  criadoEm: number;
  podeEncerrar: boolean;
  ehTryout: boolean;
  candidatos: { usuarioId: number; nome: string; instrumentos: string[] }[];
  opcoes: EnqueteOpcao[];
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
