package com.proaula.aula.Service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;

class ProductionMaintenanceLedgerServiceTest {
    @Test
    void migrationLockUsesAndReleasesTheSameDatabaseConnection() throws Exception {
        DataSource dataSource = mock(DataSource.class);
        Connection connection = mock(Connection.class);
        PreparedStatement acquireLock = mock(PreparedStatement.class);
        PreparedStatement releaseLock = mock(PreparedStatement.class);
        Statement migrationStatement = mock(Statement.class);
        ResultSet acquired = mock(ResultSet.class);
        ResultSet released = mock(ResultSet.class);
        when(dataSource.getConnection()).thenReturn(connection);
        when(connection.prepareStatement("SELECT GET_LOCK(?, ?)")).thenReturn(acquireLock);
        when(connection.prepareStatement("SELECT RELEASE_LOCK(?)")).thenReturn(releaseLock);
        when(acquireLock.executeQuery()).thenReturn(acquired);
        when(acquired.next()).thenReturn(true);
        when(acquired.getInt(1)).thenReturn(1);
        when(acquired.wasNull()).thenReturn(false);
        when(releaseLock.executeQuery()).thenReturn(released);
        when(released.next()).thenReturn(true);
        when(released.getInt(1)).thenReturn(1);
        when(released.wasNull()).thenReturn(false);
        when(connection.createStatement()).thenReturn(migrationStatement);

        ProductionMaintenanceLedgerService ledger =
            new ProductionMaintenanceLedgerService(new JdbcTemplate(dataSource));

        String result = ledger.executeWithMigrationLock(lockedConnection -> {
            try (Statement statement = lockedConnection.createStatement()) {
                statement.execute("SELECT 1");
            }
            return "migrated";
        });

        assertThat(result).isEqualTo("migrated");
        verify(acquireLock).setString(1, "proaula_schema_migrations");
        verify(acquireLock).setInt(2, 30);
        verify(releaseLock).setString(1, "proaula_schema_migrations");
        verify(releaseLock).executeQuery();
        verify(migrationStatement).execute("SELECT 1");
    }

    @Test
    void recordsCompletedMigrationsAndRecognizesUnappliedOnes() {
        EmbeddedDatabase database = new EmbeddedDatabaseBuilder()
            .setType(EmbeddedDatabaseType.H2)
            .build();
        try {
            ProductionMaintenanceLedgerService ledger =
                new ProductionMaintenanceLedgerService(new JdbcTemplate(database));

            ledger.initialize();

            assertThat(ledger.isApplied("migration-v1")).isFalse();
            ledger.markApplied("migration-v1");
            assertThat(ledger.isApplied("migration-v1")).isTrue();
            assertThat(ledger.isApplied("migration-v2")).isFalse();
        } finally {
            database.shutdown();
        }
    }
}
