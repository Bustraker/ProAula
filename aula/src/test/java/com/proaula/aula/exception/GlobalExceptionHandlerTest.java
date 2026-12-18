package com.proaula.aula.exception;

import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.ui.ExtendedModelMap;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.mock;

class GlobalExceptionHandlerTest {
    @Test
    void apiErrorsReturnStructuredJsonWithoutDevelopmentDetails() {
        Environment environment = mock(Environment.class);
        when(environment.getActiveProfiles()).thenReturn(new String[0]);
        GlobalExceptionHandler handler = new GlobalExceptionHandler(environment);
        HttpServletRequest request = new MockHttpServletRequest("GET", "/api/buses");

        Object result = handler.handleGenericException(
            new IllegalStateException("internal detail"), new ExtendedModelMap(), request,
            new MockHttpServletResponse());

        assertThat(result).isInstanceOf(ResponseEntity.class);
        ResponseEntity<?> response = (ResponseEntity<?>) result;
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getHeaders().getContentType().toString()).isEqualTo("application/json");
        assertThat(response.getBody()).isInstanceOf(Map.class);
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertThat(body.get("error")).isEqualTo("INTERNAL_ERROR");
        assertThat(body.get("path")).isEqualTo("/api/buses");
        assertThat(body.containsKey("stackTrace")).isFalse();
        assertThat(body.get("message")).isNotEqualTo("internal detail");
    }

    @Test
    void browserErrorsStillReturnHtmlViewNames() {
        Environment environment = mock(Environment.class);
        when(environment.getActiveProfiles()).thenReturn(new String[0]);
        GlobalExceptionHandler handler = new GlobalExceptionHandler(environment);
        HttpServletRequest request = new MockHttpServletRequest("GET", "/dashboard");
        MockHttpServletResponse response = new MockHttpServletResponse();
        ExtendedModelMap model = new ExtendedModelMap();

        Object result = handler.handleGenericException(
            new IllegalStateException("internal detail"), model, request, response);

        assertThat(result).isEqualTo("error/500");
        assertThat(response.getStatus()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR.value());
        assertThat(model.get("errorCode")).isEqualTo("INTERNAL_ERROR");
        assertThat(model.get("errorMessage")).isEqualTo("Ha ocurrido un error interno en el servidor");
    }

    @Test
    void preservesResponseStatusForApiErrors() {
        Environment environment = mock(Environment.class);
        when(environment.getActiveProfiles()).thenReturn(new String[0]);
        GlobalExceptionHandler handler = new GlobalExceptionHandler(environment);
        HttpServletRequest request = new MockHttpServletRequest("POST", "/api/modelos/retrasos/riesgo");

        Object result = handler.handleResponseStatusException(
            new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "El servicio de modelos no está disponible."),
            new ExtendedModelMap(), request, new MockHttpServletResponse());

        assertThat(result).isInstanceOf(ResponseEntity.class);
        ResponseEntity<?> response = (ResponseEntity<?>) result;
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(response.getBody()).isInstanceOf(Map.class);
        assertThat(((Map<?, ?>) response.getBody()).get("message"))
            .isEqualTo("El servicio de modelos no está disponible.");
    }

    @Test
    void browserResponseStatusExceptionsRenderMatchingStatusErrorViews() {
        Environment environment = mock(Environment.class);
        when(environment.getActiveProfiles()).thenReturn(new String[0]);
        GlobalExceptionHandler handler = new GlobalExceptionHandler(environment);

        assertBrowserViewForStatus(handler, HttpStatus.BAD_REQUEST, "error/400");
        assertBrowserViewForStatus(handler, HttpStatus.UNAUTHORIZED, "error/401");
        assertBrowserViewForStatus(handler, HttpStatus.FORBIDDEN, "error/403");
        assertBrowserViewForStatus(handler, HttpStatus.NOT_FOUND, "error/404");
        assertBrowserViewForStatus(handler, HttpStatus.CONFLICT, "error/409");
        assertBrowserViewForStatus(handler, HttpStatus.SERVICE_UNAVAILABLE, "error/500");
    }

    private void assertBrowserViewForStatus(GlobalExceptionHandler handler, HttpStatus status, String expectedView) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/rutas");
        MockHttpServletResponse response = new MockHttpServletResponse();
        ExtendedModelMap model = new ExtendedModelMap();

        Object result = handler.handleResponseStatusException(
            new ResponseStatusException(status, "Detalle"), model, request, response);

        assertThat(result).isEqualTo(expectedView);
        assertThat(response.getStatus()).isEqualTo(status.value());
    }
}
