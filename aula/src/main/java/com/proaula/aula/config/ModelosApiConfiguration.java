package com.proaula.aula.config;

import java.net.URI;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
public class ModelosApiConfiguration {
    @Bean
    public RestClient modelosRestClient(
            RestClient.Builder builder,
            @Value("${app.models.base-url:http://localhost:8000}") String baseUrl,
            Environment environment) {
        String configuredBaseUrl = baseUrl.trim();
        if (environment.acceptsProfiles(Profiles.of("prod"))) {
            if (!configuredBaseUrl.isEmpty()) {
                URI uri = URI.create(configuredBaseUrl);
                if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null) {
                    throw new IllegalStateException(
                        "MODELS_API_BASE_URL debe ser una URL absoluta HTTPS en produccion.");
                }
            }
        }

        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(2));
        requestFactory.setReadTimeout(Duration.ofSeconds(8));
        String restClientBaseUrl = configuredBaseUrl.isEmpty()
            ? "http://127.0.0.1:1"
            : configuredBaseUrl;
        return builder.baseUrl(restClientBaseUrl)
            .requestFactory(requestFactory)
            .build();
    }
}
