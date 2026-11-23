-- Inicialização para banco vazio já selecionado.
CREATE TABLE usuarios (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    nome VARCHAR(120) NOT NULL,
    email VARCHAR(180) NOT NULL,
    senha_hash VARCHAR(255) NOT NULL,

    perfil ENUM(
        'OPERACIONAL',
        'RH',
        'ADMINISTRADOR'
    ) NOT NULL,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    atualizado_em DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    UNIQUE KEY uk_usuarios_email (email),

    CONSTRAINT chk_usuarios_nome
        CHECK (TRIM(nome) <> ''),

    CONSTRAINT chk_usuarios_email
        CHECK (TRIM(email) <> '')
) ENGINE=InnoDB;


/* ============================================================
   3. PRESTADORES
   ============================================================ */

CREATE TABLE prestadores (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    nome VARCHAR(150) NOT NULL,
    documento VARCHAR(30) NOT NULL,

    telefone VARCHAR(25) NULL,
    email VARCHAR(180) NULL,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    atualizado_em DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    UNIQUE KEY uk_prestadores_documento (documento),

    KEY idx_prestadores_nome (nome),
    KEY idx_prestadores_ativo (ativo),

    CONSTRAINT chk_prestadores_nome
        CHECK (TRIM(nome) <> ''),

    CONSTRAINT chk_prestadores_documento
        CHECK (TRIM(documento) <> '')
) ENGINE=InnoDB;


/* ============================================================
   4. FUNÇÕES
   ============================================================ */

CREATE TABLE funcoes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    nome VARCHAR(100) NOT NULL,

    valor_hora DECIMAL(10,2) NOT NULL,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    PRIMARY KEY (id),

    UNIQUE KEY uk_funcoes_nome (nome),

    CONSTRAINT chk_funcoes_nome
        CHECK (TRIM(nome) <> ''),

    CONSTRAINT chk_funcoes_valor_hora
        CHECK (valor_hora > 0)
) ENGINE=InnoDB;


/* ============================================================
   5. SETORES
   ============================================================ */

CREATE TABLE setores (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    nome VARCHAR(100) NOT NULL,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    PRIMARY KEY (id),

    UNIQUE KEY uk_setores_nome (nome),

    CONSTRAINT chk_setores_nome
        CHECK (TRIM(nome) <> '')
) ENGINE=InnoDB;


/* ============================================================
   6. JORNADAS
   ============================================================ */

CREATE TABLE jornadas (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    /* --------------------------------------------------------
       DADOS DA JORNADA
       -------------------------------------------------------- */

    prestador_id BIGINT UNSIGNED NOT NULL,
    funcao_id BIGINT UNSIGNED NOT NULL,
    setor_id BIGINT UNSIGNED NOT NULL,

    data_jornada DATE NOT NULL,

    /*
       É uma cópia histórica do valor da função no momento
       em que a jornada é criada.

       Se o valor da função mudar depois, esta jornada
       permanece com o valor original.
    */
    valor_hora DECIMAL(10,2) NOT NULL,


    /* --------------------------------------------------------
       MARCAÇÕES DE PONTO
       -------------------------------------------------------- */

    entrada_em DATETIME NULL,

    inicio_intervalo_em DATETIME NULL,

    fim_intervalo_em DATETIME NULL,

    saida_em DATETIME NULL,


    /* --------------------------------------------------------
       RESULTADO DO CÁLCULO
       -------------------------------------------------------- */

    minutos_trabalhados INT UNSIGNED NULL,

    valor_calculado DECIMAL(12,2) NULL,


    /* --------------------------------------------------------
       FLUXO DA JORNADA
       -------------------------------------------------------- */

    status ENUM(
        'EM_ANDAMENTO',
        'AGUARDANDO_CONFERENCIA',
        'AGUARDANDO_AUTORIZACAO',
        'AUTORIZADO',
        'REJEITADO',
        'PAGO',
        'CANCELADO',
        'AGUARDANDO_AUTORIZACAO_REALIZACAO',
        'AUTORIZADA_PARA_REALIZACAO',
        'REALIZACAO_REJEITADA'
    ) NOT NULL DEFAULT 'AGUARDANDO_AUTORIZACAO_REALIZACAO',

    realizacao_decidida_por BIGINT UNSIGNED NULL,
    realizacao_decidida_em DATETIME NULL,
    justificativa_rejeicao_realizacao VARCHAR(1000) NULL,
    legado_sem_aprovacao_previa BOOLEAN NOT NULL DEFAULT FALSE,


    /* --------------------------------------------------------
       CRIAÇÃO
       -------------------------------------------------------- */

    criada_por BIGINT UNSIGNED NOT NULL,

    excluida_em DATETIME NULL,
    excluida_por BIGINT UNSIGNED NULL,

    criada_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,


    /* --------------------------------------------------------
       CONFERÊNCIA DO RH
       -------------------------------------------------------- */

    conferida_por BIGINT UNSIGNED NULL,

    conferida_em DATETIME NULL,


    /* --------------------------------------------------------
       DECISÃO DO ADMINISTRADOR
       -------------------------------------------------------- */

    decidida_por BIGINT UNSIGNED NULL,

    decidida_em DATETIME NULL,

    justificativa_rejeicao VARCHAR(1000) NULL,


    /* --------------------------------------------------------
       PAGAMENTO
       -------------------------------------------------------- */

    paga_por BIGINT UNSIGNED NULL,

    data_pagamento DATE NULL,


    /* --------------------------------------------------------
       CONTROLE
       -------------------------------------------------------- */

    atualizado_em DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,


    /* --------------------------------------------------------
       CHAVE PRIMÁRIA
       -------------------------------------------------------- */

    PRIMARY KEY (id),


    /* --------------------------------------------------------
       ÍNDICES
       -------------------------------------------------------- */

    KEY idx_jornadas_prestador (
        prestador_id
    ),

    KEY idx_jornadas_data (
        data_jornada
    ),

    KEY idx_jornadas_status (
        status
    ),

    KEY idx_jornadas_lixeira (excluida_em, id),

    KEY idx_jornadas_prestador_status (
        prestador_id,
        status
    ),


    /* --------------------------------------------------------
       CHAVES ESTRANGEIRAS
       -------------------------------------------------------- */

    CONSTRAINT fk_jornadas_prestador
        FOREIGN KEY (prestador_id)
        REFERENCES prestadores (id),

    CONSTRAINT fk_jornadas_funcao
        FOREIGN KEY (funcao_id)
        REFERENCES funcoes (id),

    CONSTRAINT fk_jornadas_setor
        FOREIGN KEY (setor_id)
        REFERENCES setores (id),

    CONSTRAINT fk_jornadas_criada_por
        FOREIGN KEY (criada_por)
        REFERENCES usuarios (id),

    CONSTRAINT fk_jornadas_excluida_por
        FOREIGN KEY (excluida_por)
        REFERENCES usuarios (id),

    CONSTRAINT fk_jornadas_realizacao_decidida_por
        FOREIGN KEY (realizacao_decidida_por)
        REFERENCES usuarios (id),

    CONSTRAINT fk_jornadas_conferida_por
        FOREIGN KEY (conferida_por)
        REFERENCES usuarios (id),

    CONSTRAINT fk_jornadas_decidida_por
        FOREIGN KEY (decidida_por)
        REFERENCES usuarios (id),

    CONSTRAINT fk_jornadas_paga_por
        FOREIGN KEY (paga_por)
        REFERENCES usuarios (id),


    /* --------------------------------------------------------
       VALIDAÇÕES BÁSICAS
       -------------------------------------------------------- */

    CONSTRAINT chk_jornadas_valor_hora
        CHECK (valor_hora > 0),

    CONSTRAINT chk_jornadas_minutos
        CHECK (
            minutos_trabalhados IS NULL
            OR minutos_trabalhados >= 0
        ),

    CONSTRAINT chk_jornadas_valor_calculado
        CHECK (
            valor_calculado IS NULL
            OR valor_calculado >= 0
        ),

    /*
       Não pode iniciar intervalo sem ter entrada.
    */
    CONSTRAINT chk_intervalo_exige_entrada
        CHECK (
            inicio_intervalo_em IS NULL
            OR entrada_em IS NOT NULL
        ),

    /*
       Fim do intervalo exige início do intervalo.
    */
    CONSTRAINT chk_fim_intervalo_exige_inicio
        CHECK (
            fim_intervalo_em IS NULL
            OR inicio_intervalo_em IS NOT NULL
        ),

    /*
       Fim do intervalo deve acontecer depois do início.
    */
    CONSTRAINT chk_ordem_intervalo
        CHECK (
            fim_intervalo_em IS NULL
            OR fim_intervalo_em > inicio_intervalo_em
        ),

    /*
       Saída deve ser posterior à entrada.
    */
    CONSTRAINT chk_saida_depois_entrada
        CHECK (
            saida_em IS NULL
            OR (
                entrada_em IS NOT NULL
                AND saida_em > entrada_em
            )
        ),

    /*
       Se houve intervalo, não pode sair enquanto
       ele ainda estiver aberto.
    */
    CONSTRAINT chk_saida_intervalo_fechado
        CHECK (
            saida_em IS NULL
            OR inicio_intervalo_em IS NULL
            OR fim_intervalo_em IS NOT NULL
        ),

    /*
       Se houve intervalo, a saída precisa ocorrer
       depois do fim dele.
    */
    CONSTRAINT chk_saida_depois_intervalo
        CHECK (
            saida_em IS NULL
            OR fim_intervalo_em IS NULL
            OR saida_em > fim_intervalo_em
        )

) ENGINE=InnoDB;


/* ============================================================
   7. HISTÓRICO DA JORNADA
   ============================================================ */

CREATE TABLE historico_jornada (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    jornada_id BIGINT UNSIGNED NOT NULL,

    usuario_id BIGINT UNSIGNED NOT NULL,

    /*
       Exemplos:

       CRIACAO
       ENTRADA
       INICIO_INTERVALO
       FIM_INTERVALO
       SAIDA
       CORRECAO
       CONFERENCIA
       AUTORIZACAO
       REJEICAO
       PAGAMENTO
    */
    acao VARCHAR(50) NOT NULL,

    descricao VARCHAR(500) NULL,

    /*
       Utilizados principalmente em correções.
    */
    dados_anteriores JSON NULL,

    dados_novos JSON NULL,

    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    KEY idx_historico_jornada (
        jornada_id,
        criado_em
    ),

    KEY idx_historico_usuario (
        usuario_id
    ),

    CONSTRAINT fk_historico_jornada
        FOREIGN KEY (jornada_id)
        REFERENCES jornadas (id),

    CONSTRAINT fk_historico_usuario
        FOREIGN KEY (usuario_id)
        REFERENCES usuarios (id),

    CONSTRAINT chk_historico_acao
        CHECK (TRIM(acao) <> '')
) ENGINE=InnoDB;


/* ============================================================
   8. DADOS INICIAIS DE FUNÇÕES
   ============================================================ */

/* Notificacoes persistentes e fila de push */
CREATE TABLE IF NOT EXISTS notificacoes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id BIGINT UNSIGNED NOT NULL, jornada_id BIGINT UNSIGNED NOT NULL,
    tipo VARCHAR(50) NOT NULL, titulo VARCHAR(120) NOT NULL, mensagem VARCHAR(500) NOT NULL,
    lida_em DATETIME NULL, criada_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_notificacoes_usuario (usuario_id, lida_em, id),
    CONSTRAINT fk_notificacoes_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
    CONSTRAINT fk_notificacoes_jornada FOREIGN KEY (jornada_id) REFERENCES jornadas(id) ON DELETE CASCADE
  ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS dispositivos_notificacao (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id BIGINT UNSIGNED NOT NULL, expo_push_token VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    plataforma VARCHAR(10) NOT NULL, ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_dispositivo_token (expo_push_token), KEY idx_dispositivo_usuario (usuario_id, ativo),
    CONSTRAINT fk_dispositivo_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
  ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS entregas_push (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    notificacao_id BIGINT UNSIGNED NOT NULL, dispositivo_id BIGINT UNSIGNED NOT NULL,
    estado VARCHAR(25) NOT NULL DEFAULT 'PENDENTE', tentativas TINYINT UNSIGNED NOT NULL DEFAULT 0,
    proxima_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, ticket_id VARCHAR(100) NULL, erro VARCHAR(100) NULL,
    UNIQUE KEY uk_entrega_notificacao_dispositivo (notificacao_id, dispositivo_id),
    KEY idx_push_fila (estado, proxima_em),
    CONSTRAINT fk_push_notificacao FOREIGN KEY (notificacao_id) REFERENCES notificacoes(id) ON DELETE CASCADE,
    CONSTRAINT fk_push_dispositivo FOREIGN KEY (dispositivo_id) REFERENCES dispositivos_notificacao(id) ON DELETE CASCADE
  ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS migracoes_projeto (nome VARCHAR(100) NOT NULL PRIMARY KEY, aplicada_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB;
INSERT INTO migracoes_projeto (nome) VALUES ('20261022_dupla_aprovacao_notificacoes');

INSERT INTO funcoes (
    nome,
    valor_hora
)
VALUES
    ('Garçom', 25.00),
    ('Auxiliar de Cozinha', 22.00),
    ('Bartender', 28.00),
    ('Recepcionista', 24.00),
    ('Camareiro', 23.00),
    ('Copeiro', 21.00);


/* ============================================================
   9. DADOS INICIAIS DE SETORES
   ============================================================ */

INSERT INTO setores (
    nome
)
VALUES
    ('Restaurante'),
    ('Cozinha'),
    ('Bar'),
    ('Recepção'),
    ('Eventos'),
    ('Governança');



ALTER TABLE jornadas ADD COLUMN chegada_prevista TIME NULL, ADD COLUMN saida_prevista TIME NULL;
