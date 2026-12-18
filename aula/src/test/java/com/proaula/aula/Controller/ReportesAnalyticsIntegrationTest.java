package com.proaula.aula.Controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Entity.Ruta;
import com.proaula.aula.LegalConsentTestSupport;
import com.proaula.aula.Repository.BusRepository;
import com.proaula.aula.Repository.IncidenteRepository;
import com.proaula.aula.Repository.RutaRepository;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.Service.LegalConsentService;
import com.proaula.aula.Service.ReportesAnalyticsService;
import com.proaula.aula.dto.ReportesAnalyticsResponse;
import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("validation")
class ReportesAnalyticsIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private LegalConsentService legalConsentService;

    @Autowired
    private ReportesAnalyticsService reportesAnalyticsService;

    @Autowired
    private BusRepository busRepository;

    @Autowired
    private RutaRepository rutaRepository;

    @Autowired
    private IncidenteRepository incidenteRepository;

    @BeforeEach
    void consentedTestUsersExist() {
        LegalConsentTestSupport.ensureConsentedUser(
                usuarioRepository, legalConsentService, "admin", "ROLE_ADMIN");
        LegalConsentTestSupport.ensureConsentedUser(
                usuarioRepository, legalConsentService, "user", "ROLE_USER");
    }

    @Test
    void indicatorsEndpointReturnsCurrentAggregatesWithoutCaching() throws Exception {
        mockMvc.perform(get("/api/admin/reportes/indicadores")
                        .with(SecurityMockMvcRequestPostProcessors.user("admin").roles("ADMIN"))
                        .sessionAttr("rolUsuario", "ADMIN"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL,
                        containsString("no-store")))
                .andExpect(jsonPath("$.actividadMensual", hasSize(12)))
                .andExpect(jsonPath("$.flotaPorEstado").isMap())
                .andExpect(jsonPath("$.flotaPorOcupacion").isMap())
                .andExpect(jsonPath("$.rutasPorEstado").isMap())
                .andExpect(jsonPath("$.incidentesPorTipo").isArray())
                .andExpect(jsonPath("$.prioridadCoberturaBarrios").isMap())
                .andExpect(jsonPath("$.prioridadCoberturaBarrios.nombreModelo")
                        .value("Prioridad potencial de revisión de cobertura"))
                .andExpect(jsonPath("$.prioridadCoberturaBarrios.versionModelo").value("1.0"))
                .andExpect(jsonPath("$.prioridadCoberturaBarrios.barriosPrioritarios").isArray())
                .andExpect(jsonPath("$.datosSinteticosConfigurados").value(false));
    }

    @Test
    void reportsPageIncludesAnalyticsDashboard() throws Exception {
        mockMvc.perform(get("/reportes")
                        .with(SecurityMockMvcRequestPostProcessors.user("admin").roles("ADMIN"))
                        .sessionAttr("rolUsuario", "ADMIN"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("id=\"chartActivity\"")))
                .andExpect(content().string(containsString("id=\"coveragePriorityChart\"")))
                .andExpect(content().string(containsString("Barrios para revisar cobertura")))
                .andExpect(content().string(containsString("id=\"coverageSearch\"")))
                .andExpect(content().string(containsString("id=\"coveragePriorityFilter\"")))
                .andExpect(content().string(containsString("id=\"coverageToggleAll\"")))
                .andExpect(content().string(containsString("id=\"exportCoverageCsv\"")))
                .andExpect(content().string(containsString("reports-dashboard.js")))
                .andExpect(content().string(containsString("Rutas con más viajes registrados")));
    }

    @Test
    void groupedIndicatorsMatchRepositoryTotals() {
        ReportesAnalyticsResponse indicators = reportesAnalyticsService.obtenerIndicadores();

        assertThat(indicators.totalBuses()).isEqualTo(busRepository.count());
        assertThat(indicators.totalRutas()).isEqualTo(rutaRepository.count());
        assertThat(indicators.rutasActivas()).isEqualTo(rutaRepository.countByEstado(Ruta.Estado.ACTIVA));
        assertThat(indicators.rutasVerificadas()).isEqualTo(rutaRepository.countByVerificadaTrue());
        assertThat(indicators.totalIncidentes()).isEqualTo(incidenteRepository.count());
        assertThat(indicators.incidentesPorAtender()).isEqualTo(
            incidenteRepository.countByEstadoIgnoreCase("PENDIENTE")
                + incidenteRepository.countByEstadoIgnoreCase("EN_ATENCION"));

        long fleetFromBreakdown = indicators.flotaPorEstado().values().stream()
            .mapToLong(Long::longValue).sum();
        assertThat(fleetFromBreakdown).isEqualTo(indicators.totalBuses());

        long occupancyFromBreakdown = indicators.flotaPorOcupacion().values().stream()
            .mapToLong(Long::longValue).sum();
        assertThat(occupancyFromBreakdown).isEqualTo(indicators.totalBuses());
        assertThat(indicators.flotaPorEstado()).containsKeys("Activos", "En mantenimiento", "Fuera de servicio");
        assertThat(indicators.rutasPorEstado()).containsKeys("Activas", "Inactivas", "Suspendidas", "Verificadas");
    }

    @Test
    @WithMockUser(roles = "USER")
    void indicatorsEndpointRemainsRestrictedToAdministrators() throws Exception {
        mockMvc.perform(get("/api/admin/reportes/indicadores"))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminPagesShareUnifiedNavigationAndCrimsonTheme() throws Exception {
        String[] adminRoutes = {
            "/index_2",
            "/reportes",
            "/incidentes/panel",
            "/gestionar-usuarios",
            "/rutas/admin",
            "/registro-buses",
            "/actualizarbuses",
            "/eliminarbuses",
            "/mensajes_contacto",
            "/admin/coordenadas-paradas"
        };

        for (String route : adminRoutes) {
            mockMvc.perform(get(route)
                            .with(SecurityMockMvcRequestPostProcessors.user("admin").roles("ADMIN"))
                            .sessionAttr("rolUsuario", "ADMIN"))
                    .andExpect(status().isOk())
                    .andExpect(content().string(containsString("admin-sidebar__brand-pill")))
                    .andExpect(content().string(containsString("data-accessibility-scope=\"admin\"")))
                    .andExpect(content().string(containsString("#211216")))
                    .andExpect(content().string(containsString("admin-nav-unified-20261216-1")))
                    .andExpect(content().string(containsString("admin-workspace.js")));
        }
    }
}
