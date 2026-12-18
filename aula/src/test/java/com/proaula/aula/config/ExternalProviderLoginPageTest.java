package com.proaula.aula.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.mock.web.MockHttpSession;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import org.springframework.web.util.UriComponentsBuilder;

@SpringBootTest(properties = {
    "app.public-base-url=http://localhost:5679",
    "spring.security.oauth2.client.registration.google.client-id=placeholder-google-test",
    "spring.security.oauth2.client.registration.google.client-secret=placeholder-google-test",
    "spring.security.oauth2.client.registration.github.client-id=test-github-client",
    "spring.security.oauth2.client.registration.github.client-secret=test-github-secret",
    "spring.security.oauth2.client.registration.discord.client-id=test-discord-client",
    "spring.security.oauth2.client.registration.discord.client-secret=test-discord-secret",
    "spring.security.oauth2.client.registration.facebook.client-id=test-facebook-client",
    "spring.security.oauth2.client.registration.facebook.client-secret=test-facebook-secret"
})
@AutoConfigureMockMvc
@ActiveProfiles("validation")
class ExternalProviderLoginPageTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void loginPageOnlyOffersProvidersWithConfiguredCredentials() throws Exception {
        mockMvc.perform(get("/inicio-de-sesion-mejorado"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "/css/login-scene.css")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "/js/login-scene.js")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "/oauth2/consentir?provider=github")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "/oauth2/consentir?provider=discord")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "/oauth2/consentir?provider=facebook")))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("/oauth2/consentir?provider=google"))))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("oauth-legal-check"))));
    }

    @Test
    void legalChecksAreShownOnlyAfterChoosingAnExternalProvider() throws Exception {
        mockMvc.perform(get("/oauth2/consentir").param("provider", "github"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Continúa con")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "name=\"legalConsent\"")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "name=\"adultConfirmed\"")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "name=\"provider\" value=\"github\"")));

        mockMvc.perform(get("/oauth2/consentir").param("provider", "unknown"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/inicio-de-sesion-mejorado"));
    }

    @Test
    void externalProviderCannotContinueUntilBothLegalChecksAreAccepted() throws Exception {
        MvcResult panelResult = mockMvc.perform(get("/oauth2/consentir").param("provider", "github"))
            .andExpect(status().isOk())
            .andReturn();
        MockHttpSession session = (MockHttpSession) panelResult.getRequest().getSession(false);

        mockMvc.perform(post("/oauth2/preauthorize")
                .session(session)
                .with(csrf())
                .param("provider", "github")
                .param("legalVersion", "2026-11-11-v1"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/oauth2/consentir?provider=github"));
    }

    @Test
    void oauthFailureShowsProviderSpecificHelpInsteadOfPasswordError() throws Exception {
        mockMvc.perform(get("/inicio-de-sesion-mejorado").param("oauthError", "true"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "No se pudo completar el inicio con el proveedor externo.")))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("Usuario o contraseña incorrectos."))));
    }

    @Test
    void socialLoginCannotStartWithoutRecordedPreauthorization() throws Exception {
        mockMvc.perform(get("/oauth2/authorization/github"))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location",
                org.hamcrest.Matchers.containsString("/oauth2/consentir?provider=github")));
    }

    @Test
    void consentForOneProviderCannotAuthorizeAnotherProvider() throws Exception {
        MockHttpSession session = new MockHttpSession();
        session.setAttribute("oauthLegalConsentVersion", "2026-11-11-v1");
        session.setAttribute("oauthAdultConfirmed", Boolean.TRUE);
        session.setAttribute("oauthConsentAcceptedAt", java.time.LocalDateTime.now());
        session.setAttribute("oauthConsentSource", "google");

        mockMvc.perform(get("/oauth2/authorization/github").session(session))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().string("Location", "/oauth2/consentir?provider=github"));
    }

    @Test
    void authenticationPagesShowTheirDistinctPurposeScenes() throws Exception {
        mockMvc.perform(get("/inicio-de-sesion-mejorado"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("login-scene.css")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("<h1 id=\"loginTitle\">Inicia sesión</h1>")))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("name=\"legalConsent\""))))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("name=\"adultConfirmed\""))))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("route-map__bus"))))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("BOCAGRANDE")));

        mockMvc.perform(get("/registro-mejorado"))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("register-scene.css")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("<h1 id=\"registerTitle\">Crea tu cuenta</h1>")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("action=\"/registro\"")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("name=\"passwordConfirm\"")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("name=\"legalVersion\"")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("name=\"mayorEdad\"")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("name=\"terminos\"")))
            .andExpect(content().string(org.hamcrest.Matchers.containsString(
                "data-loading-message=\"Creando tu cuenta y verificando tus datos...\"")))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("route-map__bus"))))
            .andExpect(content().string(org.hamcrest.Matchers.not(
                org.hamcrest.Matchers.containsString("BT_SUBMIT"))))
            .andExpect(content().string(org.hamcrest.Matchers.containsString("Terminal de Transporte")));
    }

    @Test
    void configuredProvidersUseTheConfiguredCanonicalLocalCallbacks() throws Exception {
        assertAuthorizationRedirect(
            "/oauth2/authorization/google",
            "accounts.google.com",
            "http://localhost:5679/login/oauth2/code/google",
            "openid profile email");
        assertAuthorizationRedirect(
            "/oauth2/authorization/github",
            "github.com",
            "http://localhost:5679/login/oauth2/code/github",
            "user:email");
        assertAuthorizationRedirect(
            "/oauth2/authorization/discord",
            "discord.com",
            "http://localhost:5679/login/oauth2/code/discord",
            "identify email");
        assertAuthorizationRedirect(
            "/oauth2/authorization/facebook",
            "www.facebook.com",
            "http://localhost:5679/login/oauth2/code/facebook",
            "email public_profile");
    }

    @Test
    void configuredCallbacksDoNotChangeBasedOnIncomingRequestScheme() throws Exception {
        assertAuthorizationRedirect(
            "/oauth2/authorization/google",
            "accounts.google.com",
            "http://localhost:5679/login/oauth2/code/google",
            "openid profile email",
            true);
        assertAuthorizationRedirect(
            "/oauth2/authorization/github",
            "github.com",
            "http://localhost:5679/login/oauth2/code/github",
            "user:email",
            true);
        assertAuthorizationRedirect(
            "/oauth2/authorization/discord",
            "discord.com",
            "http://localhost:5679/login/oauth2/code/discord",
            "identify email",
            true);
        assertAuthorizationRedirect(
            "/oauth2/authorization/facebook",
            "www.facebook.com",
            "http://localhost:5679/login/oauth2/code/facebook",
            "email public_profile",
            true);
    }

    private void assertAuthorizationRedirect(String path, String expectedHost, String expectedCallback,
                                             String expectedScope) throws Exception {
        assertAuthorizationRedirect(path, expectedHost, expectedCallback, expectedScope, false);
    }

    private void assertAuthorizationRedirect(String path, String expectedHost, String expectedCallback,
                                             String expectedScope, boolean secure) throws Exception {
        String provider = path.substring(path.lastIndexOf('/') + 1);
        MvcResult panelResult = mockMvc.perform(get("/oauth2/consentir").param("provider", provider))
            .andExpect(status().isOk())
            .andReturn();
        MockHttpSession session = (MockHttpSession) panelResult.getRequest().getSession(false);
        MvcResult consentResult = mockMvc.perform(post("/oauth2/preauthorize")
                .session(session)
                .with(csrf())
                .param("provider", provider)
                .param("legalConsent", "true")
                .param("adultConfirmed", "true")
                .param("legalVersion", "2026-11-11-v1"))
            .andExpect(status().is3xxRedirection())
            .andReturn();

        MvcResult result = mockMvc.perform(get(path).session(session).with(request -> {
                request.setSecure(secure);
                request.setScheme(secure ? "https" : "http");
                request.setServerPort(secure ? 5679 : 80);
                return request;
            }))
            .andExpect(status().is3xxRedirection())
            .andExpect(header().exists("Location"))
            .andReturn();

        URI authorizationUri = URI.create(result.getResponse().getHeader("Location"));
        assertThat(authorizationUri.getHost()).isEqualTo(expectedHost);
        assertThat(UriComponentsBuilder.fromUri(authorizationUri)
            .build(true)
            .getQueryParams()
            .getFirst("redirect_uri")).isEqualTo(expectedCallback);
        assertThat(UriComponentsBuilder.fromUri(authorizationUri)
            .build(true)
            .getQueryParams()
            .getFirst("scope"))
            .satisfies(scope -> assertThat(URLDecoder.decode(scope, StandardCharsets.UTF_8))
                .isEqualTo(expectedScope));
    }
}
