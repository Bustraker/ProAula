package com.proaula.aula.flows;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Entity.Parada;
import com.proaula.aula.Entity.Ruta;
import com.proaula.aula.Entity.Usuario;
import com.proaula.aula.LegalConsentTestSupport;
import com.proaula.aula.Repository.BusRepository;
import com.proaula.aula.Repository.ParadaRepository;
import com.proaula.aula.Repository.RutaRepository;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.Service.LegalConsentService;
import com.proaula.aula.Service.UsuarioService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("validation")
@TestPropertySource(properties = "app.admin.approver-email=approver-sec@example.test")
class SecurityHardeningIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private UsuarioService usuarioService;

    @Autowired
    private LegalConsentService legalConsentService;

    @Autowired
    private BusRepository busRepository;

    @Autowired
    private RutaRepository rutaRepository;

    @Autowired
    private ParadaRepository paradaRepository;

    @Test
    void jwtIsRevokedOnPasswordChangeLogoutAndLegalRevocation() throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        Usuario usuario = new Usuario();
        usuario.setUsername("jwt" + suffix);
        usuario.setEmail("jwt-" + suffix + "@example.test");
        usuario.setPassword("InitialSecret-26!");
        usuario.setNombres("Jwt");
        usuario.setApellidos("User");
        usuario.setRole("ROLE_USER");
        usuario.setProvider("LOCAL");
        usuario = usuarioService.register(usuario);
        LegalConsentTestSupport.recordConsent(usuario, legalConsentService);

        String token1 = loginForJwt(usuario.getUsername(), "InitialSecret-26!", "198.51.100.10");

        mockMvc.perform(get("/api/buses/todos")
                .header("Authorization", "Bearer " + token1))
            .andExpect(status().isOk());

        mockMvc.perform(post("/perfil/cambiar-password")
                .with(user(usuario.getUsername()).roles("USER"))
                .with(csrf())
                .with(req -> { req.setRemoteAddr("198.51.100.11"); return req; })
                .param("passwordActual", "InitialSecret-26!")
                .param("passwordNuevo", "RotatedSecret-26!")
                .param("passwordConfirmar", "RotatedSecret-26!"))
            .andExpect(status().is3xxRedirection());

        mockMvc.perform(get("/api/buses/todos")
                .header("Authorization", "Bearer " + token1))
            .andExpect(status().is3xxRedirection());

        String token2 = loginForJwt(usuario.getUsername(), "RotatedSecret-26!", "198.51.100.12");
        mockMvc.perform(get("/api/buses/todos")
                .header("Authorization", "Bearer " + token2))
            .andExpect(status().isOk());

        mockMvc.perform(post("/logout")
                .header("Authorization", "Bearer " + token2)
                .with(csrf()))
            .andExpect(status().is3xxRedirection());

        mockMvc.perform(get("/api/buses/todos")
                .header("Authorization", "Bearer " + token2))
            .andExpect(status().is3xxRedirection());

        String token3 = loginForJwt(usuario.getUsername(), "RotatedSecret-26!", "198.51.100.13");
        mockMvc.perform(post("/legal/revocar")
                .with(user(usuario.getUsername()).roles("USER"))
                .with(csrf()))
            .andExpect(status().is3xxRedirection());

        mockMvc.perform(get("/api/buses/todos")
                .header("Authorization", "Bearer " + token3))
            .andExpect(status().is3xxRedirection());
    }

    @Test
    void nonApproverAdminCannotViewModifyOrImpersonateConfiguredApprover() throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 6);
        Usuario approver = ensureAdmin("apprv" + suffix, "approver-sec@example.test");
        Usuario otherAdmin = ensureAdmin("adm" + suffix, "other-admin-" + suffix + "@example.test");
        Usuario regularUser = LegalConsentTestSupport.ensureConsentedUser(
            usuarioRepository, legalConsentService, "reg" + suffix, "ROLE_USER");

        mockMvc.perform(get("/editar-usuario/{id}", approver.getId())
                .with(user(otherAdmin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/actualizar-usuario")
                .with(user(otherAdmin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("id", String.valueOf(approver.getId()))
                .param("nombres", "Hijacked")
                .param("apellidos", "Account")
                .param("email", "hijacked-" + suffix + "@example.test")
                .param("newPassword", "AttackerPassword-26!"))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/eliminar-usuario/{id}", approver.getId())
                .with(user(otherAdmin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf()))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/actualizar-usuario")
                .with(user(otherAdmin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("id", String.valueOf(regularUser.getId()))
                .param("nombres", "Regular")
                .param("apellidos", "User")
                .param("email", "approver-sec@example.test"))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/perfil/actualizar")
                .with(user(regularUser.getUsername()).roles("USER"))
                .with(csrf())
                .param("nombres", "Regular")
                .param("apellidos", "User")
                .param("email", "approver-sec@example.test"))
            .andExpect(status().is3xxRedirection());

        assertThat(usuarioRepository.findById(regularUser.getId()).orElseThrow().getEmail())
            .isNotEqualTo("approver-sec@example.test");

        mockMvc.perform(get("/editar-usuario/{id}", approver.getId())
                .with(user(approver.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().isOk());
    }

    @Test
    void preventsMassAssignmentAndRejectsMalformedColorObservationsAndNotificationType() throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase();
        Usuario admin = LegalConsentTestSupport.ensureConsentedUser(
            usuarioRepository, legalConsentService, "mass" + suffix.toLowerCase(), "ROLE_ADMIN");

        MvcResult createBusResult = mockMvc.perform(post("/api/buses")
                .with(user(admin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"id\":999999,\"placa\":\"SEC" + suffix + "\",\"modelo\":\"Bus Seguro\","
                    + "\"numeroInterno\":\"FORGED-999\",\"conductor\":\"Hacker\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(org.hamcrest.Matchers.not(999999)))
            .andExpect(jsonPath("$.numeroInterno").value(org.hamcrest.Matchers.not("FORGED-999")))
            .andExpect(jsonPath("$.conductor").value("Anónimo"))
            .andReturn();

        JsonNode createdJson = objectMapper.readTree(createBusResult.getResponse().getContentAsString());
        long createdId = createdJson.get("id").asLong();
        String originalInternal = createdJson.get("numeroInterno").asText();

        mockMvc.perform(put("/api/buses/{id}", createdId)
                .with(user(admin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"placa\":\"SEC" + suffix + "\",\"modelo\":\"Bus Actualizado\","
                    + "\"numeroInterno\":\"OVERWRITE-000\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.modelo").value("Bus Actualizado"))
            .andExpect(jsonPath("$.numeroInterno").value(originalInternal));

        long rutasBefore = rutaRepository.count();
        mockMvc.perform(post("/rutas")
                .with(user(admin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("nombre", "Ruta CSS Inyectado")
                .param("colorHex", "red;background:url(//evil)")
                .param("barriosOrdenadosTexto", "Centro, Manga"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/rutas/admin?error=datos"));
        assertThat(rutaRepository.count()).isEqualTo(rutasBefore);

        Parada parada = new Parada();
        parada.setNombre("Parada Sec " + suffix);
        parada = paradaRepository.saveAndFlush(parada);

        mockMvc.perform(post("/admin/paradas/{id}/accesibilidad", parada.getId())
                .with(user(admin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("accesibleMovilidadReducida", "true")
                .param("observacionesAccesibilidad", "x".repeat(1001)))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/admin/coordenadas-paradas?error=datos"));

        mockMvc.perform(post("/api/notificaciones/test")
                .with(user(admin.getUsername()).roles("USER"))
                .with(csrf())
                .with(req -> { req.setRemoteAddr("198.51.100.20"); return req; })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"titulo\":\"Aviso\",\"mensaje\":\"Contenido\",\"tipo\":\"CUSTOM_PHISH\"}"))
            .andExpect(status().isBadRequest());

        mockMvc.perform(post("/registro-buses")
                .with(user(admin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("placa", "FRM" + suffix)
                .param("modelo", "Bus MVC")
                .param("numeroInterno", "FORGED-MVC")
                .param("conductor", "Spoofed"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/index_2"));

        Bus mvcBus = busRepository.findAll().stream()
            .filter(item -> ("FRM" + suffix).equals(item.getPlaca()))
            .findFirst()
            .orElseThrow();
        assertThat(mvcBus.getNumeroInterno()).isNotEqualTo("FORGED-MVC");
        assertThat(mvcBus.getConductor()).isEqualTo("Anónimo");

        mockMvc.perform(post("/actualizar-usuario")
                .with(user(admin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN")
                .with(csrf())
                .param("id", String.valueOf(admin.getId()))
                .param("nombres", "Nombre<script>")
                .param("apellidos", "Valido")
                .param("email", "not-an-email"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/editar-usuario/" + admin.getId()));
    }

    @Test
    void enforcesConsentOnAdminRoutesAndStrictCspHeadersWithoutReflectingAdminErrorParam() throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 6);
        Usuario unconsentedAdmin = new Usuario();
        unconsentedAdmin.setUsername("nocns" + suffix);
        unconsentedAdmin.setEmail("nocns-" + suffix + "@example.test");
        unconsentedAdmin.setPassword("AdminSecret-26!");
        unconsentedAdmin.setNombres("No");
        unconsentedAdmin.setApellidos("Consent");
        unconsentedAdmin.setRole("ROLE_ADMIN");
        unconsentedAdmin.setProvider("LOCAL");
        usuarioService.register(unconsentedAdmin);

        mockMvc.perform(get("/rutas/admin")
                .with(user(unconsentedAdmin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/legal/consentir"));

        mockMvc.perform(get("/rutas/admin;bypass=1")
                .with(user(unconsentedAdmin.getUsername()).roles("ADMIN"))
                .sessionAttr("rolUsuario", "ADMIN"))
            .andExpect(status().is4xxClientError());

        MvcResult result = mockMvc.perform(get("/admin-login")
                .param("error", "PHISHING_UNTRUSTED_BANNER"))
            .andExpect(status().isOk())
            .andExpect(content().string(not(containsString("PHISHING_UNTRUSTED_BANNER"))))
            .andExpect(header().string("Cross-Origin-Opener-Policy", "same-origin-allow-popups"))
            .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"))
            .andReturn();

        String csp = result.getResponse().getHeader("Content-Security-Policy");
        assertThat(csp).isNotNull();
        assertThat(csp).contains("script-src 'self'");
        assertThat(csp).contains("object-src 'none'");
        String scriptSrcSection = csp.substring(csp.indexOf("script-src"));
        scriptSrcSection = scriptSrcSection.substring(0, scriptSrcSection.indexOf(';'));
        assertThat(scriptSrcSection).doesNotContain("'unsafe-inline'");
    }

    private Usuario ensureAdmin(String username, String email) {
        Usuario existing = usuarioRepository.findByEmail(email);
        if (existing != null) {
            LegalConsentTestSupport.recordConsent(existing, legalConsentService);
            return existing;
        }
        Usuario admin = new Usuario();
        admin.setUsername(username);
        admin.setEmail(email);
        admin.setPassword("AdminSecret-26!");
        admin.setNombres("Admin");
        admin.setApellidos("Test");
        admin.setRole("ROLE_ADMIN");
        admin.setProvider("LOCAL");
        admin = usuarioService.register(admin);
        LegalConsentTestSupport.recordConsent(admin, legalConsentService);
        return admin;
    }

    private String loginForJwt(String username, String password, String remoteAddr) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/usuarios/login")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .with(req -> { req.setRemoteAddr(remoteAddr); return req; })
                .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"))
            .andExpect(status().isOk())
            .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("token").asText();
    }
}
