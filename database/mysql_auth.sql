-- Estrutura de tabelas de login para o Banco de Dados MySQL / MariaDB da Hostinger
-- O servidor cria essas tabelas automaticamente ao iniciar, mas você também pode
-- importar este arquivo manualmente pelo phpMyAdmin se preferir.

CREATE TABLE IF NOT EXISTS app_users (
  id VARCHAR(100) PRIMARY KEY,
  username VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'CONSULTA',
  status VARCHAR(30) NOT NULL DEFAULT 'ATIVO',
  invite_code VARCHAR(60) NULL,
  invited_by VARCHAR(100) NULL,
  created_at VARCHAR(40) NOT NULL,
  last_sign_in_at VARCHAR(40) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(100) NOT NULL,
  expires_at VARCHAR(40) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_user_sessions_user (user_id),
  INDEX idx_user_sessions_expires (expires_at),
  CONSTRAINT fk_user_sessions_user
    FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
