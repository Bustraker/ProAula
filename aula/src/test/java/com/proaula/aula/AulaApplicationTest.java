package com.proaula.aula;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AulaApplicationTest {
    @Test
    void productionMaintenanceCommandIsRecognizedWithoutTreatingNormalLaunchAsMaintenance() {
        assertThat(AulaApplication.isProductionMaintenanceCommand(new String[0])).isFalse();
        assertThat(AulaApplication.isProductionMaintenanceCommand(
            new String[]{"--apply-production-maintenance"})).isTrue();
        assertThat(AulaApplication.isProductionMaintenanceCommand(
            new String[]{"--apply-production-maintenance=true"})).isTrue();
    }
}
