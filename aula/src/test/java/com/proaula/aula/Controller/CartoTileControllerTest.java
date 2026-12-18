package com.proaula.aula.Controller;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.client.RestTemplate;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CartoTileControllerTest {

    @Test
    void repeatTileRequestsAreServedFromBoundedInMemoryCache() {
        RestTemplate restTemplate = mock(RestTemplate.class);
        byte[] fakePng = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47};
        when(restTemplate.getForEntity(any(URI.class), eq(byte[].class)))
            .thenReturn(ResponseEntity.ok(fakePng));

        CartoTileController controller = new CartoTileController("test-api-key", restTemplate);

        ResponseEntity<byte[]> first = controller.obtenerMosaico(12, 1188, 1933);
        ResponseEntity<byte[]> second = controller.obtenerMosaico(12, 1188, 1933);

        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(first.getBody()).isEqualTo(fakePng);
        assertThat(second.getBody()).isEqualTo(fakePng);
        verify(restTemplate, times(1)).getForEntity(any(URI.class), eq(byte[].class));
    }
}
