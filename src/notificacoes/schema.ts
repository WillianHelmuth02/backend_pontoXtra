/** Migração aditiva: nunca recria tabelas nem remove registros existentes. */
export const SCHEMA_NOTIFICACOES = [
  `CREATE TABLE IF NOT EXISTS notificacoes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id BIGINT UNSIGNED NOT NULL,
    jornada_id BIGINT UNSIGNED NOT NULL,
    tipo VARCHAR(50) NOT NULL,
    titulo VARCHAR(120) NOT NULL,
    mensagem VARCHAR(500) NOT NULL,
    lida_em DATETIME NULL,
    criada_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_notificacao_usuario (usuario_id, id),
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
    FOREIGN KEY (jornada_id) REFERENCES jornadas(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS dispositivos_notificacao (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id BIGINT UNSIGNED NOT NULL,
    expo_push_token VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    plataforma VARCHAR(10) NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_dispositivo_usuario (usuario_id, ativo),
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS entregas_push (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    notificacao_id BIGINT UNSIGNED NOT NULL,
    dispositivo_id BIGINT UNSIGNED NOT NULL,
    estado VARCHAR(25) NOT NULL DEFAULT 'PENDENTE',
    tentativas TINYINT UNSIGNED NOT NULL DEFAULT 0,
    proxima_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ticket_id VARCHAR(100) NULL,
    erro VARCHAR(100) NULL,
    INDEX idx_push_fila (estado, proxima_em),
    FOREIGN KEY (notificacao_id) REFERENCES notificacoes(id) ON DELETE CASCADE,
    FOREIGN KEY (dispositivo_id) REFERENCES dispositivos_notificacao(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
];
