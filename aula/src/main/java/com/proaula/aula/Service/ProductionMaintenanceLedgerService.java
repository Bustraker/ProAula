package com.proaula.aula.Service;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Service;

@Service
public class ProductionMaintenanceLedgerService {
    private static final String TABLE_NAME = "proaula_schema_migrations";
    private static final String MIGRATION_LOCK_NAME = "proaula_schema_migrations";
    private static final int MIGRATION_LOCK_TIMEOUT_SECONDS = 30;
    private static final String CREATE_TABLE_SQL = """
        CREATE TABLE IF NOT EXISTS proaula_schema_migrations (
            migration_id VARCHAR(128) NOT NULL PRIMARY KEY,
            applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """;

    private final JdbcTemplate jdbcTemplate;

    public ProductionMaintenanceLedgerService(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void initialize() {
        jdbcTemplate.execute(CREATE_TABLE_SQL);
    }

    public void initialize(Connection connection) throws SQLException {
        try (Statement statement = connection.createStatement()) {
            statement.execute(CREATE_TABLE_SQL);
        }
    }

    public boolean isApplied(String migrationId) {
        Integer count = jdbcTemplate.queryForObject(
            "SELECT COUNT(*) FROM " + TABLE_NAME + " WHERE migration_id = ?",
            Integer.class,
            migrationId);
        return count != null && count > 0;
    }

    public boolean isApplied(Connection connection, String migrationId) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(
                "SELECT COUNT(*) FROM " + TABLE_NAME + " WHERE migration_id = ?")) {
            statement.setString(1, migrationId);
            try (ResultSet resultSet = statement.executeQuery()) {
                return resultSet.next() && resultSet.getInt(1) > 0;
            }
        }
    }

    public void markApplied(String migrationId) {
        jdbcTemplate.update(
            "INSERT INTO " + TABLE_NAME + " (migration_id) VALUES (?)",
            migrationId);
    }

    public void markApplied(Connection connection, String migrationId) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(
                "INSERT INTO " + TABLE_NAME + " (migration_id) VALUES (?)")) {
            statement.setString(1, migrationId);
            statement.executeUpdate();
        }
    }

    public <T> T executeWithMigrationLock(ConnectionCallback<T> action) {
        return jdbcTemplate.execute((ConnectionCallback<T>) connection -> {
            try (MigrationLock ignored = acquireMigrationLock(connection)) {
                return action.doInConnection(connection);
            }
        });
    }

    private MigrationLock acquireMigrationLock(Connection connection) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement("SELECT GET_LOCK(?, ?)")) {
            statement.setString(1, MIGRATION_LOCK_NAME);
            statement.setInt(2, MIGRATION_LOCK_TIMEOUT_SECONDS);
            try (ResultSet resultSet = statement.executeQuery()) {
                if (!resultSet.next() || resultSet.getInt(1) != 1 || resultSet.wasNull()) {
                    throw new SQLException("Could not acquire the production migration lock.");
                }
            }
        }
        return new MigrationLock(connection);
    }

    private static final class MigrationLock implements AutoCloseable {
        private final Connection connection;

        private MigrationLock(Connection connection) {
            this.connection = connection;
        }

        @Override
        public void close() throws SQLException {
            try (PreparedStatement statement = connection.prepareStatement("SELECT RELEASE_LOCK(?)")) {
                statement.setString(1, MIGRATION_LOCK_NAME);
                try (ResultSet resultSet = statement.executeQuery()) {
                    if (!resultSet.next() || resultSet.getInt(1) != 1 || resultSet.wasNull()) {
                        throw new SQLException("Could not release the production migration lock.");
                    }
                }
            }
        }
    }
}
