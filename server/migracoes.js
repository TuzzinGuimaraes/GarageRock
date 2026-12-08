// Migrações em ordem. Nunca edite uma já aplicada em produção: acrescente outra ao fim da lista.
// Timestamps em milissegundos (BIGINT); listas guardadas como texto JSON; flags como SMALLINT 0/1.
export const MIGRACOES = [
  `
  CREATE TABLE usuarios (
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
  );
  CREATE TABLE sessoes (
    id BIGSERIAL PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    restrita SMALLINT NOT NULL DEFAULT 0,
    criada_em BIGINT NOT NULL,
    expira_em BIGINT NOT NULL
  );
  CREATE INDEX sessoes_usuario ON sessoes(usuario_id);
  CREATE TABLE anuncios (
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
  );
  CREATE INDEX anuncios_publicado ON anuncios(publicado_em DESC);
  CREATE INDEX anuncios_autor ON anuncios(autor_id);
  CREATE TABLE vagas (
    id BIGSERIAL PRIMARY KEY,
    anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
    instrumento TEXT NOT NULL,
    aberta SMALLINT NOT NULL DEFAULT 1,
    ordem INTEGER NOT NULL
  );
  CREATE INDEX vagas_anuncio ON vagas(anuncio_id);
  CREATE TABLE integrantes (
    id BIGSERIAL PRIMARY KEY,
    anuncio_id BIGINT NOT NULL REFERENCES anuncios(id) ON DELETE CASCADE,
    instrumento TEXT NOT NULL,
    nome TEXT NOT NULL,
    usuario_id BIGINT REFERENCES usuarios(id),
    estado TEXT NOT NULL DEFAULT 'sem-conta' CHECK (estado IN ('sem-conta', 'convidado', 'aceito', 'vinculado')),
    convite_hash TEXT UNIQUE,
    aparecer SMALLINT NOT NULL DEFAULT 0,
    ordem INTEGER NOT NULL
  );
  CREATE INDEX integrantes_anuncio ON integrantes(anuncio_id);
  CREATE TABLE contatos (
    id BIGSERIAL PRIMARY KEY,
    anuncio_id BIGINT NOT NULL REFERENCES anuncios(id),
    interessado_id BIGINT NOT NULL REFERENCES usuarios(id),
    criado_em BIGINT NOT NULL,
    encerrado_por BIGINT REFERENCES usuarios(id),
    encerrado_em BIGINT,
    UNIQUE (anuncio_id, interessado_id)
  );
  CREATE INDEX contatos_interessado ON contatos(interessado_id);
  CREATE TABLE interesses (
    id BIGSERIAL PRIMARY KEY,
    contato_id BIGINT NOT NULL REFERENCES contatos(id),
    vaga_id BIGINT REFERENCES vagas(id),
    ativo SMALLINT NOT NULL DEFAULT 1,
    criado_em BIGINT NOT NULL,
    encerrado_em BIGINT,
    motivo_fim TEXT
  );
  CREATE INDEX interesses_contato ON interesses(contato_id);
  CREATE TABLE mensagens (
    id BIGSERIAL PRIMARY KEY,
    contato_id BIGINT NOT NULL REFERENCES contatos(id),
    autor_id BIGINT NOT NULL REFERENCES usuarios(id),
    texto TEXT NOT NULL,
    criada_em BIGINT NOT NULL
  );
  CREATE INDEX mensagens_contato ON mensagens(contato_id, id);
  CREATE TABLE avisos (
    id BIGSERIAL PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id),
    tipo TEXT NOT NULL CHECK (tipo IN ('interesse', 'mensagem')),
    contato_id BIGINT NOT NULL REFERENCES contatos(id),
    de_id BIGINT NOT NULL REFERENCES usuarios(id),
    resumo TEXT NOT NULL,
    lido SMALLINT NOT NULL DEFAULT 0,
    criado_em BIGINT NOT NULL
  );
  CREATE INDEX avisos_usuario ON avisos(usuario_id, lido);
  CREATE TABLE bloqueios (
    bloqueador_id BIGINT NOT NULL REFERENCES usuarios(id),
    bloqueado_id BIGINT NOT NULL REFERENCES usuarios(id),
    criado_em BIGINT NOT NULL,
    PRIMARY KEY (bloqueador_id, bloqueado_id)
  );
  CREATE TABLE denuncias (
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
  );
  CREATE TABLE push_assinaturas (
    id BIGSERIAL PRIMARY KEY,
    usuario_id BIGINT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    -- Ligada à sessão: sair, trocar senha, recuperar acesso ou suspender a conta encerra o push daquele aparelho.
    sessao_id BIGINT NOT NULL REFERENCES sessoes(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    criada_em BIGINT NOT NULL
  );
  -- Limite de tentativas compartilhado entre instâncias serverless.
  CREATE TABLE tentativas (
    chave TEXT PRIMARY KEY,
    inicio BIGINT NOT NULL,
    n INTEGER NOT NULL
  );
  `,
  `
  ALTER TABLE anuncios ALTER COLUMN cidade SET DEFAULT '';
  ALTER TABLE anuncios ALTER COLUMN cidade_norm SET DEFAULT '';
  ALTER TABLE anuncios ALTER COLUMN tipo SET DEFAULT 'musico';
  UPDATE anuncios SET tipo = 'musico', formacao_aberta = 1 WHERE tipo = 'banda';

  ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS foto_atualizada_em BIGINT NOT NULL DEFAULT 0;

  ALTER TABLE contatos ADD COLUMN IF NOT EXISTS decisao TEXT NOT NULL DEFAULT 'pendente' CHECK (decisao IN ('pendente', 'aprovado', 'recusado'));
  ALTER TABLE contatos ADD COLUMN IF NOT EXISTS decidido_em BIGINT;
  ALTER TABLE contatos ADD COLUMN IF NOT EXISTS instrumentos_oferecidos TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE contatos ADD COLUMN IF NOT EXISTS lido_autor_msg_id BIGINT NOT NULL DEFAULT 0;
  ALTER TABLE contatos ADD COLUMN IF NOT EXISTS lido_interessado_msg_id BIGINT NOT NULL DEFAULT 0;

  ALTER TABLE avisos DROP CONSTRAINT IF EXISTS avisos_tipo_check;
  ALTER TABLE avisos ADD CONSTRAINT avisos_tipo_check CHECK (tipo IN ('interesse', 'mensagem', 'decisao', 'convite'));
  ALTER TABLE avisos ALTER COLUMN contato_id DROP NOT NULL;
  ALTER TABLE avisos ADD COLUMN IF NOT EXISTS anuncio_id BIGINT REFERENCES anuncios(id);
  DELETE FROM avisos WHERE tipo = 'mensagem';
  `
];
