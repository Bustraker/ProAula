package com.proaula.aula.Service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;

class ProductionMaintenanceLedgerServiceTest {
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
