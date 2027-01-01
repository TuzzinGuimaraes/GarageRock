// Schema Drizzle ORM espelhando exatamente as tabelas do Postgres (Neon / PGlite).
import { pgTable, bigserial, bigint, text, integer, smallint, customType, primaryKey, type AnyPgColumn } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea'
});

export const usuarios = pgTable('usuarios', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  email: text('email').notNull().unique(),
  senhaHash: text('senha_hash'),
  nome: text('nome').notNull(),
  instrumentos: text('instrumentos').notNull(),
  cidade: text('cidade').notNull().default(''),
  descricao: text('descricao').notNull().default(''),
  experiencia: text('experiencia').notNull().default(''),
  referencias: text('referencias').notNull().default('[]'),
  foto: bytea('foto'),
  fotoTipo: text('foto_tipo'),
  fotoAtualizadaEm: bigint('foto_atualizada_em', { mode: 'number' }).notNull().default(0),
  maiorIdadeEm: bigint('maior_idade_em', { mode: 'number' }).notNull(),
  codigoHash: text('codigo_hash'),
  papel: text('papel').notNull().default('usuario'),
  suspensoEm: bigint('suspenso_em', { mode: 'number' }),
  senhaTempHash: text('senha_temp_hash'),
  senhaTempExpira: bigint('senha_temp_expira', { mode: 'number' }),
  intencao: text('intencao'),
  regiao: text('regiao'),
  nivel: text('nivel'),
  /** "Avise-me de vagas" (ticket 13). Desligado por padrão. */
  alertaVagas: smallint('alerta_vagas').notNull().default(0),
  /** Último push de vagas: no máximo um a cada 24 horas. */
  ultimoPushVagasEm: bigint('ultimo_push_vagas_em', { mode: 'number' }),
  disponibilidade: text('disponibilidade').notNull().default('[]'),
  /** 'adulto' (18+) ou 'menor' (Conta juvenil sob guarda da Escola parceira, ADR 0011). */
  faixaEtaria: text('faixa_etaria').notNull().default('adulto'),
  responsavelNome: text('responsavel_nome'),
  responsavelContato: text('responsavel_contato'),
  consentimentoResponsavelEm: bigint('consentimento_responsavel_em', { mode: 'number' }),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
});

export const sessoes = pgTable('sessoes', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  restrita: smallint('restrita').notNull().default(0),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull(),
  expiraEm: bigint('expira_em', { mode: 'number' }).notNull()
});

export const anuncios = pgTable('anuncios', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  autorId: bigint('autor_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  tipo: text('tipo').notNull().default('musico'),
  titulo: text('titulo').notNull(),
  cidade: text('cidade').notNull().default(''),
  cidadeNorm: text('cidade_norm').notNull().default(''),
  bairro: text('bairro').notNull().default(''),
  regiao: text('regiao'),
  estilos: text('estilos').notNull(),
  descricao: text('descricao').notNull(),
  objetivo: text('objetivo').notNull(),
  frequencia: text('frequencia').notNull(),
  horarios: text('horarios').notNull().default(''),
  disponibilidade: text('disponibilidade').notNull().default('[]'),
  referencias: text('referencias').notNull().default('[]'),
  formacaoAberta: smallint('formacao_aberta').notNull().default(0),
  oferece: text('oferece').notNull().default('[]'),
  pausado: smallint('pausado').notNull().default(0),
  conviteBandaHash: text('convite_banda_hash').unique(),
  removidoEm: bigint('removido_em', { mode: 'number' }),
  publicadoEm: bigint('publicado_em', { mode: 'number' }).notNull(),
  atualizadoEm: bigint('atualizado_em', { mode: 'number' }).notNull()
});

export const vagas = pgTable('vagas', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).notNull().references(() => anuncios.id, { onDelete: 'cascade' }),
  instrumento: text('instrumento').notNull(),
  nivel: text('nivel').notNull().default('Qualquer nível'),
  aberta: smallint('aberta').notNull().default(1),
  ordem: integer('ordem').notNull()
});

export const integrantes = pgTable('integrantes', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).notNull().references(() => anuncios.id, { onDelete: 'cascade' }),
  instrumento: text('instrumento').notNull(),
  nome: text('nome').notNull(),
  usuarioId: bigint('usuario_id', { mode: 'number' }).references(() => usuarios.id),
  estado: text('estado').notNull().default('sem-conta'),
  papel: text('papel').notNull().default('integrante'),
  conviteHash: text('convite_hash').unique(),
  aparecer: smallint('aparecer').notNull().default(0),
  ordem: integer('ordem').notNull()
});

export const contatos = pgTable('contatos', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).notNull().references(() => anuncios.id),
  interessadoId: bigint('interessado_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull(),
  encerradoPor: bigint('encerrado_por', { mode: 'number' }).references(() => usuarios.id),
  encerradoEm: bigint('encerrado_em', { mode: 'number' }),
  decisao: text('decisao').notNull().default('pendente'),
  decididoEm: bigint('decidido_em', { mode: 'number' }),
  instrumentosOferecidos: text('instrumentos_oferecidos').notNull().default('[]'),
  lidoAutorMsgId: bigint('lido_autor_msg_id', { mode: 'number' }).notNull().default(0),
  lidoInteressadoMsgId: bigint('lido_interessado_msg_id', { mode: 'number' }).notNull().default(0),
  /** `convite`: a Banda criou a Candidatura a partir do Estou disponível do músico. */
  origem: text('origem').notNull().default('candidatura')
});

// Estou disponível: uma oferta por pessoa. Expirada é derivada de `confirmadoEm` na leitura.
export const estouDisponivel = pgTable('estou_disponivel', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().unique().references(() => usuarios.id, { onDelete: 'cascade' }),
  instrumentos: text('instrumentos').notNull(),
  nivel: text('nivel').notNull(),
  regiao: text('regiao').notNull(),
  disponibilidade: text('disponibilidade').notNull().default('[]'),
  frase: text('frase').notNull().default(''),
  pausado: smallint('pausado').notNull().default(0),
  confirmadoEm: bigint('confirmado_em', { mode: 'number' }).notNull(),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
});

export const interesses = pgTable('interesses', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  contatoId: bigint('contato_id', { mode: 'number' }).notNull().references(() => contatos.id),
  vagaId: bigint('vaga_id', { mode: 'number' }).references(() => vagas.id),
  ativo: smallint('ativo').notNull().default(1),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull(),
  encerradoEm: bigint('encerrado_em', { mode: 'number' }),
  motivoFim: text('motivo_fim')
});

export const mensagens = pgTable('mensagens', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  contatoId: bigint('contato_id', { mode: 'number' }).notNull().references(() => contatos.id),
  autorId: bigint('autor_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  texto: text('texto').notNull(),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull()
});

export const avisos = pgTable('avisos', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  tipo: text('tipo').notNull(),
  contatoId: bigint('contato_id', { mode: 'number' }).references(() => contatos.id),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).references(() => anuncios.id),
  ensaioId: bigint('ensaio_id', { mode: 'number' }).references(() => ensaios.id, { onDelete: 'cascade' }),
  /** Aviso de tipo `vaga`: a Vaga que abriu. */
  vagaId: bigint('vaga_id', { mode: 'number' }).references(() => vagas.id, { onDelete: 'cascade' }),
  deId: bigint('de_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  /** Texto pronto: o que o código anterior ao módulo Avisos lê. Os Avisos novos gravam o texto da emissão; a leitura
   * monta de novo pelo `evento` e só usa este como reserva. */
  resumo: text('resumo').notNull().default(''),
  /** O que aconteceu (`EventoAviso`); o texto sai daqui na leitura. Vazio nos Avisos antigos. */
  evento: text('evento'),
  /** O que o evento precisa além das referências (instrumentos, resposta de Presença), em JSON. */
  dados: text('dados').notNull().default('{}'),
  lido: smallint('lido').notNull().default(0),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
});

export const bloqueios = pgTable('bloqueios', {
  bloqueadorId: bigint('bloqueador_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  bloqueadoId: bigint('bloqueado_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
}, t => [primaryKey({ columns: [t.bloqueadorId, t.bloqueadoId] })]);

export const denuncias = pgTable('denuncias', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  denuncianteId: bigint('denunciante_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  alvoTipo: text('alvo_tipo').notNull(),
  alvoId: bigint('alvo_id', { mode: 'number' }).notNull(),
  alvoUsuarioId: bigint('alvo_usuario_id', { mode: 'number' }).references(() => usuarios.id),
  motivo: text('motivo').notNull(),
  detalhe: text('detalhe').notNull().default(''),
  registro: text('registro').notNull(),
  estado: text('estado').notNull().default('aberta'),
  resolucao: text('resolucao'),
  resolvidaPor: bigint('resolvida_por', { mode: 'number' }).references(() => usuarios.id),
  resolvidaEm: bigint('resolvida_em', { mode: 'number' }),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull()
});

export const pushAssinaturas = pgTable('push_assinaturas', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  sessaoId: bigint('sessao_id', { mode: 'number' }).notNull().references(() => sessoes.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull()
});

export const tentativas = pgTable('tentativas', {
  chave: text('chave').primaryKey(),
  inicio: bigint('inicio', { mode: 'number' }).notNull(),
  n: integer('n').notNull(),
  expiraEm: bigint('expira_em', { mode: 'number' })
});

export const errosApp = pgTable('erros_app', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  assinatura: text('assinatura').notNull().unique(),
  origem: text('origem').notNull(),
  requestId: text('request_id'),
  rota: text('rota').notNull().default(''),
  metodo: text('metodo').notNull().default(''),
  status: integer('status'),
  mensagem: text('mensagem').notNull(),
  pilha: text('pilha').notNull().default(''),
  usuarioId: bigint('usuario_id', { mode: 'number' }).references(() => usuarios.id, { onDelete: 'set null' }),
  ocorrencias: integer('ocorrencias').notNull().default(1),
  primeiroEm: bigint('primeiro_em', { mode: 'number' }).notNull(),
  ultimoEm: bigint('ultimo_em', { mode: 'number' }).notNull(),
  ultimoAlertaEm: bigint('ultimo_alerta_em', { mode: 'number' })
});

export const migracoes = pgTable('migracoes', {
  versao: integer('versao').primaryKey(),
  aplicadaEm: bigint('aplicada_em', { mode: 'number' }).notNull()
});

export const ensaios = pgTable('ensaios', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).notNull().references(() => anuncios.id, { onDelete: 'cascade' }),
  criadorId: bigint('criador_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  titulo: text('titulo').notNull(),
  dataInicio: bigint('data_inicio', { mode: 'number' }).notNull(),
  duracaoMin: integer('duracao_min').notNull().default(120),
  localTexto: text('local_texto').notNull().default(''),
  observacoes: text('observacoes').notNull().default(''),
  canceladoEm: bigint('cancelado_em', { mode: 'number' }),
  /** Quando a rotina mandou o lembrete da véspera; mudar a data apaga, para o lembrete valer para a data nova. */
  lembreteEnviadoEm: bigint('lembrete_enviado_em', { mode: 'number' }),
  /** Ocorrência de um Ensaio que se repete (ticket 16): a série e a semana dela (0 = primeira). Vazio no avulso. */
  serieId: bigint('serie_id', { mode: 'number' }).references(() => ensaioSeries.id, { onDelete: 'set null' }),
  serieOrdem: integer('serie_ordem'),
  salaId: bigint('sala_id', { mode: 'number' }).references(() => escolaSalas.id, { onDelete: 'set null' }),
  reservaStatus: text('reserva_status'),
  reservaJustificativa: text('reserva_justificativa'),
  reservaDecididaPor: bigint('reserva_decidida_por', { mode: 'number' }).references(() => usuarios.id, { onDelete: 'set null' }),
  reservaDecididaEm: bigint('reserva_decidida_em', { mode: 'number' }),
  reservaComparecimento: text('reserva_comparecimento'),
  reservaComparecimentoObs: text('reserva_comparecimento_obs'),
  reservaComparecimentoPor: bigint('reserva_comparecimento_por', { mode: 'number' }).references(() => usuarios.id, { onDelete: 'set null' }),
  reservaComparecimentoEm: bigint('reserva_comparecimento_em', { mode: 'number' }),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
});

// Ensaio que se repete toda semana (ticket 16): a regra. Cada ocorrência é um Ensaio normal com `serieId`.
// O dia da semana e a hora saem de `inicio`, a primeira ocorrência, na hora de Brasília (ADR 0003).
export const ensaioSeries = pgTable('ensaio_series', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).notNull().references(() => anuncios.id, { onDelete: 'cascade' }),
  criadorId: bigint('criador_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  titulo: text('titulo').notNull(),
  inicio: bigint('inicio', { mode: 'number' }).notNull(),
  duracaoMin: integer('duracao_min').notNull().default(120),
  localTexto: text('local_texto').notNull().default(''),
  observacoes: text('observacoes').notNull().default(''),
  /** 0 depois de "Este e os próximos": a rotina não estende mais. */
  ativa: smallint('ativa').notNull().default(1),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
});

export const ensaioParticipantes = pgTable('ensaio_participantes', {
  ensaioId: bigint('ensaio_id', { mode: 'number' }).notNull().references(() => ensaios.id, { onDelete: 'cascade' }),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  contatoId: bigint('contato_id', { mode: 'number' }).references(() => contatos.id, { onDelete: 'set null' }),
  tipo: text('tipo').notNull().default('integrante'),
  instrumentos: text('instrumentos').notNull().default('[]'),
  status: text('status').notNull().default('pendente'),
  respondidoEm: bigint('respondido_em', { mode: 'number' })
}, t => [primaryKey({ columns: [t.ensaioId, t.usuarioId] })]);

export const bandaMusicas = pgTable('banda_musicas', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).notNull().references(() => anuncios.id, { onDelete: 'cascade' }),
  autorId: bigint('autor_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  titulo: text('titulo').notNull(),
  artista: text('artista').notNull().default(''),
  status: text('status').notNull().default('para_tirar'),
  tom: text('tom').notNull().default(''),
  links: text('links').notNull().default('[]'),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull(),
  atualizadaEm: bigint('atualizada_em', { mode: 'number' }).notNull()
});

export const ensaioNotas = pgTable('ensaio_notas', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  ensaioId: bigint('ensaio_id', { mode: 'number' }).notNull().references(() => ensaios.id, { onDelete: 'cascade' }),
  autorId: bigint('autor_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  momento: text('momento').notNull(),
  texto: text('texto').notNull(),
  concluido: smallint('concluido').notNull().default(0),
  /** Item trazido das pendências do último Ensaio (ticket 16): o item de lá. */
  trazidaDe: bigint('trazida_de', { mode: 'number' }).references((): AnyPgColumn => ensaioNotas.id, { onDelete: 'set null' }),
  /** Música vinculada do Repertório da Banda (opcional, somente na Pauta). */
  musicaId: bigint('musica_id', { mode: 'number' }).references(() => bandaMusicas.id, { onDelete: 'set null' }),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
});

export const ensaioEnquetes = pgTable('ensaio_enquetes', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  anuncioId: bigint('anuncio_id', { mode: 'number' }).notNull().references(() => anuncios.id, { onDelete: 'cascade' }),
  criadorId: bigint('criador_id', { mode: 'number' }).notNull().references(() => usuarios.id),
  titulo: text('titulo').notNull(),
  duracaoMin: integer('duracao_min').notNull().default(120),
  localTexto: text('local_texto').notNull().default(''),
  observacoes: text('observacoes').notNull().default(''),
  estado: text('estado').notNull().default('aberta'),
  ensaioId: bigint('ensaio_id', { mode: 'number' }).references(() => ensaios.id, { onDelete: 'set null' }),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull(),
  encerradaEm: bigint('encerrada_em', { mode: 'number' })
});

export const ensaioEnqueteOpcoes = pgTable('ensaio_enquete_opcoes', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  enqueteId: bigint('enquete_id', { mode: 'number' }).notNull().references(() => ensaioEnquetes.id, { onDelete: 'cascade' }),
  dataInicio: bigint('data_inicio', { mode: 'number' }).notNull(),
  ordem: integer('ordem').notNull()
});

export const ensaioEnqueteVotos = pgTable('ensaio_enquete_votos', {
  opcaoId: bigint('opcao_id', { mode: 'number' }).notNull().references(() => ensaioEnqueteOpcoes.id, { onDelete: 'cascade' }),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  voto: text('voto').notNull(),
  respondidoEm: bigint('respondido_em', { mode: 'number' }).notNull()
}, t => [primaryKey({ columns: [t.opcaoId, t.usuarioId] })]);

export const ensaioEnqueteCandidatos = pgTable('ensaio_enquete_candidatos', {
  enqueteId: bigint('enquete_id', { mode: 'number' }).notNull().references(() => ensaioEnquetes.id, { onDelete: 'cascade' }),
  contatoId: bigint('contato_id', { mode: 'number' }).notNull().references(() => contatos.id, { onDelete: 'cascade' }),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  instrumentos: text('instrumentos').notNull().default('[]')
}, t => [primaryKey({ columns: [t.enqueteId, t.usuarioId] })]);

export const escolas = pgTable('escolas', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  nome: text('nome').notNull(),
  regiao: text('regiao').notNull(),
  endereco: text('endereco').notNull().default(''),
  contato: text('contato').notNull().default(''),
  ativa: smallint('ativa').notNull().default(1),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull()
});

export const escolaVinculos = pgTable('escola_vinculos', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  escolaId: bigint('escola_id', { mode: 'number' }).notNull().references(() => escolas.id, { onDelete: 'cascade' }),
  usuarioId: bigint('usuario_id', { mode: 'number' }).notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  papel: text('papel').notNull(),
  criadoPor: bigint('criado_por', { mode: 'number' }).references(() => usuarios.id, { onDelete: 'set null' }),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull(),
  removidoEm: bigint('removido_em', { mode: 'number' })
});

export const escolaSalas = pgTable('escola_salas', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  escolaId: bigint('escola_id', { mode: 'number' }).notNull().references(() => escolas.id, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  capacidade: integer('capacidade'),
  equipamentos: text('equipamentos').notNull().default(''),
  expediente: text('expediente').notNull().default('[]'),
  ativa: smallint('ativa').notNull().default(1),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull()
});

export const escolaSalaBloqueios = pgTable('escola_sala_bloqueios', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  salaId: bigint('sala_id', { mode: 'number' }).notNull().references(() => escolaSalas.id, { onDelete: 'cascade' }),
  tipo: text('tipo').notNull(),
  motivo: text('motivo').notNull(),
  diaSemana: integer('dia_semana'),
  horaInicioMin: integer('hora_inicio_min'),
  horaFimMin: integer('hora_fim_min'),
  inicioEm: bigint('inicio_em', { mode: 'number' }),
  fimEm: bigint('fim_em', { mode: 'number' }),
  criadoPor: bigint('criado_por', { mode: 'number' }).references(() => usuarios.id, { onDelete: 'set null' }),
  criadoEm: bigint('criado_em', { mode: 'number' }).notNull()
});

export const ensaioSugestoesHorario = pgTable('ensaio_sugestoes_horario', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  ensaioId: bigint('ensaio_id', { mode: 'number' }).notNull().references(() => ensaios.id, { onDelete: 'cascade' }),
  salaId: bigint('sala_id', { mode: 'number' }).notNull().references(() => escolaSalas.id, { onDelete: 'cascade' }),
  dataInicio: bigint('data_inicio', { mode: 'number' }).notNull(),
  duracaoMin: integer('duracao_min').notNull(),
  aceitaEm: bigint('aceita_em', { mode: 'number' }),
  criadaPor: bigint('criada_por', { mode: 'number' }).references(() => usuarios.id, { onDelete: 'set null' }),
  criadaEm: bigint('criada_em', { mode: 'number' }).notNull()
});

export const schema = {
  usuarios, sessoes, anuncios, vagas, integrantes, contatos, interesses,
  mensagens, avisos, bloqueios, denuncias, pushAssinaturas, tentativas, errosApp, migracoes,
  ensaios, ensaioSeries, ensaioParticipantes, ensaioNotas, bandaMusicas, estouDisponivel,
  ensaioEnquetes, ensaioEnqueteOpcoes, ensaioEnqueteVotos, ensaioEnqueteCandidatos,
  escolas, escolaVinculos, escolaSalas, escolaSalaBloqueios, ensaioSugestoesHorario
};
