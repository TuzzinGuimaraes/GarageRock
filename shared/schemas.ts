// Schemas Zod compartilhados: validação única no cliente e no servidor.
import { z } from 'zod';
import {
  INSTRUMENTOS,
  ESTILOS,
  TIPOS_REFERENCIA,
  MOTIVOS_DENUNCIA,
  DECISOES_CANDIDATURA,
  INTENCOES,
  REGIOES,
  NIVEIS,
  NIVEIS_VAGA,
  NIVEL_QUALQUER,
  TURNOS_DISPONIBILIDADE
} from './catalogo.js';

const limpar = (s: string) => s.trim().replace(/\r\n/g, '\n');

export function campoTexto(rotulo: string, { min = 0, max = 200 }: { min?: number; max?: number } = {}) {
  return z
    .string({ invalid_type_error: `${rotulo}: valor inválido.`, required_error: `Preencha ${rotulo.toLowerCase()}.` })
    .transform(limpar)
    .refine(v => min === 0 || v.length > 0, { message: `Preencha ${rotulo.toLowerCase()}.` })
    .refine(v => v.length >= min, { message: `${rotulo} precisa de pelo menos ${min} caracteres.` })
    .refine(v => v.length <= max, { message: `${rotulo} pode ter no máximo ${max} caracteres.` });
}

export const emailSchema = campoTexto('E-mail', { min: 3, max: 254 })
  .transform(v => v.toLowerCase())
  .refine(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: 'Informe um e-mail válido.' });

export const senhaSchema = z
  .string({ invalid_type_error: 'A senha precisa de pelo menos 8 caracteres.', required_error: 'A senha precisa de pelo menos 8 caracteres.' })
  .min(8, 'A senha precisa de pelo menos 8 caracteres.')
  .max(200, 'A senha é longa demais.');

export const instrumentoSchema = z.enum(INSTRUMENTOS, {
  errorMap: () => ({ message: 'Instrumentos: escolha opções da lista.' })
});

export const estiloSchema = z.enum(ESTILOS, {
  errorMap: () => ({ message: 'Estilos: escolha opções da lista.' })
});

export const turnoDisponibilidadeSchema = z.enum(TURNOS_DISPONIBILIDADE, {
  errorMap: () => ({ message: 'Disponibilidade: escolha opções da lista.' })
});

export const disponibilidadeSchema = z
  .array(turnoDisponibilidadeSchema, { invalid_type_error: 'Disponibilidade: valor inválido.' })
  .transform(arr => [...new Set(arr)])
  .refine(arr => arr.length <= TURNOS_DISPONIBILIDADE.length, { message: `Disponibilidade: no máximo ${TURNOS_DISPONIBILIDADE.length} turnos.` })
  .optional()
  .default([]);

export const listaInstrumentos = (min = 1, max = 10) =>
  z.array(instrumentoSchema, { invalid_type_error: 'Instrumentos: valor inválido.' })
    .transform(arr => [...new Set(arr)])
    .refine(arr => arr.length >= min, { message: min === 1 ? 'Escolha pelo menos um item em instrumentos.' : `Instrumentos: escolha pelo menos ${min}.` })
    .refine(arr => arr.length <= max, { message: `Instrumentos: no máximo ${max}.` });

export const listaEstilos = (min = 1, max = 5) =>
  z.array(estiloSchema, { invalid_type_error: 'Estilos: valor inválido.' })
    .transform(arr => [...new Set(arr)])
    .refine(arr => arr.length >= min, { message: 'Escolha pelo menos um item em estilos.' })
    .refine(arr => arr.length <= max, { message: `Estilos: no máximo ${max}.` });

const urlHttpSchema = campoTexto('Link', { min: 1, max: 500 })
  .superRefine((val, ctx) => {
    try {
      const u = new URL(val);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Use um link http ou https.' });
      }
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Use um link completo, começando com https://.' });
    }
  })
  .transform(val => new URL(val).href);

export const referenciaSchema = z.object({
  tipo: z.enum(TIPOS_REFERENCIA, { errorMap: () => ({ message: 'Indique se o link é referência ou gravação própria.' }) }),
  url: urlHttpSchema,
  titulo: campoTexto('Descrição do link', { max: 80 }).optional().default('')
});

export const referenciasSchema = z
  .array(referenciaSchema, { invalid_type_error: 'Referência inválida.' })
  .max(5, 'Referências: até 5 links.')
  .optional()
  .default([]);

export const cadastroSchema = z.object({
  email: emailSchema,
  email2: z.string().optional().default(''),
  senha: senhaSchema,
  senha2: z.string().optional().default(''),
  nome: campoTexto('Nome de exibição', { min: 2, max: 40 }),
  instrumentos: listaInstrumentos(1, 10),
  maiorIdade: z.unknown()
}).superRefine((d, ctx) => {
  if (d.email2.trim().toLowerCase() !== d.email) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['email2'], message: 'Os dois e-mails precisam ser iguais.' });
  }
  if (d.senha2 !== d.senha) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['senha2'], message: 'As duas senhas precisam ser iguais.' });
  }
  if (d.maiorIdade !== true) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maiorIdade'], message: 'Para criar a conta, declare que tem 18 anos ou mais.' });
  }
});

export const novaSenhaSchema = z.object({
  senha: senhaSchema,
  senha2: z.string().optional().default('')
}).superRefine((d, ctx) => {
  if (d.senha2 !== d.senha) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['senha2'], message: 'As duas senhas precisam ser iguais.' });
  }
});

export const entrarSchema = z.object({
  email: z.string().optional().default('').transform(s => s.trim().toLowerCase()),
  senha: z.string().optional().default('')
});

export const editarPerfilSchema = z.object({
  nome: campoTexto('Nome de exibição', { min: 2, max: 40 }),
  instrumentos: listaInstrumentos(1, 10),
  descricao: campoTexto('Descrição', { max: 600 }).optional().default(''),
  experiencia: campoTexto('Experiência', { max: 600 }).optional().default(''),
  disponibilidade: disponibilidadeSchema,
  referencias: referenciasSchema
});

export const intencaoSchema = z.object({
  intencao: z.enum(INTENCOES, { errorMap: () => ({ message: 'Escolha o que você veio fazer.' }) })
});

export const regiaoSchema = z.enum(REGIOES, { errorMap: () => ({ message: 'Região: escolha uma opção da lista.' }) });
export const nivelSchema = z.enum(NIVEIS, { errorMap: () => ({ message: 'Nível: escolha uma opção da lista.' }) });
export const nivelVagaSchema = z.enum(NIVEIS_VAGA, { errorMap: () => ({ message: 'Nível da vaga: escolha uma opção da lista.' }) });

// Região e Nível da pessoa; vazio (null) apaga, e o que não vier fica como está.
export const localizacaoSchema = z.object({
  regiao: regiaoSchema.nullish(),
  nivel: nivelSchema.nullish()
});

// "Avise-me de vagas": ligar exige Região, Nível e instrumento no perfil (conferido no servidor).
export const alertaVagasSchema = z.object({
  ligado: z.boolean({ invalid_type_error: 'Indique se o alerta fica ligado.', required_error: 'Indique se o alerta fica ligado.' })
});

// Vaga: o instrumento e o Nível, Qualquer nível se não vier.
const camposVaga = {
  instrumento: instrumentoSchema,
  nivel: nivelVagaSchema.optional().default(NIVEL_QUALQUER)
};

// Vaga ao publicar: só o instrumento ou instrumento com Nível. Cada erro sai com a mensagem do campo.
export const vagaNovaSchema = z.preprocess(
  v => (typeof v === 'string' ? { instrumento: v } : v),
  z.object(camposVaga, { invalid_type_error: 'Vagas: valor inválido.', required_error: 'Vagas: valor inválido.' })
);

export const adicionarVagaSchema = z.object(camposVaga);

// Vaga existente: abrir ou fechar, mudar o Nível, ou os dois.
export const alterarVagaSchema = z.object({
  aberta: z.boolean({ invalid_type_error: 'Indique se a vaga fica aberta.' }).optional(),
  nivel: nivelVagaSchema.optional()
}).refine(d => d.aberta !== undefined || d.nivel !== undefined, { message: 'Indique se a vaga fica aberta ou o Nível da vaga.' });

export const integranteSchema = z.object({
  instrumento: instrumentoSchema,
  nome: campoTexto('Nome do integrante', { min: 1, max: 40 })
});

// Estou disponível: Região e Nível obrigatórios (vêm do perfil como sugestão); a frase é opcional.
export const estouDisponivelSchema = z.object({
  instrumentos: listaInstrumentos(1, 3),
  nivel: nivelSchema,
  regiao: regiaoSchema,
  disponibilidade: disponibilidadeSchema,
  frase: campoTexto('Frase', { max: 140 }).optional().default('')
});

export const convidarDisponivelSchema = z.object({
  usuarioId: z.number({ invalid_type_error: 'Músico inválido.', required_error: 'Escolha o músico.' }).int().positive('Músico inválido.')
});

const camposAnuncio = {
  titulo: campoTexto('Nome da banda ou título', { min: 3, max: 80 }),
  estilos: listaEstilos(1, 5),
  descricao: campoTexto('O que querem tocar', { min: 10, max: 1000 }),
  objetivo: campoTexto('Objetivo', { min: 2, max: 120 }),
  frequencia: campoTexto('Frequência pretendida', { min: 2, max: 60 }),
  regiao: regiaoSchema.nullish(),
  horarios: campoTexto('Horários', { max: 120 }).optional().default('').transform(v => v || 'A combinar'),
  disponibilidade: disponibilidadeSchema,
  referencias: referenciasSchema
};

export const publicarAnuncioSchema = z.object({
  ...camposAnuncio,
  fechada: z.boolean().optional().default(false),
  formacaoAberta: z.boolean().optional().default(false),
  vagas: z.array(vagaNovaSchema, { invalid_type_error: 'Vagas: valor inválido.' }).max(10, 'No máximo 10 vagas.').optional(),
  formacao: z.array(integranteSchema, { invalid_type_error: 'Formação: valor inválido.' }).max(15, 'Formação: no máximo 15 integrantes.').optional().default([])
}).superRefine((d, ctx) => {
  if (!d.fechada && !d.formacaoAberta) {
    if (!Array.isArray(d.vagas)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['vagas'], message: 'Vagas: valor inválido.' });
    } else if (d.vagas.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['vagas'], message: 'Indique pelo menos uma vaga ou marque formação em aberto.' });
    }
  }
});

export const editarAnuncioSchema = z.object(camposAnuncio);

export const candidaturaSchema = z.object({
  vagas: z.array(z.number().int().positive('Vaga inválida.'), { invalid_type_error: 'Vagas: valor inválido.' }).optional(),
  instrumentos: z.array(instrumentoSchema).max(5, 'Instrumentos: no máximo 5.').optional()
});

export const decisaoSchema = z.object({
  decisao: z.enum(DECISOES_CANDIDATURA, { errorMap: () => ({ message: 'Decisão inválida.' }) })
});

export const mensagemSchema = z.object({
  texto: campoTexto('Mensagem', { min: 1, max: 2000 })
});

const motivoKeys = Object.keys(MOTIVOS_DENUNCIA) as [keyof typeof MOTIVOS_DENUNCIA, ...(keyof typeof MOTIVOS_DENUNCIA)[]];

export const denunciaSchema = z.object({
  alvoTipo: z.enum(['perfil', 'anuncio', 'mensagem'], { errorMap: () => ({ message: 'Escolha o que está denunciando.' }) }),
  alvoId: z.coerce.number().int().positive('Identificador inválido.'),
  motivo: z.enum(motivoKeys, { errorMap: () => ({ message: 'Escolha um motivo.' }) }),
  detalhe: campoTexto('Detalhes', { max: 1000 }).optional().default(''),
  contexto: z.array(z.coerce.number().int().positive('Mensagem inválida.'), { invalid_type_error: 'Contexto inválido.' }).max(10, 'Anexe no máximo 10 mensagens de contexto.').optional().default([])
});

export const pushAssinaturaSchema = z.object({
  endpoint: z.string().regex(/^https:\/\//, 'Assinatura de notificação inválida.').max(1000, 'Assinatura de notificação inválida.'),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100)
  })
});

export const entrarBandaSchema = z.object({
  instrumento: instrumentoSchema
});

export const candidatoEnsaioSchema = z.object({
  contatoId: z.coerce.number().int().positive('Candidato inválido.'),
  instrumentos: listaInstrumentos(1, 5)
});

export const criarEnsaioSchema = z.object({
  anuncioId: z.coerce.number().int().positive('Escolha a banda.'),
  titulo: campoTexto('Título do ensaio', { min: 2, max: 80 }),
  dataInicio: z.coerce.number().int().positive('Informe a data e o horário do ensaio.'),
  duracaoMin: z.coerce.number().int().min(30, 'Duração mínima de 30 minutos.').max(480, 'Duração máxima de 8 horas.').default(120),
  localTexto: campoTexto('Local', { max: 160 }).optional().default(''),
  observacoes: campoTexto('Observações', { max: 500 }).optional().default(''),
  pautaInicial: campoTexto('Pauta inicial', { max: 200 }).optional().default(''),
  candidatos: z.array(candidatoEnsaioSchema).max(10, 'No máximo 10 candidatos por ensaio.').optional().default([]),
  /** Sala de ensaio de uma Escola parceira (opcional; somente para ensaios avulsos). */
  salaId: z.coerce.number().int().positive('Sala inválida.').nullable().optional(),
  /** "Repetir toda semana": cria as ocorrências das próximas 8 semanas. */
  repetir: z.boolean({ invalid_type_error: 'Indique se o ensaio se repete toda semana.' }).optional().default(false)
}).refine(d => !(d.repetir && d.candidatos.length), { message: 'Tryout não se repete: marque o Ensaio com Candidatos uma vez só.', path: ['repetir'] })
  .refine(d => !(d.repetir && d.salaId), { message: 'Reservas em sala da escola valem apenas para ensaios avulsos.', path: ['repetir'] });

const alcanceEnsaioSchema = z.enum(['so-este', 'este-e-proximos'], { errorMap: () => ({ message: 'Escolha "Só este" ou "Este e os próximos".' }) });

export const editarEnsaioSchema = z.object({
  titulo: campoTexto('Título do ensaio', { min: 2, max: 80 }).optional(),
  dataInicio: z.coerce.number().int().positive('Informe a data e o horário do ensaio.').optional(),
  duracaoMin: z.coerce.number().int().min(30).max(480).optional(),
  localTexto: campoTexto('Local', { max: 160 }).optional(),
  observacoes: campoTexto('Observações', { max: 500 }).optional(),
  salaId: z.coerce.number().int().positive('Sala inválida.').nullable().optional(),
  alcance: alcanceEnsaioSchema.optional().default('so-este')
});

export const cancelarEnsaioSchema = z.object({
  alcance: alcanceEnsaioSchema.optional().default('so-este')
});

export const trazerPendenciaSchema = z.object({
  notaId: z.number({ invalid_type_error: 'Item de Pauta inválido.', required_error: 'Item de Pauta inválido.' }).int().positive('Item de Pauta inválido.')
});

export const presencaEnsaioSchema = z.object({
  status: z.enum(['confirmado', 'recusado'], { errorMap: () => ({ message: 'Escolha se você vai ou não.' }) })
});

export const notaEnsaioSchema = z.object({
  momento: z.enum(['pauta', 'pos_ensaio'], { errorMap: () => ({ message: 'Tipo de anotação inválido.' }) }),
  texto: campoTexto('Anotação', { max: 300 }).optional().default(''),
  musicaId: z.coerce.number().int().positive('Música inválida.').nullable().optional()
}).superRefine((d, ctx) => {
  if (d.musicaId && d.momento !== 'pauta') {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['musicaId'], message: 'Músicas do repertório só podem ser adicionadas na Pauta.' });
  }
  if (!d.musicaId && d.texto.length < 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['texto'], message: 'Preencha anotação.' });
  }
});

// ---------------- Repertório leve da banda ----------------

export const STATUS_MUSICA = ['para_tirar', 'ensaiando', 'pronta'] as const;
export const MAX_MUSICAS_BANDA = 100;

export const statusMusicaSchema = z.enum(STATUS_MUSICA, {
  errorMap: () => ({ message: 'Escolha um status válido (Para tirar, Ensaiando ou Pronta).' })
});

export const linkMusicaSchema = z.object({
  url: urlHttpSchema,
  rotulo: campoTexto('Descrição do link', { max: 60 }).optional().default('')
});

const listaLinksMusicaSchema = z
  .array(linkMusicaSchema, { invalid_type_error: 'Links inválidos.' })
  .max(2, 'Adicione no máximo 2 links por música.');

export const linksMusicaSchema = listaLinksMusicaSchema.optional().default([]);

export const criarMusicaSchema = z.object({
  titulo: campoTexto('Nome da música', { min: 1, max: 100 }),
  artista: campoTexto('Artista', { max: 80 }).optional().default(''),
  status: statusMusicaSchema.optional().default('para_tirar'),
  tom: campoTexto('Tom ou observação', { max: 200 }).optional().default(''),
  links: linksMusicaSchema
});

export const editarMusicaSchema = z.object({
  titulo: campoTexto('Nome da música', { min: 1, max: 100 }).optional(),
  artista: campoTexto('Artista', { max: 80 }).optional(),
  status: statusMusicaSchema.optional(),
  tom: campoTexto('Tom ou observação', { max: 200 }).optional(),
  links: listaLinksMusicaSchema.optional()
}).refine(
  d => d.titulo !== undefined || d.artista !== undefined || d.status !== undefined || d.tom !== undefined || d.links !== undefined,
  { message: 'Informe pelo menos um campo para atualizar.' }
);

export const criarEnqueteEnsaioSchema = z.object({
  anuncioId: z.coerce.number().int().positive('Escolha a banda.'),
  titulo: campoTexto('Título do ensaio', { min: 2, max: 80 }),
  duracaoMin: z.coerce.number().int().min(30, 'Duração mínima de 30 minutos.').max(480, 'Duração máxima de 8 horas.').default(120),
  localTexto: campoTexto('Local', { max: 160 }).optional().default(''),
  observacoes: campoTexto('Observações', { max: 500 }).optional().default(''),
  opcoes: z.array(z.coerce.number().int().positive('Informe uma data e horário válidos.'), {
    invalid_type_error: 'Informe de 2 a 4 opções de horário.',
    required_error: 'Informe de 2 a 4 opções de horário.'
  })
    .min(2, 'Informe pelo menos 2 opções de horário.')
    .max(4, 'Informe no máximo 4 opções de horário.')
    .refine(arr => new Set(arr).size === arr.length, { message: 'As opções de horário precisam ser diferentes.' }),
  candidatos: z.array(candidatoEnsaioSchema).max(10, 'No máximo 10 candidatos por enquete.').optional().default([])
});

export const votoEnqueteSchema = z.object({
  opcaoId: z.coerce.number().int().positive('Opção de horário inválida.'),
  voto: z.enum(['posso', 'nao_posso'], { errorMap: () => ({ message: 'Escolha se você pode ou não.' }) })
});

export const confirmarEnqueteSchema = z.object({
  opcaoId: z.coerce.number().int().positive('Opção de horário inválida.')
});

export const LIMITE_ERRO_MENSAGEM = 500;
export const LIMITE_ERRO_PILHA = 4000;
export const LIMITE_ERRO_ROTA = 200;

export const ORIGENS_ERRO = ['servidor', 'cliente', 'rotina', 'push', 'previa', 'fundo'] as const;
export const FILTROS_CONTAS_ADMIN = ['todas', 'admins', 'suspensas', 'menores'] as const;

const inteiroDeQuery = (rotulo: string, padrao: number, min: number, max: number) =>
  z.preprocess(
    v => (v === undefined || v === null || (typeof v === 'string' && v.trim() === '') ? padrao : v),
    z.union([z.number(), z.string().regex(/^\d+$/, `${rotulo} inválido.`).transform(Number)], {
      invalid_type_error: `${rotulo} inválido.`
    })
      .refine(n => Number.isSafeInteger(n) && n >= min && n <= max, `${rotulo} deve ficar entre ${min} e ${max}.`)
  );

export const adminVisaoGeralQuerySchema = z.object({
  semanas: inteiroDeQuery('Número de semanas', 8, 1, 26)
});

export const adminContasQuerySchema = z.object({
  q: campoTexto('Busca', { max: 120 }).optional().default(''),
  filtro: z.preprocess(
    v => (typeof v === 'string' && v.trim() !== '' ? v.trim().toLowerCase() : 'todas'),
    z.enum(FILTROS_CONTAS_ADMIN, { errorMap: () => ({ message: 'Filtro de contas inválido.' }) })
  ),
  limite: inteiroDeQuery('Limite', 50, 1, 100),
  offset: inteiroDeQuery('Deslocamento', 0, 0, 100_000)
});

export const adminErrosQuerySchema = z.object({
  origem: z.preprocess(
    v => {
      if (typeof v !== 'string') return undefined;
      const limpo = v.trim().toLowerCase();
      return limpo === '' || limpo === 'todas' ? undefined : limpo;
    },
    z.enum(ORIGENS_ERRO, { errorMap: () => ({ message: 'Origem de erro inválida.' }) }).optional()
  ),
  limite: inteiroDeQuery('Limite', 50, 1, 100)
});

export const erroClienteSchema = z.object({
  mensagem: campoTexto('Mensagem do erro', { min: 1, max: LIMITE_ERRO_MENSAGEM }),
  pilha: z.string({ invalid_type_error: 'Pilha inválida.' }).max(LIMITE_ERRO_PILHA, 'Pilha grande demais.').optional().default(''),
  rota: z.string({ invalid_type_error: 'Rota inválida.' }).max(LIMITE_ERRO_ROTA, 'Rota grande demais.').optional().default('')
});

// ---------------- Escola parceira ----------------

export const criarEscolaSchema = z.object({
  nome: campoTexto('Nome da escola', { min: 2, max: 120 }),
  regiao: regiaoSchema,
  endereco: campoTexto('Endereço', { max: 200 }).optional().default(''),
  contato: campoTexto('Contato', { max: 160 }).optional().default(''),
  gestorEmail: z.preprocess(
    v => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    emailSchema.optional()
  )
});

export const editarEscolaAdminSchema = z.object({
  nome: campoTexto('Nome da escola', { min: 2, max: 120 }).optional(),
  regiao: regiaoSchema.optional(),
  endereco: campoTexto('Endereço', { max: 200 }).optional(),
  contato: campoTexto('Contato', { max: 160 }).optional(),
  ativa: z.boolean({ invalid_type_error: 'Indique se a escola está ativa.' }).optional()
}).refine(
  d => d.nome !== undefined || d.regiao !== undefined || d.endereco !== undefined || d.contato !== undefined || d.ativa !== undefined,
  { message: 'Informe pelo menos um campo para atualizar.' }
);

export const adicionarGestorEscolaSchema = z.object({
  email: emailSchema
});

export const vincularAlunoEscolaSchema = z.object({
  email: emailSchema
});

export const criarAlunoEscolaSchema = z.object({
  nome: campoTexto('Nome do aluno', { min: 2, max: 40 }),
  email: emailSchema,
  instrumentos: listaInstrumentos(1, 10),
  faixaEtaria: z.enum(['adulto', 'menor'], { errorMap: () => ({ message: 'Faixa etária inválida.' }) }).default('adulto'),
  responsavelNome: campoTexto('Nome do responsável legal', { max: 120 }).optional().default(''),
  responsavelContato: campoTexto('Contato do responsável legal', { max: 120 }).optional().default(''),
  consentimentoResponsavel: z.boolean().optional().default(false)
}).superRefine((d, ctx) => {
  if (d.faixaEtaria === 'menor') {
    if (d.responsavelNome.length < 3) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['responsavelNome'], message: 'Informe o nome completo do responsável legal.' });
    }
    if (d.responsavelContato.length < 5) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['responsavelContato'], message: 'Informe o telefone ou e-mail do responsável legal.' });
    }
    if (d.consentimentoResponsavel !== true) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['consentimentoResponsavel'], message: 'Confirme a autorização expressa do responsável legal (LGPD Art. 14).' });
    }
  }
});

export const expedienteDiaSchema = z.object({
  dia: z.number().int().min(0).max(6),
  ativo: z.boolean(),
  inicioMin: z.number().int().min(0).max(1439),
  fimMin: z.number().int().min(0).max(1440)
}).refine(d => !d.ativo || d.fimMin > d.inicioMin, { message: 'O horário de fechamento precisa ser depois da abertura.' });

export const criarSalaEscolaSchema = z.object({
  nome: campoTexto('Nome da sala', { min: 2, max: 80 }),
  capacidade: z.coerce.number().int().min(1, 'Capacidade mínima de 1 pessoa.').max(50, 'Capacidade máxima de 50 pessoas.').nullable().optional(),
  equipamentos: campoTexto('Equipamentos e regras', { max: 500 }).optional().default(''),
  expediente: z.array(expedienteDiaSchema).length(7, 'Informe o expediente para os 7 dias da semana.')
});

export const editarSalaEscolaSchema = z.object({
  nome: campoTexto('Nome da sala', { min: 2, max: 80 }).optional(),
  capacidade: z.coerce.number().int().min(1).max(50).nullable().optional(),
  equipamentos: campoTexto('Equipamentos e regras', { max: 500 }).optional(),
  expediente: z.array(expedienteDiaSchema).length(7, 'Informe o expediente para os 7 dias da semana.').optional(),
  ativa: z.boolean().optional()
});

export const criarBloqueioSalaSchema = z.object({
  tipo: z.enum(['semanal', 'pontual'], { errorMap: () => ({ message: 'Escolha bloqueio semanal ou pontual.' }) }),
  motivo: campoTexto('Motivo do bloqueio', { min: 2, max: 120 }),
  diaSemana: z.coerce.number().int().min(0).max(6).nullable().optional(),
  horaInicioMin: z.coerce.number().int().min(0).max(1439).nullable().optional(),
  horaFimMin: z.coerce.number().int().min(1).max(1440).nullable().optional(),
  inicioEm: z.coerce.number().int().positive().nullable().optional(),
  fimEm: z.coerce.number().int().positive().nullable().optional()
}).superRefine((d, ctx) => {
  if (d.tipo === 'semanal') {
    if (d.diaSemana == null || d.horaInicioMin == null || d.horaFimMin == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Informe dia da semana, hora de início e hora de fim.' });
    } else if (d.horaFimMin <= d.horaInicioMin) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'O horário final precisa ser depois do inicial.' });
    }
  } else {
    if (d.inicioEm == null || d.fimEm == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Informe data e horário de início e fim do bloqueio.' });
    } else if (d.fimEm <= d.inicioEm) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'O fim do bloqueio precisa ser depois do início.' });
    }
  }
});

export const sugestaoHorarioInputSchema = z.object({
  salaId: z.coerce.number().int().positive('Sala inválida.'),
  dataInicio: z.coerce.number().int().positive('Informe data e hora da sugestão.'),
  duracaoMin: z.coerce.number().int().min(30).max(480).optional()
});

export const recusarReservaSchema = z.object({
  justificativa: campoTexto('Justificativa', { min: 8, max: 500 }),
  sugestoes: z.array(sugestaoHorarioInputSchema).max(3, 'Informe no máximo 3 sugestões de horário.').optional().default([])
});

export const COMPARECIMENTOS_RESERVA = ['compareceu', 'nao_compareceu'] as const;
export const JANELA_COMPARECIMENTO_ANTES_MIN = 30;

export const registrarComparecimentoSchema = z.object({
  comparecimento: z.enum(COMPARECIMENTOS_RESERVA, {
    errorMap: () => ({ message: 'Escolha Compareceu ou Não compareceu.' })
  }).nullable(),
  observacao: campoTexto('Observação', { max: 200 }).optional().default('')
});

export const MAX_ALUNOS_LOTE = 100;

export const importarAlunosLoteSchema = z.object({
  linhas: z.array(z.record(z.unknown()), {
    invalid_type_error: 'Envie uma lista válida de alunos.',
    required_error: 'Envie pelo menos um aluno para importar.'
  })
    .min(1, 'Envie pelo menos 1 linha para importar.')
    .max(MAX_ALUNOS_LOTE, `Importe no máximo ${MAX_ALUNOS_LOTE} alunos por envio.`)
});

export const criarBandaEscolaSchema = z.object({
  titulo: campoTexto('Nome da banda', { min: 3, max: 80 }),
  estilos: listaEstilos(1, 5),
  objetivo: campoTexto('Objetivo', { min: 2, max: 120 }).optional().default('Banda da escola'),
  frequencia: campoTexto('Frequência', { min: 2, max: 60 }).optional().default('Semanal'),
  liderId: z.coerce.number().int().positive('Escolha o líder da banda.'),
  integrantes: z.array(z.object({
    usuarioId: z.coerce.number().int().positive('Aluno inválido.'),
    instrumento: instrumentoSchema
  }), {
    invalid_type_error: 'Selecione os alunos da banda.',
    required_error: 'Selecione os alunos da banda.'
  })
    .min(2, 'Escolha pelo menos 2 alunos da escola.')
    .max(12, 'No máximo 12 alunos por banda.')
}).superRefine((d, ctx) => {
  const ids = new Set(d.integrantes.map(i => i.usuarioId));
  if (ids.size !== d.integrantes.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['integrantes'], message: 'Não repita o mesmo aluno na formação.' });
  }
  if (!ids.has(d.liderId)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['liderId'], message: 'O líder precisa estar entre os alunos selecionados.' });
  }
});

export const mesReferenciaQuerySchema = z.object({
  mes: z.preprocess(
    v => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Informe o mês no formato AAAA-MM.').optional()
  )
});

export const transferirLiderancaSchema = z.object({
  novoLiderId: z.coerce.number().int().positive('Escolha o integrante que vai assumir a liderança.')
});
