package com.proaula.aula.Service;

import com.proaula.aula.Barrios.Localidades;
import com.proaula.aula.Entity.Barrio;
import com.proaula.aula.Entity.Usuario;
import com.proaula.aula.Repository.BarrioRepository;
import com.proaula.aula.Repository.BusRepository;
import com.proaula.aula.Repository.UsuarioRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.ApplicationArguments;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;
import java.util.Arrays;
import java.util.stream.Collectors;

@Service
@Order(1)
public class DataSeederService implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(DataSeederService.class);

    private final BarrioRepository barrioRepository;
    private final BusRepository busRepository;
    private final BarrioService barrioService;
    private final AdminCodeService adminCodeService;
    private final UsuarioRepository usuarioRepository;
    private final UsuarioService usuarioService;
    private final Environment environment;
    private final ProductionMaintenanceLedgerService migrationLedger;

    @Value("${app.bootstrap-admin.enabled:false}")
    private boolean bootstrapAdminEnabled;

    @Value("${app.bootstrap-admin.username:}")
    private String bootstrapAdminUsername;

    @Value("${app.bootstrap-admin.email:}")
    private String bootstrapAdminEmail;

    @Value("${app.bootstrap-admin.password:}")
    private String bootstrapAdminPassword;

    @Value("${app.admin.approver-email:}")
    private String adminApproverEmail;

    public DataSeederService(BarrioRepository barrioRepository,
                             BusRepository busRepository,
                             BarrioService barrioService,
                             AdminCodeService adminCodeService,
                             UsuarioRepository usuarioRepository,
                             UsuarioService usuarioService,
                             Environment environment,
                             ProductionMaintenanceLedgerService migrationLedger) {
        this.barrioRepository = barrioRepository;
        this.busRepository = busRepository;
        this.barrioService = barrioService;
        this.adminCodeService = adminCodeService;
        this.usuarioRepository = usuarioRepository;
        this.usuarioService = usuarioService;
        this.environment = environment;
        this.migrationLedger = migrationLedger;
    }

    @Override
    @Transactional
    public void run(String... args) {
        boolean production = environment.acceptsProfiles(Profiles.of("prod"));
        boolean maintenanceCommand = Arrays.asList(args).contains("--apply-production-maintenance");
        if (production && maintenanceCommand) {
            runProductionDataMaintenanceOnce();
            bootstrapAdminIfConfigured();
            return;
        }
        if (production) {
            bootstrapAdminIfConfigured();
            return;
        }

        adminCodeService.migrateLegacyAdminCodes();
        seedBarrios();
        int conductoresAnonimizados = busRepository.anonimizarConductores();
        if (conductoresAnonimizados > 0) {
            log.info("Se anonimizaron los datos de conductor de {} buses.", conductoresAnonimizados);
        }
        int usuariosConductoresAnonimizados = usuarioRepository.anonimizarUsuariosConductores();
        if (usuariosConductoresAnonimizados > 0) {
            log.info("Se anonimizaron los nombres de {} cuentas de conductor.", usuariosConductoresAnonimizados);
        }
        bootstrapAdminIfConfigured();
    }

    private void runProductionDataMaintenanceOnce() {
        String migrationId = "production-data-maintenance-v1";
        if (migrationLedger.isApplied(migrationId)) {
            return;
        }

        adminCodeService.migrateLegacyAdminCodes();
        seedBarrios();
        int conductoresAnonimizados = busRepository.anonimizarConductores();
        if (conductoresAnonimizados > 0) {
            log.info("Se anonimizaron los datos de conductor de {} buses.", conductoresAnonimizados);
        }
        int usuariosConductoresAnonimizados = usuarioRepository.anonimizarUsuariosConductores();
        if (usuariosConductoresAnonimizados > 0) {
            log.info("Se anonimizaron los nombres de {} cuentas de conductor.", usuariosConductoresAnonimizados);
        }
        migrationLedger.markApplied(migrationId);
    }

    private void seedBarrios() {
        barrioService.inicializarBarrios();
        log.info("Barrios catastrales oficiales sincronizados desde cartografía.");
    }

    private void bootstrapAdminIfConfigured() {
        if (!bootstrapAdminEnabled) {
            return;
        }
        if (isBlank(bootstrapAdminUsername) || isBlank(bootstrapAdminEmail)
                || !PasswordPolicy.isValidNewPassword(bootstrapAdminPassword) || isBlank(adminApproverEmail)) {
            throw new IllegalStateException(
                "El aprovisionamiento requiere usuario, correo aprobador y contraseña segura (12 a 72 bytes UTF-8)");
        }
        if (!bootstrapAdminEmail.trim().equalsIgnoreCase(adminApproverEmail.trim())) {
            throw new IllegalStateException(
                "El correo del administrador inicial debe coincidir con ADMIN_APPROVER_EMAIL.");
        }

        String username = bootstrapAdminUsername.trim();
        if (usuarioRepository.existsByUsernameIgnoreCase(username)) {
            if (!usuarioService.isAdminUser(username)) {
                throw new IllegalStateException(
                    "El usuario configurado para el aprovisionamiento existe y no tiene rol de administrador");
            }
            Usuario existingAdmin = usuarioRepository.findByUsername(username);
            if (existingAdmin == null || existingAdmin.getEmail() == null
                    || !existingAdmin.getEmail().equalsIgnoreCase(adminApproverEmail.trim())) {
                throw new IllegalStateException(
                    "El administrador configurado no coincide con ADMIN_APPROVER_EMAIL.");
            }
            log.info("El administrador configurado ya existe; no se realizaron cambios.");
            return;
        }

        Usuario admin = new Usuario();
        admin.setUsername(username);
        admin.setEmail(bootstrapAdminEmail.trim());
        admin.setPassword(bootstrapAdminPassword);
        admin.setNombres("Administrador");
        admin.setApellidos("Sistema");
        admin.setProvider("LOCAL");
        admin.setRole("ROLE_ADMIN");
        usuarioService.register(admin);
        log.info("Se aprovisionó el administrador inicial configurado.");
    }

    private String normalizeName(String name) {
        return Normalizer.normalize(name.trim(), Normalizer.Form.NFD)
            .replaceAll("\\p{M}", "")
            .replace("ñ", "n")
            .replaceAll("[^\\p{L}\\p{N}]+", " ")
            .replaceAll("\\s+", " ")
            .trim()
            .toLowerCase(Locale.ROOT);
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
