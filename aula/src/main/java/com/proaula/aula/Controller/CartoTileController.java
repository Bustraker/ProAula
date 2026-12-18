package com.proaula.aula.Controller;

import java.net.URI;
import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

@RestController
public class CartoTileController {
    private static final Logger LOGGER = LoggerFactory.getLogger(CartoTileController.class);
    private static final String CARTO_TILE_URL =
        "https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png";
    private static final int MAX_CACHED_TILES = 512;
    private static final int MAX_CACHEABLE_TILE_BYTES = 512 * 1024;
    private static final CacheControl TILE_CACHE_CONTROL = CacheControl.maxAge(Duration.ofDays(7))
        .cachePublic()
        .staleWhileRevalidate(Duration.ofDays(1));

    private final String apiKey;
    private final RestTemplate restTemplate;
    private final Map<String, byte[]> tileCache = Collections.synchronizedMap(
        new LinkedHashMap<>(MAX_CACHED_TILES + 1, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
                return size() > MAX_CACHED_TILES;
            }
        });

    @Autowired
    public CartoTileController(@Value("${carto.api-key:${CARTO_API_KEY:}}") String apiKey) {
        this(apiKey, createDefaultRestTemplate());
    }

    CartoTileController(String apiKey, RestTemplate restTemplate) {
        this.apiKey = apiKey == null ? "" : apiKey;
        this.restTemplate = restTemplate;
    }

    private static RestTemplate createDefaultRestTemplate() {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(3000);
        requestFactory.setReadTimeout(5000);
        return new RestTemplate(requestFactory);
    }

    @GetMapping(value = "/api/map/tiles", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> obtenerMosaico(
        @RequestParam int z,
        @RequestParam int x,
        @RequestParam int y
    ) {
        if (apiKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "La clave de CARTO no está configurada");
        }

        if (z < 0 || z > 20) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nivel de zoom fuera de rango");
        }
        int limiteCoordenadas = 1 << z;
        if (x < 0 || x >= limiteCoordenadas || y < 0 || y >= limiteCoordenadas) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Coordenadas de mosaico fuera de rango");
        }

        String cacheKey = z + "/" + x + "/" + y;
        byte[] cached = tileCache.get(cacheKey);
        if (cached != null) {
            return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .cacheControl(TILE_CACHE_CONTROL)
                .body(cached);
        }

        URI uri = UriComponentsBuilder.fromUriString(CARTO_TILE_URL)
            .queryParam("key", apiKey)
            .buildAndExpand(z, x, y)
            .encode()
            .toUri();

        try {
            ResponseEntity<byte[]> respuesta = restTemplate.getForEntity(uri, byte[].class);
            byte[] body = respuesta.getBody();
            if (body == null || body.length == 0) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "CARTO devolvió un mosaico vacío");
            }
            if (body.length <= MAX_CACHEABLE_TILE_BYTES) {
                tileCache.put(cacheKey, body);
            }
            return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_PNG)
                .cacheControl(TILE_CACHE_CONTROL)
                .body(body);
        } catch (RestClientResponseException exception) {
            LOGGER.warn("CARTO rechazó la solicitud de mosaico con estado HTTP {}", exception.getStatusCode());
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "CARTO no pudo entregar el mosaico");
        } catch (ResourceAccessException exception) {
            LOGGER.warn("No se pudo establecer conexión con CARTO para solicitar un mosaico");
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "No se pudo conectar con CARTO");
        }
    }
}
