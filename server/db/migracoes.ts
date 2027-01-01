// Migrações SQL em ordem: cada versão declara explicitamente a lista de instruções executadas em transação.
// Nunca edite uma versão já aplicada em produção: acrescente outra ao fim da lista.
// Compatível com o banco Neon já provisionado e com PGlite local/testes.
export const MIGRACOES: readonly (readonly string[])[] = [
  // v1
  [
    `CREATE TABLE usuarios (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
      senha_hash TEXT,
      nome TEXT NOT NULL,
      instrumentos TEXT NOT NULL,
      cidade TEXT NOT NULL DEFAULT '',
      descricao TEXT NOT NULL DEFAULT '',
      experiencia TEXT NOT NULL DEFAULT '',
      referencias TEXT NOT NULL DEFAULT '[]',
      foto BYTEA,
      foto_tipo TEXT,
      maior_idade_em BIGINT NOT NULL,
      codigo_hash TEXT,
      papel TEXT NOT NULL DEFAULT 'usuario' CHECK (papel IN ('usuario', 'admin')),
      suspenso_em BIGINT,
      senha_temp_hash TEXT,
      senha_temp_expira BIGINT,
      criado_em BIGINT NOT NULL
    )`,
    `CREATE TABLE sessoes (
      id BIGSERIAL PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      restrita SMALLINT NOT NULL DEFAULT 0,
      criada_em BIGINT NOT NULL,
      expira_em BIGINT NOT NULL
    )`,
    `CREATE INDEX sessoes_usuario ON sessoes(usuario_id)`,
    `CREATE TABLE anuncios (
      id BIGSERIAL PRIMARY KEY,
      autor_id BIGINT NOT NULL REFERENCES usuarios(id),
      tipo TEXT NOT NULL CHECK (tipo IN ('musico', 'banda')),
      titulo TEXT NOT NULL,
      cidade TEXT NOT NULL,
      cidade_norm TEXT NOT NULL,
      bairro TEXT NOT NULL DEFAULT '',
      estilos TEXT NOT NULL,
      descricao TEXT NOT NULL,
      objetivo TEXT NOT NULL,
      frequencia TEXT NOT NULL,
      horarios TEXT NOT NULL DEFAULT '',
      referencias TEXT NOT NULL DEFAULT '[]',
      formacao_aberta SMALLINT NOT NULL DEFAULT 0,
      oferece TEXT NOT NULL DEFAULT '[]',
      pausado SMALLINT NOT NULL DEFAULT 0,
      removido_em BIGINT,
      publicado_em BIGINT NOT NULL,
      atualizado_em BIGINT NOT NULL
    )`,
    `CREATE INDEX anuncios_publicado ON anuncios(publicado_em DESC)`,
    `CREATE INDEX anuncios_autor ON anuncios(autor_id)`,
    `CREATE TABLE vagas (
      id BIGSERIAL PRIMARY KEY,
      anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
      instrumento TEXT NOT NULL,
      aberta SMALLINT NOT NULL DEFAULT 1,
      ordem INTEGER NOT NULL
    )`,
    `CREATE INDEX vagas_anuncio ON vagas(anuncio_id)`,
    `CREATE TABLE integrantes (
      id BIGSERIAL PRIMARY KEY,
      anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
      instrumento TEXT NOT NULL,
      nome TEXT NOT NULL,
      usuario_id BIGINT REFERENCES usuarios(id),
      estado TEXT NOT NULL DEFAULT 'sem-conta' CHECK (estado IN ('sem-conta', 'convidado', 'aceito', 'vinculado')),
      convite_hash TEXT UNIQUE,
      aparecer SMALLINT NOT NULL DEFAULT 0,
      ordem INTEGER NOT NULL
    )`,
    `CREATE INDEX integrantes_anuncio ON integrantes(anuncio_id)`,
    `CREATE TABLE contatos (
      id BIGSERIAL PRIMARY KEY,
      anuncio_id BIGINT NOT NULL REFERENCES anuncios(id),
      interessado_id BIGINT NOT NULL REFERENCES usuarios(id),
      criado_em BIGINT NOT NULL,
      encerrado_por BIGINT REFERENCES usuarios(id),
      encerrado_em BIGINT,
      UNIQUE (anuncio_id, interessado_id)
    )`,
    `CREATE INDEX contatos_interessado ON contatos(interessado_id)`,
    `CREATE TABLE interesses (
      id BIGSERIAL PRIMARY KEY,
      contato_id BIGINT NOT NULL REFERENCES contatos(id),
      vaga_id BIGINT REFERENCES vagas(id),
      ativo SMALLINT NOT NULL DEFAULT 1,
      criado_em BIGINT NOT NULL,
      encerrado_em BIGINT,
      motivo_fim TEXT
    )`,
    `CREATE INDEX interesses_contato ON interesses(contato_id)`,
    `CREATE TABLE mensagens (
      id BIGSERIAL PRIMARY KEY,
      contato_id BIGINT NOT NULL REFERENCES contatos(id),
      autor_id BIGINT NOT NULL REFERENCES usuarios(id),
      texto TEXT NOT NULL,
      criada_em BIGINT NOT NULL
    )`,
    `CREATE INDEX mensagens_contato ON mensagens(contato_id, id)`,
    `CREATE TABLE avisos (
      id BIGSERIAL PRIMARY KEY,
      usuario_id BIGINT NOT NULL REFERENCES usuarios(id),
      tipo TEXT NOT NULL CHECK (tipo IN ('interesse', 'mensagem')),
      contato_id BIGINT NOT NULL REFERENCES contatos(id),
      de_id BIGINT NOT NULL REFERENCES usuarios(id),
      resumo TEXT NOT NULL,
      lido SMALLINT NOT NULL DEFAULT 0,
      criado_em BIGINT NOT NULL
    )`,
    `CREATE INDEX avisos_usuario ON avisos(usuario_id, lido)`,
    `CREATE TABLE bloqueios (
      bloqueador_id BIGINT NOT NULL REFERENCES usuarios(id),
      bloqueado_id BIGINT NOT NULL REFERENCES usuarios(id),
      criado_em BIGINT NOT NULL,
      PRIMARY KEY (bloqueador_id, bloqueado_id)
    )`,
    `CREATE TABLE denuncias (
      id BIGSERIAL PRIMARY KEY,
      denunciante_id BIGINT NOT NULL REFERENCES usuarios(id),
      alvo_tipo TEXT NOT NULL CHECK (alvo_tipo IN ('perfil', 'anuncio', 'mensagem')),
      alvo_id BIGINT NOT NULL,
      alvo_usuario_id BIGINT REFERENCES usuarios(id),
      motivo TEXT NOT NULL,
      detalhe TEXT NOT NULL DEFAULT '',
      registro TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'aberta' CHECK (estado IN ('aberta', 'resolvida')),
      resolucao TEXT,
      resolvida_por BIGINT REFERENCES usuarios(id),
      resolvida_em BIGINT,
      criada_em BIGINT NOT NULL
    )`,
    `CREATE TABLE push_assinaturas (
      id BIGSERIAL PRIMARY KEY,
      usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      sessao_id BIGINT NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      criada_em BIGINT NOT NULL
    )`,
    `CREATE TABLE tentativas (
      chave TEXT PRIMARY KEY,
      inicio BIGINT NOT NULL,
      n INTEGER NOT NULL
    )`
  ],
  // v2
  [
    `ALTER TABLE anuncios ALTER COLUMN cidade SET DEFAULT ''`,
    `ALTER TABLE anuncios ALTER COLUMN cidade_norm SET DEFAULT ''`,
    `ALTER TABLE anuncios ALTER COLUMN tipo SET DEFAULT 'musico'`,
    `UPDATE anuncios SET tipo = 'musico', formacao_aberta = 1 WHERE tipo = 'banda'`,
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto_atualizada_em BIGINT NOT NULL DEFAULT 0`,
    `ALTER TABLE contatos ADD COLUMN IF NOT EXISTS decisao TEXT NOT NULL DEFAULT 'pendente' CHECK (decisao IN ('pendente', 'aprovado', 'recusado'))`,
    `ALTER TABLE contatos ADD COLUMN IF NOT EXISTS decidido_em BIGINT`,
    `ALTER TABLE contatos ADD COLUMN IF NOT EXISTS instrumentos_oferecidos TEXT NOT NULL DEFAULT '[]'`,
    `ALTER TABLE contatos ADD COLUMN IF NOT EXISTS lido_autor_msg_id BIGINT NOT NULL DEFAULT 0`,
    `ALTER TABLE contatos ADD COLUMN IF NOT EXISTS lido_interessado_msg_id BIGINT NOT NULL DEFAULT 0`,
    `ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check`,
    `ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN ('interesse', 'mensagem', 'decisao', 'convite'))`,
    `ALTER TABLE avisos ALTER COLUMN contato_id DROP NOT NULL`,
    `ALTER TABLE avisos ADD COLUMN IF NOT EXISTS anuncio_id BIGINT REFERENCES anuncios(id)`,
    `DELETE FROM avisos WHERE tipo = 'mensagem'`
  ],
  // v3
  [
    `ALTER TABLE anuncios ADD COLUMN IF NOT EXISTS convite_banda_hash TEXT UNIQUE`,
    `ALTER TABLE integrantes ADD COLUMN IF NOT EXISTS papel TEXT NOT NULL DEFAULT 'integrante' CHECK (papel IN ('lider', 'integrante'))`,
    `CREATE TABLE ensaios (
      id BIGSERIAL PRIMARY KEY,
      anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
      criador_id BIGINT NOT NULL REFERENCES usuarios(id),
      titulo TEXT NOT NULL,
      data_inicio BIGINT NOT NULL,
      duracao_min INTEGER NOT NULL DEFAULT 120,
      local_texto TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      cancelado_em BIGINT,
      criado_em BIGINT NOT NULL
    )`,
    `CREATE INDEX ensaios_anuncio ON ensaios(anuncio_id, data_inicio)`,
    `CREATE INDEX ensaios_data ON ensaios(data_inicio)`,
    `CREATE TABLE ensaio_participantes (
      ensaio_id BIGINT NOT NULL REFERENCES ensaios(id) ON DELETE CASCADE,
      usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      contato_id BIGINT REFERENCES contatos(id) ON DELETE SET NULL,
      tipo TEXT NOT NULL DEFAULT 'integrante' CHECK (tipo IN ('integrante', 'candidato')),
      instrumentos TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'confirmado', 'recusado')),
      respondido_em BIGINT,
      PRIMARY KEY (ensaio_id, usuario_id)
    )`,
    `CREATE INDEX ensaio_part_usuario ON ensaio_participantes(usuario_id, status)`,
    `CREATE TABLE ensaio_notas (
      id BIGSERIAL PRIMARY KEY,
      ensaio_id BIGINT NOT NULL REFERENCES ensaios(id) ON DELETE CASCADE,
      autor_id BIGINT NOT NULL REFERENCES usuarios(id),
      momento TEXT NOT NULL CHECK (momento IN ('pauta', 'pos_ensaio')),
      texto TEXT NOT NULL,
      concluido SMALLINT NOT NULL DEFAULT 0,
      criado_em BIGINT NOT NULL
    )`,
    `CREATE INDEX ensaio_notas_ensaio ON ensaio_notas(ensaio_id, momento, id)`,
    `ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check`,
    `ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN ('interesse', 'mensagem', 'decisao', 'convite', 'ensaio'))`,
    `ALTER TABLE avisos ADD COLUMN IF NOT EXISTS ensaio_id BIGINT REFERENCES ensaios(id) ON DELETE CASCADE`
  ],
  // v4
  [
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS intencao TEXT CHECK (intencao IN ('achar', 'completar', 'organizar'))`
  ],
  // v5
  [
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS regiao TEXT`,
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nivel TEXT CHECK (nivel IN ('Iniciante', 'Intermediário', 'Experiente'))`,
    `ALTER TABLE anuncios ADD COLUMN IF NOT EXISTS regiao TEXT`,
    `ALTER TABLE vagas ADD COLUMN IF NOT EXISTS nivel TEXT NOT NULL DEFAULT 'Qualquer nível' CHECK (nivel IN ('Qualquer nível', 'Iniciante', 'Intermediário', 'Experiente'))`
  ],
  // v6
  [
    `CREATE TABLE IF NOT EXISTS estou_disponivel (
      id BIGSERIAL PRIMARY KEY,
      usuario_id BIGINT NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
      instrumentos TEXT NOT NULL,
      nivel TEXT NOT NULL CHECK (nivel IN ('Iniciante', 'Intermediário', 'Experiente')),
      regiao TEXT NOT NULL,
      frase TEXT NOT NULL DEFAULT '',
      pausado SMALLINT NOT NULL DEFAULT 0,
      confirmado_em BIGINT NOT NULL,
      criado_em BIGINT NOT NULL
    )`,
    `ALTER TABLE contatos ADD COLUMN IF NOT EXISTS origem TEXT NOT NULL DEFAULT 'candidatura' CHECK (origem IN ('candidatura', 'convite'))`
  ],
  // v7
  [
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS alerta_vagas SMALLINT NOT NULL DEFAULT 0`,
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultimo_push_vagas_em BIGINT`,
    `CREATE INDEX IF NOT EXISTS usuarios_alerta_vagas ON usuarios(regiao) WHERE alerta_vagas = 1`,
    `ALTER TABLE avisos ADD COLUMN IF NOT EXISTS vaga_id BIGINT REFERENCES vagas(id) ON DELETE CASCADE`,
    `ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check`,
    `ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN ('interesse', 'mensagem', 'decisao', 'convite', 'ensaio', 'vaga'))`
  ],
  // v8
  [
    `ALTER TABLE avisos ADD COLUMN IF NOT EXISTS evento TEXT`,
    `ALTER TABLE avisos ADD COLUMN IF NOT EXISTS dados TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE avisos ALTER COLUMN resumo SET DEFAULT ''`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS lembrete_enviado_em BIGINT`,
    `CREATE INDEX IF NOT EXISTS ensaios_sem_lembrete ON ensaios(data_inicio) WHERE lembrete_enviado_em IS NULL AND cancelado_em IS NULL`
  ],
  // v9
  [
    `CREATE TABLE IF NOT EXISTS ensaio_series (
      id BIGSERIAL PRIMARY KEY,
      anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
      criador_id BIGINT NOT NULL REFERENCES usuarios(id),
      titulo TEXT NOT NULL,
      inicio BIGINT NOT NULL,
      duracao_min INTEGER NOT NULL DEFAULT 120,
      local_texto TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      ativa SMALLINT NOT NULL DEFAULT 1,
      criado_em BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS ensaio_series_ativas ON ensaio_series(anuncio_id) WHERE ativa = 1`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS serie_id BIGINT REFERENCES ensaio_series(id) ON DELETE SET NULL`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS serie_ordem INTEGER`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ensaios_serie_ordem ON ensaios(serie_id, serie_ordem) WHERE serie_id IS NOT NULL`,
    `ALTER TABLE ensaio_notas ADD COLUMN IF NOT EXISTS trazida_de BIGINT REFERENCES ensaio_notas(id) ON DELETE SET NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ensaio_notas_trazida ON ensaio_notas(ensaio_id, trazida_de) WHERE trazida_de IS NOT NULL`
  ],
  // v10
  [
    `ALTER TABLE tentativas ADD COLUMN IF NOT EXISTS expira_em BIGINT`,
    `CREATE INDEX IF NOT EXISTS tentativas_expira_em ON tentativas(expira_em) WHERE expira_em IS NOT NULL`
  ],
  // v11
  [
    `CREATE TABLE IF NOT EXISTS erros_app (
      id BIGSERIAL PRIMARY KEY,
      assinatura TEXT NOT NULL UNIQUE,
      origem TEXT NOT NULL CHECK (origem IN ('servidor', 'fundo', 'push', 'previa', 'rotina', 'cliente')),
      request_id TEXT,
      rota TEXT NOT NULL DEFAULT '',
      metodo TEXT NOT NULL DEFAULT '',
      status INTEGER,
      mensagem TEXT NOT NULL,
      pilha TEXT NOT NULL DEFAULT '',
      usuario_id BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
      ocorrencias INTEGER NOT NULL DEFAULT 1,
      primeiro_em BIGINT NOT NULL,
      ultimo_em BIGINT NOT NULL,
      ultimo_alerta_em BIGINT
    )`,
    `CREATE INDEX IF NOT EXISTS erros_app_ultimo_em ON erros_app(ultimo_em DESC)`
  ],
  // v12
  [
    `CREATE INDEX IF NOT EXISTS avisos_ensaio ON avisos(ensaio_id) WHERE ensaio_id IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS ensaios_criador ON ensaios(criador_id)`
  ],
  // v13
  [
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS disponibilidade TEXT NOT NULL DEFAULT '[]'`,
    `ALTER TABLE estou_disponivel ADD COLUMN IF NOT EXISTS disponibilidade TEXT NOT NULL DEFAULT '[]'`,
    `ALTER TABLE anuncios ADD COLUMN IF NOT EXISTS disponibilidade TEXT NOT NULL DEFAULT '[]'`
  ],
  // v14
  [
    `CREATE TABLE IF NOT EXISTS ensaio_enquetes (
      id BIGSERIAL PRIMARY KEY,
      anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
      criador_id BIGINT NOT NULL REFERENCES usuarios(id),
      titulo TEXT NOT NULL,
      duracao_min INTEGER NOT NULL DEFAULT 120,
      local_texto TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      estado TEXT NOT NULL DEFAULT 'aberta' CHECK (estado IN ('aberta', 'confirmada', 'cancelada')),
      ensaio_id BIGINT REFERENCES ensaios(id) ON DELETE SET NULL,
      criado_em BIGINT NOT NULL,
      encerrada_em BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ensaio_enquete_opcoes (
      id BIGSERIAL PRIMARY KEY,
      enquete_id BIGINT NOT NULL REFERENCES ensaio_enquetes(id) ON DELETE CASCADE,
      data_inicio BIGINT NOT NULL,
      ordem INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ensaio_enquete_votos (
      opcao_id BIGINT NOT NULL REFERENCES ensaio_enquete_opcoes(id) ON DELETE CASCADE,
      usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      voto TEXT NOT NULL CHECK (voto IN ('posso', 'nao_posso')),
      respondido_em BIGINT NOT NULL,
      PRIMARY KEY (opcao_id, usuario_id)
    )`,
    `CREATE TABLE IF NOT EXISTS ensaio_enquete_candidatos (
      enquete_id BIGINT NOT NULL REFERENCES ensaio_enquetes(id) ON DELETE CASCADE,
      contato_id BIGINT NOT NULL REFERENCES contatos(id) ON DELETE CASCADE,
      usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      instrumentos TEXT NOT NULL DEFAULT '[]',
      PRIMARY KEY (enquete_id, usuario_id)
    )`,
    `CREATE INDEX IF NOT EXISTS ensaio_enquetes_abertas ON ensaio_enquetes(anuncio_id) WHERE estado = 'aberta'`,
    `CREATE INDEX IF NOT EXISTS ensaio_enquete_opcoes_enquete ON ensaio_enquete_opcoes(enquete_id)`
  ],
  // v15: Escolas parceiras, vínculos (gestor/aluno) e colunas de Contas juvenis (-18, ADR 0011).
  [
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS faixa_etaria TEXT NOT NULL DEFAULT 'adulto' CHECK (faixa_etaria IN ('adulto', 'menor'))`,
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS responsavel_nome TEXT`,
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS responsavel_contato TEXT`,
    `ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS consentimento_responsavel_em BIGINT`,
    `CREATE TABLE IF NOT EXISTS escolas (
      id BIGSERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      regiao TEXT NOT NULL,
      endereco TEXT NOT NULL DEFAULT '',
      contato TEXT NOT NULL DEFAULT '',
      ativa SMALLINT NOT NULL DEFAULT 1,
      criada_em BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS escola_vinculos (
      id BIGSERIAL PRIMARY KEY,
      escola_id BIGINT NOT NULL REFERENCES escolas(id) ON DELETE CASCADE,
      usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      papel TEXT NOT NULL CHECK (papel IN ('gestor', 'aluno')),
      criado_por BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
      criado_em BIGINT NOT NULL,
      removido_em BIGINT
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS escola_vinculos_ativo ON escola_vinculos(escola_id, usuario_id) WHERE removido_em IS NULL`,
    `CREATE INDEX IF NOT EXISTS escola_vinculos_usuario ON escola_vinculos(usuario_id) WHERE removido_em IS NULL`
  ],
  // v16: Salas de ensaio, Bloqueios de sala, Reservas de sala em ensaios e sugestões de horários alternativos.
  [
    `CREATE TABLE IF NOT EXISTS escola_salas (
      id BIGSERIAL PRIMARY KEY,
      escola_id BIGINT NOT NULL REFERENCES escolas(id) ON DELETE CASCADE,
      nome TEXT NOT NULL,
      capacidade INTEGER,
      equipamentos TEXT NOT NULL DEFAULT '',
      expediente TEXT NOT NULL DEFAULT '[]',
      ativa SMALLINT NOT NULL DEFAULT 1,
      criada_em BIGINT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS escola_sala_bloqueios (
      id BIGSERIAL PRIMARY KEY,
      sala_id BIGINT NOT NULL REFERENCES escola_salas(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL CHECK (tipo IN ('semanal', 'pontual')),
      motivo TEXT NOT NULL,
      dia_semana INTEGER CHECK (dia_semana IS NULL OR (dia_semana >= 0 AND dia_semana <= 6)),
      hora_inicio_min INTEGER,
      hora_fim_min INTEGER,
      inicio_em BIGINT,
      fim_em BIGINT,
      criado_por BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
      criado_em BIGINT NOT NULL
    )`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS sala_id BIGINT REFERENCES escola_salas(id) ON DELETE SET NULL`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_status TEXT CHECK (reserva_status IS NULL OR reserva_status IN ('pendente', 'aprovada', 'recusada'))`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_justificativa TEXT`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_decidida_por BIGINT REFERENCES usuarios(id) ON DELETE SET NULL`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_decidida_em BIGINT`,
    `CREATE TABLE IF NOT EXISTS ensaio_sugestoes_horario (
      id BIGSERIAL PRIMARY KEY,
      ensaio_id BIGINT NOT NULL REFERENCES ensaios(id) ON DELETE CASCADE,
      sala_id BIGINT NOT NULL REFERENCES escola_salas(id) ON DELETE CASCADE,
      data_inicio BIGINT NOT NULL,
      duracao_min INTEGER NOT NULL,
      aceita_em BIGINT,
      criada_por BIGINT REFERENCES usuarios(id) ON DELETE SET NULL,
      criada_em BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS ensaios_sala_ativos ON ensaios(sala_id, data_inicio) WHERE sala_id IS NOT NULL AND cancelado_em IS NULL`,
    `CREATE INDEX IF NOT EXISTS ensaio_sugestoes_ensaio ON ensaio_sugestoes_horario(ensaio_id)`
  ],
  // v17: Repertório leve da banda (banda_musicas) e vínculo opcional na Pauta (ensaio_notas.musica_id).
  [
    `CREATE TABLE IF NOT EXISTS banda_musicas (
      id BIGSERIAL PRIMARY KEY,
      anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
      autor_id BIGINT NOT NULL REFERENCES usuarios(id),
      titulo TEXT NOT NULL,
      artista TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'para_tirar' CHECK (status IN ('para_tirar', 'ensaiando', 'pronta')),
      tom TEXT NOT NULL DEFAULT '',
      links TEXT NOT NULL DEFAULT '[]',
      criada_em BIGINT NOT NULL,
      atualizada_em BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS banda_musicas_anuncio ON banda_musicas(anuncio_id, atualizada_em DESC)`,
    `ALTER TABLE ensaio_notas ADD COLUMN IF NOT EXISTS musica_id BIGINT REFERENCES banda_musicas(id) ON DELETE SET NULL`
  ],
  // v18: Controle de comparecimento / no-show em Reservas de sala (/escola).
  [
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_comparecimento TEXT CHECK (reserva_comparecimento IN ('compareceu', 'nao_compareceu'))`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_comparecimento_obs TEXT`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_comparecimento_por BIGINT REFERENCES usuarios(id) ON DELETE SET NULL`,
    `ALTER TABLE ensaios ADD COLUMN IF NOT EXISTS reserva_comparecimento_em BIGINT`,
    `CREATE INDEX IF NOT EXISTS ensaios_comparecimento_anuncio ON ensaios(anuncio_id, data_inicio) WHERE sala_id IS NOT NULL AND cancelado_em IS NULL AND reserva_comparecimento = 'nao_compareceu'`
  ]
];
