-- Idempotent analytical and operational indexes for incidente queries
SET @incidente_idx_ddl = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incidente') > 0
    AND (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'incidente'
           AND INDEX_NAME = 'idx_incidente_ruta_estado_fecha') = 0,
    'CREATE INDEX idx_incidente_ruta_estado_fecha ON incidente (ruta_id, estado, fecha_reporte)',
    'SELECT 1'
);
PREPARE incidente_idx_stmt FROM @incidente_idx_ddl;
EXECUTE incidente_idx_stmt;
DEALLOCATE PREPARE incidente_idx_stmt;

SET @incidente_idx_ddl = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incidente') > 0
    AND (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'incidente'
           AND INDEX_NAME = 'idx_incidente_estado') = 0,
    'CREATE INDEX idx_incidente_estado ON incidente (estado)',
    'SELECT 1'
);
PREPARE incidente_idx_stmt FROM @incidente_idx_ddl;
EXECUTE incidente_idx_stmt;
DEALLOCATE PREPARE incidente_idx_stmt;

SET @incidente_idx_ddl = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incidente') > 0
    AND (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'incidente'
           AND INDEX_NAME = 'idx_incidente_tipo') = 0,
    'CREATE INDEX idx_incidente_tipo ON incidente (tipo)',
    'SELECT 1'
);
PREPARE incidente_idx_stmt FROM @incidente_idx_ddl;
EXECUTE incidente_idx_stmt;
DEALLOCATE PREPARE incidente_idx_stmt;

SET @incidente_idx_ddl = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'incidente') > 0
    AND (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'incidente'
           AND INDEX_NAME = 'idx_incidente_fecha_reporte') = 0,
    'CREATE INDEX idx_incidente_fecha_reporte ON incidente (fecha_reporte)',
    'SELECT 1'
);
PREPARE incidente_idx_stmt FROM @incidente_idx_ddl;
EXECUTE incidente_idx_stmt;
DEALLOCATE PREPARE incidente_idx_stmt;
