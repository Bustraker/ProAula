package com.proaula.aula.Service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ResourceLoader;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

@Component
@Order(0)
@Profile("prod")
public class ProductionAdminSchemaBootstrapService implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(ProductionAdminSchemaBootstrapService.class);
    private static final String[] PRODUCTION_SCHEMA_MIGRATIONS = {
        "classpath:db/seed/prod-admin-schema-bootstrap.sql",
        "classpath:db/migration/mysql/V20261015_02__normalize_horario_days_column.sql",
        "classpath:db/migration/mysql/V20261016_01__hash_existing_admin_codes.sql",
        "classpath:db/migration/mysql/V20261017_01__admin_registration_approval.sql",
        "classpath:db/migration/mysql/V20261020_01__admin_request_review_and_code_delivery.sql",
        "classpath:db/migration/mysql/V20261021_01__create_user_favorites.sql",
        "classpath:db/migration/mysql/V20261030_01__create_favorite_trips.sql",
        "classpath:db/migration/mysql/V20261101_01__align_favorite_creation_timestamp.sql",
        "classpath:db/migration/mysql/V20261106_01__enhance_notificacion_table.sql",
        "classpath:db/migration/mysql/V20261111_01__create_legal_consent.sql",
        "classpath:db/migration/mysql/V20261112_01__align_user_and_legal_consent.sql",
        "classpath:db/migration/mysql/V20261114_01__create_admin_access_logs.sql",
        "classpath:db/migration/mysql/V20261117_01__make_accessibility_status_optional.sql",
        "classpath:db/migration/mysql/V20261216_01__add_analytics_and_query_indexes.sql",
        "classpath:db/migration/mysql/V20261217_01__add_usuario_token_version.sql"
    };

    private final ResourceLoader resourceLoader;
    private final ProductionMaintenanceLedgerService migrationLedger;

    public ProductionAdminSchemaBootstrapService(
            ResourceLoader resourceLoader,
            ProductionMaintenanceLedgerService migrationLedger) {
        this.resourceLoader = resourceLoader;
        this.migrationLedger = migrationLedger;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!args.containsOption("apply-production-maintenance")) {
            return;
        }

        migrationLedger.executeWithMigrationLock(connection -> {
            migrationLedger.initialize(connection);
            for (String migration : PRODUCTION_SCHEMA_MIGRATIONS) {
                String migrationId = migration.substring(migration.lastIndexOf('/') + 1)
                    .replaceFirst("\\.sql$", "");
                if (migrationLedger.isApplied(connection, migrationId)) {
                    continue;
                }

                ResourceDatabasePopulator populator = new ResourceDatabasePopulator();
                populator.setSqlScriptEncoding(StandardCharsets.UTF_8.name());
                populator.setContinueOnError(false);
                populator.addScript(resourceLoader.getResource(migration));
                populator.populate(connection);
                migrationLedger.markApplied(connection, migrationId);
                log.info("Se aplicó la migración de producción {}.", migrationId);
            }
            return null;
        });
    }
}
