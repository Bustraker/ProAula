package com.proaula.aula.Service;

import com.proaula.aula.Repository.RutaRepository;
import com.proaula.aula.Repository.BarrioRepository;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class TpcRouteReferenceSeederProfileTest {

    @Test
    void registersOnlyForLocalAndNeverWhenProductionIsActive() {
        assertThat(seederRegisteredFor("local")).isTrue();
        assertThat(seederRegisteredFor("validation")).isTrue();
        assertThat(seederRegisteredFor("prod")).isFalse();
        assertThat(seederRegisteredFor("local", "prod")).isFalse();
    }

    private boolean seederRegisteredFor(String... profiles) {
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.getEnvironment().setActiveProfiles(profiles);
            context.registerBean(RutaRepository.class, () -> mock(RutaRepository.class));
            context.registerBean(BarrioRepository.class, () -> mock(BarrioRepository.class));
            context.register(BarrioService.class);
            context.register(TpcRouteReferenceSeederService.class);
            context.refresh();
            return context.getBeansOfType(TpcRouteReferenceSeederService.class).size() == 1;
        }
    }
}
