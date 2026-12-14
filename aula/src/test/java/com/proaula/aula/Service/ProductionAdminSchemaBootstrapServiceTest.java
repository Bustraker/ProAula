package com.proaula.aula.Service;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.core.io.ResourceLoader;

class ProductionAdminSchemaBootstrapServiceTest {
    @Test
    void normalProductionStartupDoesNotApplySchemaMigrations() {
        DataSource dataSource = mock(DataSource.class);
        ResourceLoader resourceLoader = mock(ResourceLoader.class);
        ProductionMaintenanceLedgerService migrationLedger =
            mock(ProductionMaintenanceLedgerService.class);
        ProductionAdminSchemaBootstrapService service = new ProductionAdminSchemaBootstrapService(
            dataSource,
            resourceLoader,
            migrationLedger);

        service.run(new DefaultApplicationArguments(new String[0]));

        verifyNoInteractions(dataSource, resourceLoader, migrationLedger);
    }
}
