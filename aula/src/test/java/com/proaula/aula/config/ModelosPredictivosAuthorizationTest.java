package com.proaula.aula.config;

import com.proaula.aula.LegalConsentTestSupport;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.Service.LegalConsentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("validation")
class ModelosPredictivosAuthorizationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private LegalConsentService legalConsentService;

    @BeforeEach
    void consentedTestUserExists() {
        LegalConsentTestSupport.ensureConsentedUser(
            usuarioRepository, legalConsentService, "prediction-user", "ROLE_USER");
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "/api/modelos/retrasos/riesgo",
        "/api/modelos/rutas/recomendar",
        "/api/modelos/destinos/sugerir"
    })
    void requiresAuthenticationForEveryPredictionEndpoint(String endpoint) throws Exception {
        mockMvc.perform(post(endpoint)
                .with(csrf())
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", containsString("/inicio-de-sesion-mejorado")));
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "/api/modelos/retrasos/riesgo",
        "/api/modelos/rutas/recomendar",
        "/api/modelos/destinos/sugerir"
    })
    void authenticatedUsersCanReachEveryPredictionEndpoint(String endpoint) throws Exception {
        mockMvc.perform(post(endpoint)
                .with(csrf())
                .with(SecurityMockMvcRequestPostProcessors.user("prediction-user").roles("USER"))
                .contentType("application/json")
                .content("{}"))
            .andExpect(status().isBadRequest());
    }
}
