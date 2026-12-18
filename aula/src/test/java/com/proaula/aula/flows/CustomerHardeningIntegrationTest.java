package com.proaula.aula.flows;

import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Entity.Usuario;
import com.proaula.aula.LegalConsentTestSupport;
import com.proaula.aula.Repository.BusRepository;
import com.proaula.aula.Repository.ContactoMensajeRepository;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.Service.LegalConsentService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.flash;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("validation")
class CustomerHardeningIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ContactoMensajeRepository contactoMensajeRepository;

    @Autowired
    private BusRepository busRepository;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private LegalConsentService legalConsentService;

    @Autowired
    private BCryptPasswordEncoder passwordEncoder;

    private String adminUsername;
    private String userUsername;
    private Usuario admin;
    private Usuario targetUser;

    @BeforeEach
    void setUp() {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        adminUsername = "hard_adm_" + suffix;
        userUsername = "hard_usr_" + suffix;
        admin = LegalConsentTestSupport.ensureConsentedUser(
            usuarioRepository, legalConsentService, adminUsername, "ROLE_ADMIN");
        targetUser = LegalConsentTestSupport.ensureConsentedUser(
            usuarioRepository, legalConsentService, userUsername, "ROLE_USER");
    }

    @Test
    void invalidContactSubmissionsReturn400WithFeedbackInsteadOf500() throws Exception {
        long countBefore = contactoMensajeRepository.count();

        mockMvc.perform(post("/contacto_public")
                .with(csrf())
                .param("nombre", "")
                .param("apellido", "Tester")
                .param("email", "not-an-email")
                .param("telefono", "3005550101")
                .param("mensaje", "Hola"))
            .andExpect(status().isBadRequest())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("contact-feedback--error")));

        mockMvc.perform(post("/contacto_usuario")
                .with(user(userUsername).roles("USER"))
                .with(csrf())
                .param("nombre", "Carlos")
                .param("apellido", "Tester")
                .param("email", "bad-email")
                .param("telefono", "3005550101")
                .param("mensaje", "Detalle"))
            .andExpect(status().isBadRequest())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("contact-feedback--error")));

        assertThat(contactoMensajeRepository.count()).isEqualTo(countBefore);
    }

    @Test
    void invalidRouteAccessibilityFilterRenders400ErrorPage() throws Exception {
        mockMvc.perform(get("/rutas").param("accesibilidad", "invalida"))
            .andExpect(status().isBadRequest())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Error 400")));
    }

    @Test
    void duplicateBusPlateReturns409ConflictInsteadOf500() throws Exception {
        String plate = "TST-" + UUID.randomUUID().toString().substring(0, 5).toUpperCase();
        Bus existing = new Bus();
        existing.setPlaca(plate);
        existing.setModelo("Mercedes O500");
        busRepository.saveAndFlush(existing);

        mockMvc.perform(post("/api/buses")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"placa\":\"" + plate.toLowerCase() + "\",\"modelo\":\"Otro modelo\"}"))
            .andExpect(status().isConflict())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("CONFLICT")));
    }

    @Test
    void fleetFormFlowsHandleMissingValidationDuplicatesAndDeletesCleanly() throws Exception {
        String plateA = "FL1-" + UUID.randomUUID().toString().substring(0, 5).toUpperCase();
        String plateB = "FL2-" + UUID.randomUUID().toString().substring(0, 5).toUpperCase();

        mockMvc.perform(post("/registro-buses")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("placa", "")
                .param("modelo", ""))
            .andExpect(status().isBadRequest())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Revisa la placa y el modelo ingresados.")));

        mockMvc.perform(post("/registro-buses")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("placa", plateA)
                .param("modelo", "Volvo B270")
                .param("accesibleMovilidadReducida", "true"))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/index_2"))
            .andExpect(flash().attributeExists("mensaje"));

        mockMvc.perform(post("/registro-buses")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("placa", plateB)
                .param("modelo", "Scania K310"))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/index_2"));

        mockMvc.perform(post("/registro-buses")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("placa", plateA.toLowerCase())
                .param("modelo", "Duplicado"))
            .andExpect(status().isConflict())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Ya existe un bus registrado con esa placa.")));

        Long busBId = busRepository.findAll().stream()
            .filter(bus -> plateB.equals(bus.getPlaca()))
            .findFirst()
            .orElseThrow()
            .getId();

        mockMvc.perform(get("/actualizar-bus/9999999")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/actualizarbuses"))
            .andExpect(flash().attributeExists("error"));

        mockMvc.perform(post("/actualizar-bus/{id}", busBId)
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("placa", plateA)
                .param("modelo", "Scania K310"))
            .andExpect(status().isConflict())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Ya existe otro bus registrado con esa placa.")));

        mockMvc.perform(post("/eliminar-buses")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf()))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/eliminarbuses"))
            .andExpect(flash().attributeExists("error"));

        mockMvc.perform(post("/eliminar-buses")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("busId", busBId.toString()))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/index_2"))
            .andExpect(flash().attributeExists("mensaje"));
        assertThat(busRepository.findById(busBId)).isEmpty();
    }

    @Test
    void routeAdminPagesHandleInvalidInputsAndMissingRouteSafely() throws Exception {
        mockMvc.perform(post("/rutas")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("nombre", "   ")
                .param("barriosOrdenadosTexto", "Centro, Manga"))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/rutas/admin?error=datos"));

        mockMvc.perform(get("/rutas/admin")
                .param("error", "datos")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Revisa el nombre y los campos de la ruta antes de guardarla.")));

        mockMvc.perform(get("/editar-ruta/9999999")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("No se encontró la ruta solicitada")));

        mockMvc.perform(get("/editar-ruta")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("No se encontró la ruta solicitada"))));

        mockMvc.perform(post("/eliminar-ruta/9999999")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf()))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/rutas/admin?error=inexistente"));
    }

    @Test
    void profileValidationSurfacesActionableReasonsAndAllowsValidUpdate() throws Exception {
        mockMvc.perform(post("/perfil/actualizar")
                .with(user(userUsername).roles("USER"))
                .with(csrf())
                .param("nombres", "Usuario")
                .param("apellidos", "Prueba")
                .param("email", "correo-invalido"))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/perfil"))
            .andExpect(flash().attribute("error", "Ingresa un correo electrónico válido."));

        mockMvc.perform(post("/perfil/actualizar")
                .with(user(userUsername).roles("USER"))
                .with(csrf())
                .param("nombres", "Usuario")
                .param("apellidos", "Prueba")
                .param("email", admin.getEmail()))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/perfil"))
            .andExpect(flash().attribute("error", "El correo electrónico ya está registrado"));

        String updatedEmail = "actualizado-" + UUID.randomUUID().toString().substring(0, 6) + "@example.test";
        mockMvc.perform(post("/perfil/actualizar")
                .with(user(userUsername).roles("USER"))
                .with(csrf())
                .param("nombres", "Nombre Actualizado")
                .param("apellidos", "Apellido Actualizado")
                .param("email", updatedEmail))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/perfil"))
            .andExpect(flash().attributeExists("success"));

        Usuario reloaded = usuarioRepository.findByUsername(userUsername);
        assertThat(reloaded.getNombres()).isEqualTo("Nombre Actualizado");
        assertThat(reloaded.getEmail()).isEqualTo(updatedEmail);
    }

    @Test
    void adminDashboardAndMessageInboxHandleQueriesAndMissingDeleteCleanly() throws Exception {
        mockMvc.perform(get("/index_2")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Panel de administración")));

        mockMvc.perform(post("/eliminar_mensaje/9999999")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf()))
            .andExpect(status().is3xxRedirection())
            .andExpect(redirectedUrl("/mensajes_contacto"))
            .andExpect(flash().attributeExists("error"));
    }

    @Test
    void weakPasswordUpdateRollsBackProfileChangesAtomicallyAndSelfDeleteIsBlocked() throws Exception {
        String originalEmail = targetUser.getEmail();

        mockMvc.perform(post("/actualizar-usuario")
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("id", targetUser.getId().toString())
                .param("nombres", "Modificado")
                .param("apellidos", "Temporal")
                .param("email", "nuevo-" + UUID.randomUUID().toString().substring(0, 6) + "@example.test")
                .param("newPassword", "123"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/editar-usuario/" + targetUser.getId()))
            .andExpect(flash().attributeExists("error"));

        Usuario reloaded = usuarioRepository.findById(targetUser.getId()).orElseThrow();
        assertThat(reloaded.getEmail()).isEqualTo(originalEmail);
        assertThat(passwordEncoder.matches("123", reloaded.getPassword())).isFalse();

        mockMvc.perform(post("/eliminar-usuario/{id}", admin.getId())
                .with(user(adminUsername).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf()))
            .andExpect(status().is3xxRedirection())
            .andExpect(flash().attributeExists("error"));
        assertThat(usuarioRepository.findById(admin.getId())).isPresent();
    }

    @Test
    void tarifasPageRendersSuccessfullyForAuthenticatedUser() throws Exception {
        mockMvc.perform(get("/tarifas").with(user(userUsername).roles("USER")))
            .andExpect(status().isOk())
            .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"))
            .andExpect(header().string("Permissions-Policy", "geolocation=(self), camera=(), microphone=()"))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("/css/accessibility.css")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Tarifas y horarios")));
    }

    @Test
    void staticApiAndServiceWorkerResponsesSkipHtmlInjectionAndStayBounded() throws Exception {
        mockMvc.perform(get("/api/rutas"))
            .andExpect(status().isOk())
            .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("/css/accessibility.css"))));

        mockMvc.perform(get("/firebase-messaging-sw.js"))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("/^\\/(?!\\/)/")))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("/css/accessibility.css"))));

        mockMvc.perform(post("/api/barrios/coordenadas")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("[]"))
            .andExpect(status().isOk())
            .andExpect(content().json("{}"));

        StringBuilder hugePayload = new StringBuilder("[");
        for (int i = 0; i < 501; i++) {
            if (i > 0) hugePayload.append(',');
            hugePayload.append("\"Barrio").append(i).append('\"');
        }
        hugePayload.append(']');

        mockMvc.perform(post("/api/barrios/coordenadas")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(hugePayload.toString()))
            .andExpect(status().isBadRequest());
    }
}
