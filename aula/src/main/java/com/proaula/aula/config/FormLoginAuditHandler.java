package com.proaula.aula.config;

import java.io.IOException;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;

@Component
public class FormLoginAuditHandler implements AuthenticationSuccessHandler, AuthenticationFailureHandler {

    private static final Logger log = LoggerFactory.getLogger(FormLoginAuditHandler.class);
    private static final int MAX_IDENTIFIER_LENGTH = 100;

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) throws IOException, ServletException {
        log.info("Form authentication succeeded for user '{}'", safeIdentifier(authentication.getName()));
        response.sendRedirect("/dashboard");
    }

    @Override
    public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response,
                                        AuthenticationException exception) throws IOException, ServletException {
        log.warn("Form authentication failed for user '{}'",
            safeIdentifier(request.getParameter("username")));
        response.sendRedirect("/inicio-de-sesion-mejorado?error=true");
    }

    private String safeIdentifier(String identifier) {
        if (identifier == null || identifier.isBlank()) {
            return "<unknown>";
        }
        String sanitized = identifier.replaceAll("[\\p{Cntrl}]", "_");
        return sanitized.substring(0, Math.min(sanitized.length(), MAX_IDENTIFIER_LENGTH));
    }
}
