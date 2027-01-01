// Tipos de resposta da API compartilhados entre servidor e cliente React.
import type { DecisaoCandidatura, EstadoCandidatura, EstadoIntegrante, Intencao, Nivel, NivelVaga, Regiao, SituacaoAnuncio, TipoReferencia, TurnoDisponibilidade } from './catalogo.js';
import type { ExpedienteDia } from './escola-agenda.js';
import type { COMPARECIMENTOS_RESERVA, FILTROS_CONTAS_ADMIN, ORIGENS_ERRO, STATUS_MUSICA } from './schemas.js';
export type { DecisaoCandidatura, EstadoCandidatura, EstadoIntegrante, Intencao, Nivel, NivelVaga, Regiao, SituacaoAnuncio, TipoReferencia, TurnoDisponibilidade, ExpedienteDia };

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

export type FaixaEtaria = 'adulto' | 'menor';

export interface UsuarioPublico extends UsuarioCurto {
  papel: 'usuario' | 'admin';
  /** 'adulto' (18+) ou 'menor' (Conta juvenil sob guarda da Escola parceira, ADR 0011). */
  faixaEtaria: FaixaEtaria;
  /** Verdadeiro quando o usuário é Gestor ativo de ao menos uma Escola parceira ativa. */
  ehGestorEscola: boolean;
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
  /** Exposto apenas ao Líder para integrantes vinculados (ex.: transferir liderança). */
  usuarioId?: number;
  estado?: EstadoIntegrante;
  papel?: PapelIntegrante;
}

export interface RespostaTransferirLideranca {
  ok: true;
  novoLider: { id: number; nome: string };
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
  | 'enquete-cancelada'
  | 'reserva-solicitada'
  | 'reserva-aprovada'
  | 'reserva-recusada'
  | 'reserva-sugestao-aceita'
  | 'banda-criada-escola'
  | 'lideranca-transferida';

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

export type StatusMusica = (typeof STATUS_MUSICA)[number];

export interface LinkMusica {
  url: string;
  rotulo: string;
}

export interface MusicaNaPauta {
  id: number;
  titulo: string;
  artista: string;
  tom: string;
  status: StatusMusica;
  links: LinkMusica[];
}

export interface MusicaRepertorio extends MusicaNaPauta {
  anuncioId: number;
  autorId: number;
  autorNome: string;
  podeRemover: boolean;
  criadaEm: number;
  atualizadaEm: number;
}

export interface RespostaRepertorio {
  musicas: MusicaRepertorio[];
  resumo: {
    total: number;
    paraTirar: number;
    ensaiando: number;
    prontas: number;
  };
}

export interface EnsaioNota {
  id: number;
  autorId: number;
  autorNome: string;
  momento: MomentoNota;
  texto: string;
  concluido: boolean;
  musica?: MusicaNaPauta | null;
  criadoEm: number;
}

export type StatusReservaSala = 'pendente' | 'aprovada' | 'recusada';

export interface SugestaoHorarioReserva {
  id: number;
  salaId: number;
  salaNome: string;
  dataInicio: number;
  duracaoMin: number;
  aceitaEm: number | null;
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
  /** Reserva de sala em Escola parceira (opcional). */
  salaId?: number | null;
  salaNome?: string | null;
  escolaNome?: string | null;
  reservaStatus?: StatusReservaSala | null;
  reservaJustificativa?: string | null;
  sugestoesHorario?: SugestaoHorarioReserva[];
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

// ---------------- Escola parceira (Painel /escola) ----------------

export interface EscolaResumo {
  id: number;
  nome: string;
  regiao: Regiao;
  endereco: string;
  contato: string;
  ativa: boolean;
  criadaEm: number;
}

export interface GestorEscola {
  usuarioId: number;
  nome: string;
  email: string;
  criadoEm: number;
}

export interface EscolaAdmin extends EscolaResumo {
  gestores: GestorEscola[];
  totalAlunos: number;
}

export interface AlunoEscola {
  usuarioId: number;
  nome: string;
  email: string;
  faixaEtaria: FaixaEtaria;
  responsavelNome: string | null;
  responsavelContato: string | null;
  consentimentoResponsavelEm: number | null;
  instrumentos: string[];
  nivel: Nivel | null;
  disponibilidade: TurnoDisponibilidade[];
  estouDisponivelAtivo: boolean;
  bandas: { id: number; titulo: string }[];
  vinculadoEm: number;
}

export interface BloqueioSala {
  id: number;
  salaId: number;
  tipo: 'semanal' | 'pontual';
  motivo: string;
  diaSemana: number | null;
  horaInicioMin: number | null;
  horaFimMin: number | null;
  inicioEm: number | null;
  fimEm: number | null;
  criadoEm: number;
}

export type ComparecimentoReserva = (typeof COMPARECIMENTOS_RESERVA)[number];

export interface RespostaComparecimentoReserva {
  id: number;
  comparecimento: ComparecimentoReserva | null;
  comparecimentoObs: string | null;
  comparecimentoEm: number | null;
}

export interface SalaEscola {
  id: number;
  escolaId: number;
  nome: string;
  capacidade: number | null;
  equipamentos: string;
  expediente: ExpedienteDia[];
  ativa: boolean;
  horasMes: number;
  horasEfetivasMes: number;
  ensaiosMes: number;
  compareceramMes: number;
  faltasMes: number;
  bloqueios: BloqueioSala[];
  criadaEm: number;
}

export interface SalaParaMusico {
  id: number;
  escolaId: number;
  escolaNome: string;
  nome: string;
  capacidade: number | null;
  equipamentos: string;
  expediente: ExpedienteDia[];
  bloqueios: BloqueioSala[];
  ocupados: { dataInicio: number; duracaoMin: number }[];
}

export interface ReservaEscola {
  id: number;
  bandaId: number;
  bandaTitulo: string;
  titulo: string;
  salaId: number;
  salaNome: string;
  dataInicio: number;
  duracaoMin: number;
  solicitanteId: number;
  solicitanteNome: string;
  alunosEscola: number;
  externos: number;
  contemMenores: boolean;
  status: StatusReservaSala;
  justificativa: string | null;
  sugestoes: SugestaoHorarioReserva[];
  conflitos: string[];
  comparecimento: ComparecimentoReserva | null;
  comparecimentoObs: string | null;
  comparecimentoEm: number | null;
  faltasRecentesBanda: number;
  criadoEm: number;
}

export interface AlunoDisponivelEscola {
  usuarioId: number;
  nome: string;
  instrumentos: string[];
  nivel: Nivel;
  disponibilidade: TurnoDisponibilidade[];
  frase: string;
}

export interface VisaoGeralEscola {
  escola: EscolaResumo;
  mesIso: string;
  mesReferencia: string;
  metricas: {
    totalAlunos: number;
    alunosAdultos: number;
    alunosMenores: number;
    alunosEmBandas: number;
    bandasComAlunos: number;
    ensaiosMesTotal: number;
    ensaiosRealizadosMes: number;
    ensaiosAprovadosMes: number;
    ensaiosPendentesMes: number;
    ensaiosRecusadosMes: number;
    ensaiosCompareceramMes: number;
    ensaiosNaoCompareceramMes: number;
    ensaiosSemRegistroMes: number;
    taxaComparecimentoMes: number | null;
    salasAtivas: number;
    salasTotal: number;
    horasReservadasMes: number;
    horasEfetivasMes: number;
  };
  usoPorSala: {
    salaId: number;
    nome: string;
    ativa: boolean;
    horasMes: number;
    horasEfetivasMes: number;
    ensaiosMes: number;
    compareceramMes: number;
    faltasMes: number;
  }[];
  pendentes: ReservaEscola[];
  pendentesComparecimento: number;
  reservasMes: ReservaEscola[];
  alunosDisponiveis: AlunoDisponivelEscola[];
}

export type StatusImportacaoLinha = 'criado' | 'vinculado' | 'erro';

export interface LinhaResultadoImportacao {
  linha: number;
  nome: string;
  email: string;
  faixaEtaria: FaixaEtaria;
  status: StatusImportacaoLinha;
  senhaTemporaria?: string;
  motivo?: string;
}

export interface ResultadoImportacaoLote {
  resumo: {
    total: number;
    criados: number;
    vinculados: number;
    erros: number;
  };
  validadeDias: number;
  linhas: LinhaResultadoImportacao[];
}

export interface IntegranteBandaEscola {
  usuarioId: number;
  nome: string;
  instrumento: string;
  faixaEtaria: FaixaEtaria;
  papel: PapelIntegrante;
}

export interface BandaEscola {
  id: number;
  titulo: string;
  estilos: string[];
  lider: { usuarioId: number; nome: string };
  integrantesEscola: IntegranteBandaEscola[];
  totalIntegrantes: number;
  contemMenores: boolean;
  fechada: boolean;
  repertorio: {
    total: number;
    prontas: number;
  };
  faltasRecentes90d: number;
  proximoEnsaio: {
    id: number;
    titulo: string;
    dataInicio: number;
    salaNome: string | null;
    reservaStatus: StatusReservaSala | null;
  } | null;
}

export interface AgendaSemanaEscola {
  inicioSemanaIso: string;
  dias: { diaSemana: number; iso: string }[];
  salas: { id: number; nome: string; ativa: boolean }[];
  bloqueios: (BloqueioSala & { salaNome: string })[];
  reservas: ReservaEscola[];
}

// ---------------- Painel operacional do Admin (/admin) ----------------

export type OrigemErro = (typeof ORIGENS_ERRO)[number];
export type FiltroContasAdmin = (typeof FILTROS_CONTAS_ADMIN)[number];

export interface SemanaMetricasAdmin {
  inicio: number;
  segunda: string;
  parcial: boolean;
  bandasAtivas: number;
  cadastros: number;
  bandasCriadas: number;
  anunciosComConversaDosDoisLados: number;
  ensaiosRealizados: number;
}

export interface VisaoGeralAdmin {
  usuarios: {
    total: number;
    adultos: number;
    menores: number;
    suspensos: number;
  };
  escolas: {
    ativas: number;
    total: number;
    alunosVinculados: number;
  };
  denunciasAbertas: number;
  erros24h: {
    ocorrencias: number;
    assinaturas: number;
  };
  semanas: SemanaMetricasAdmin[];
}

export interface ContaAdmin {
  id: number;
  nome: string;
  email: string;
  papel: 'usuario' | 'admin';
  faixaEtaria: FaixaEtaria;
  suspensa: boolean;
  suspensoEm: number | null;
  criadoEm: number;
  escolas: { id: number; nome: string; papel: 'aluno' | 'gestor' }[];
}

export interface RespostaContasAdmin {
  contas: ContaAdmin[];
  total: number;
  temMais: boolean;
}

export interface RespostaSenhaTemporariaAdmin {
  senhaTemporaria: string;
  expiraEm: number;
}

export interface ErroAppAdmin {
  id: number;
  assinatura: string;
  origem: OrigemErro;
  requestId: string | null;
  rota: string;
  metodo: string;
  status: number | null;
  mensagem: string;
  pilha: string;
  ocorrencias: number;
  primeiroEm: number;
  ultimoEm: number;
}
