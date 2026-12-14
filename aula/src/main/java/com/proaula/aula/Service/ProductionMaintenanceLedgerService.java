package com.proaula.aula.Service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class ProductionMaintenanceLedgerService {
    private static final String TABLE_NAME = "proaula_schema_migrations";

    private final JdbcTemplate jdbcTemplate;

    public ProductionMaintenanceLedgerService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void initialize() {
        jdbcTemplate.execute("""
            CREATE TABLE IF NOT EXISTS proaula_schema_migrations (
                migration_id VARCHAR(128) NOT NULL PRIMARY KEY,
                applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """);
    }

    public boolean isApplied(String migrationId) {
        Integer count = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM " + TABLE_NAME + " WHERE migration_id = ?",
            Integer.class,
            migrationId);
        return count != null && count > 0;
    }

    public void markApplied(String migrationId) {
        jdbcTemplate.update(
            "INSERT INTO " + TABLE_NAME + " (migration_id) VALUES (?)",
            migrationId);
    }
}
