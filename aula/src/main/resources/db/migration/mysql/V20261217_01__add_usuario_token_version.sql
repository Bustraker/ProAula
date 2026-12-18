SET @usuario_token_version_ddl = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'usuario'
       AND COLUMN_NAME = 'token_version') = 0,
    'ALTER TABLE usuario ADD COLUMN token_version INT NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE usuario_token_version_stmt FROM @usuario_token_version_ddl;
EXECUTE usuario_token_version_stmt;
DEALLOCATE PREPARE usuario_token_version_stmt;
