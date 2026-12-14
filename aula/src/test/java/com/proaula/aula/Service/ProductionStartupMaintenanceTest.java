package com.proaula.aula.Service;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import com.proaula.aula.Repository.BarrioRepository;
import com.proaula.aula.Repository.BusRepository;
import com.proaula.aula.Repository.RolRepository;
import com.proaula.aula.Repository.UsuarioRepository;
import org.junit.jupiter.api.Test;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.mock.env.MockEnvironment;

class ProductionStartupMaintenanceTest {
    @Test
    void normalProductionStartupDoesNotRunDataSeedersOrRoleSynchronization() {
        BarrioService barrioService = mock(BarrioService.class);
        AdminCodeService adminCodeService = mock(AdminCodeService.class);
        UsuarioRepository usuarioRepository = mock(UsuarioRepository.class);
        UsuarioService usuarioService = mock(UsuarioService.class);
        BusRepository busRepository = mock(BusRepository.class);
        RolRepository rolRepository = mock(RolRepository.class);
        ProductionMaintenanceLedgerService migrationLedger =
            mock(ProductionMaintenanceLedgerService.class);
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");

        DataSeederService dataSeederService = new DataSeederService(
            mock(BarrioRepository.class),
            busRepository,
            barrioService,
            adminCodeService,
            usuarioRepository,
            usuarioService,
            environment,
            migrationLedger);
        RolUsuarioSynchronizer roleSynchronizer = new RolUsuarioSynchronizer(
            usuarioRepository,
            rolRepository,
            environment,
            migrationLedger);

        dataSeederService.run();
        roleSynchronizer.run(new DefaultApplicationArguments(new String[0]));

        verifyNoInteractions(
            barrioService,
            adminCodeService,
            usuarioRepository,
            usuarioService,
            busRepository,
            rolRepository,
            migrationLedger);
    }
}
