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
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (!isAuthenticationRequest(request, path)) {
            filterChain.doFilter(request, response);
            return;
        }

        if ((isFormLogin(path) || path.startsWith("/admin/"))
                && !hasValidFormCredentials(request, path)) {
            String destination = path.startsWith("/admin/")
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
                String destination = path.startsWith("/admin/")
                        ? "/admin-login?rateLimited=true"
                        : "/registro".equals(path)
                            ? "/registro-mejorado?rateLimited=true"
                            : "/inicio-de-sesion-mejorado?rateLimited=true";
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

    private boolean isAuthenticationRequest(HttpServletRequest request, String path) {
        return "POST".equalsIgnoreCase(request.getMethod())
                && ("/login".equals(path)
                    || "/api/usuarios/login".equals(path)
                    || "/registro".equals(path)
                    || "/api/usuarios/register".equals(path)
                    || "/admin/login".equals(path)
                    || "/admin/verificar-codigo".equals(path)
                    || "/admin/registrar".equals(path));
    }

    private boolean isFormLogin(String path) {
        return "/login".equals(path);
    }

    private boolean isFormRequest(String path) {
        return "/login".equals(path) || "/registro".equals(path)
                || path.startsWith("/admin/");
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
