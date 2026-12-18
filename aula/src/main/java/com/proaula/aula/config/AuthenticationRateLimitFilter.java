package com.proaula.aula.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

import com.proaula.aula.exception.SharedStateUnavailableException;

public class AuthenticationRateLimitFilter extends OncePerRequestFilter {
    private static final Logger logger = LoggerFactory.getLogger(AuthenticationRateLimitFilter.class);

    private final AuthenticationRateLimiter rateLimiter;

    public AuthenticationRateLimitFilter() {
        this(new AuthenticationRateLimiter());
    }

    public AuthenticationRateLimitFilter(AuthenticationRateLimiter rateLimiter) {
        this.rateLimiter = rateLimiter;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String path = normalizePath(request);
        if (!isAuthenticationRequest(request, path)) {
            filterChain.doFilter(request, response);
            return;
        }

        if ((isFormLogin(path) || isAdminCredentialPath(path))
                && !hasValidFormCredentials(request, path)) {
            String destination = isAdminCredentialPath(path)
                    ? "/admin-login?error=datos-invalidos"
                    : "/inicio-de-sesion-mejorado?error=true";
            response.sendRedirect(request.getContextPath() + destination);
            return;
        }

        boolean rateLimited;
        try {
            rateLimited = rateLimiter.isRateLimited(request.getRemoteAddr(), path);
        } catch (SharedStateUnavailableException ex) {
            logger.error("Shared authentication rate-limit state is unavailable.", ex);
            response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
            response.setHeader("Retry-After", "10");
            response.setContentType("application/json");
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write("{\"error\":\"Autenticación temporalmente no disponible.\"}");
            return;
        }

        if (rateLimited) {
            response.setHeader("Retry-After", "60");
            if (isFormRequest(path)) {
                String destination = rateLimitRedirectTarget(path);
                response.sendRedirect(request.getContextPath() + destination);
                return;
            }

            response.setStatus(429);
            response.setContentType("application/json");
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write("{\"error\":\"Demasiados intentos. Espera un minuto.\"}");
            return;
        }

        filterChain.doFilter(request, response);
    }

    private String normalizePath(HttpServletRequest request) {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        int matrixIndex = path.indexOf(';');
        if (matrixIndex >= 0) {
            path = path.substring(0, matrixIndex);
        }
        return path;
    }

    private boolean isAuthenticationRequest(HttpServletRequest request, String path) {
        return "POST".equalsIgnoreCase(request.getMethod())
                && ("/login".equals(path)
                    || "/api/usuarios/login".equals(path)
                    || "/registro".equals(path)
                    || "/api/usuarios/register".equals(path)
                    || "/admin/login".equals(path)
                    || "/admin/verificar-codigo".equals(path)
                    || "/admin/registrar".equals(path)
                    || "/admin/solicitudes-codigo".equals(path)
                    || "/perfil/cambiar-password".equals(path)
                    || "/contacto".equals(path)
                    || "/contacto_public".equals(path)
                    || "/contacto_usuario".equals(path)
                    || "/oauth2/preauthorize".equals(path)
                    || "/api/incidentes".equals(path)
                    || "/api/barrios/coordenadas".equals(path)
                    || "/api/notificaciones/test".equals(path));
    }

    private boolean isFormLogin(String path) {
        return "/login".equals(path);
    }

    private boolean isAdminCredentialPath(String path) {
        return "/admin/login".equals(path)
                || "/admin/verificar-codigo".equals(path)
                || "/admin/registrar".equals(path);
    }

    private boolean isFormRequest(String path) {
        return "/login".equals(path)
                || "/registro".equals(path)
                || isAdminCredentialPath(path)
                || "/admin/solicitudes-codigo".equals(path)
                || "/perfil/cambiar-password".equals(path)
                || "/contacto".equals(path)
                || "/contacto_public".equals(path)
                || "/contacto_usuario".equals(path)
                || "/oauth2/preauthorize".equals(path);
    }

    private String rateLimitRedirectTarget(String path) {
        if (isAdminCredentialPath(path)) {
            return "/admin-login?rateLimited=true";
        }
        if ("/registro".equals(path)) {
            return "/registro-mejorado?rateLimited=true";
        }
        if ("/admin/solicitudes-codigo".equals(path)) {
            return "/gestionar-usuarios?rateLimited=true";
        }
        if ("/perfil/cambiar-password".equals(path)) {
            return "/perfil?rateLimited=true";
        }
        if ("/contacto_public".equals(path) || "/contacto_usuario".equals(path)) {
            return path + "?rateLimited=true";
        }
        if ("/contacto".equals(path)) {
            return "/contacto_public?rateLimited=true";
        }
        return "/inicio-de-sesion-mejorado?rateLimited=true";
    }

    private boolean hasValidFormCredentials(HttpServletRequest request, String path) {
        if ("/admin/verificar-codigo".equals(path)) {
            String code = request.getParameter("codigoAdmin");
            return code != null && !code.isBlank() && code.length() <= 256;
        }

        String username = request.getParameter("username");
        String password = request.getParameter("password");
        if (username == null || username.isBlank() || username.length() > 20
                || password == null || password.isEmpty() || password.length() > 72
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            return false;
        }
        if ("/admin/registrar".equals(path)) {
            String confirmation = request.getParameter("passwordConfirm");
            return confirmation != null && confirmation.length() <= 72;
        }
        return true;
    }

}
