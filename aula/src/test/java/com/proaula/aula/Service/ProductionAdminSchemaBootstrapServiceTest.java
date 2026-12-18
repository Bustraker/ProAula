package com.proaula.aula.Service;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.core.io.ResourceLoader;

class ProductionAdminSchemaBootstrapServiceTest {
    @Test
    void normalProductionStartupDoesNotApplySchemaMigrations() {
        ResourceLoader resourceLoader = mock(ResourceLoader.class);
        ProductionMaintenanceLedgerService migrationLedger =
            mock(ProductionMaintenanceLedgerService.class);
        ProductionAdminSchemaBootstrapService service = new ProductionAdminSchemaBootstrapService(
            resourceLoader,
            migrationLedger);

        service.run(new DefaultApplicationArguments(new String[0]));

        verifyNoInteractions(resourceLoader, migrationLedger);
    }

    @Test
    void analyticsIndexMigrationScriptIsReadableAndIdempotent() throws Exception {
        org.springframework.core.io.ClassPathResource migration =
            new org.springframework.core.io.ClassPathResource(
                "db/migration/mysql/V20261216_01__add_analytics_and_query_indexes.sql");
        org.assertj.core.api.Assertions.assertThat(migration.exists()).isTrue();
        String sql = new String(
            migration.getInputStream().readAllBytes(),
            java.nio.charset.StandardCharsets.UTF_8);
        org.assertj.core.api.Assertions.assertThat(sql).contains(
            "idx_incidente_ruta_estado_fecha",
            "idx_incidente_estado",
            "idx_incidente_tipo",
            "idx_incidente_fecha_reporte",
            "INFORMATION_SCHEMA.STATISTICS"
        );
    }

    @Test
    void tokenVersionMigrationScriptIsReadableAndIdempotent() throws Exception {
        org.springframework.core.io.ClassPathResource migration =
            new org.springframework.core.io.ClassPathResource(
                "db/migration/mysql/V20261217_01__add_usuario_token_version.sql");
        org.assertj.core.api.Assertions.assertThat(migration.exists()).isTrue();
        String sql = new String(
            migration.getInputStream().readAllBytes(),
            java.nio.charset.StandardCharsets.UTF_8);
        org.assertj.core.api.Assertions.assertThat(sql).contains(
            "token_version",
            "INFORMATION_SCHEMA.COLUMNS"
        );
    }
}
