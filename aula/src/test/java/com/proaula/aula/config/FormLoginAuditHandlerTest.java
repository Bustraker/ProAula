package com.proaula.aula.config;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.TestingAuthenticationToken;

class FormLoginAuditHandlerTest {

    private final FormLoginAuditHandler handler = new FormLoginAuditHandler();

    @Test
    void redirectsSuccessfulFormLoginToTheDashboard() throws Exception {
        var authentication = new TestingAuthenticationToken("test-user", null, "ROLE_USER");
        MockHttpServletResponse response = new MockHttpServletResponse();

        handler.onAuthenticationSuccess(new MockHttpServletRequest(), response, authentication);

        assertThat(response.getRedirectedUrl()).isEqualTo("/dashboard");
    }

    @Test
    void redirectsFailedFormLoginBackToTheLoginPage() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setParameter("username", "test-user");
        MockHttpServletResponse response = new MockHttpServletResponse();

        handler.onAuthenticationFailure(request, response, new BadCredentialsException("bad credentials"));

        assertThat(response.getRedirectedUrl())
            .isEqualTo("/inicio-de-sesion-mejorado?error=true");
    }
}
