package com.proaula.aula.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.web.client.RestClient;

class ModelosApiConfigurationTest {

    private final ModelosApiConfiguration configuration = new ModelosApiConfiguration();

    @Test
    void rejectsHttpModelApiUrlsInProduction() {
        MockEnvironment environment = productionEnvironment();

        assertThatThrownBy(() -> configuration.modelosRestClient(
            RestClient.builder(), "http://models.internal:8000", environment))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("HTTPS");
    }

    @Test
    void rejectsMissingModelApiUrlInProduction() {
        MockEnvironment environment = productionEnvironment();

        assertThatThrownBy(() -> configuration.modelosRestClient(
            RestClient.builder(), "  ", environment))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("obligatorio");
    }

    @Test
    void acceptsHttpsModelApiUrlsInProduction() {
        MockEnvironment environment = productionEnvironment();

        RestClient restClient = configuration.modelosRestClient(
            RestClient.builder(), "https://models.example.test", environment);

        assertThat(restClient).isNotNull();
    }

    @Test
    void permitsHttpModelApiUrlsOutsideProduction() {
        RestClient restClient = configuration.modelosRestClient(
            RestClient.builder(), "http://localhost:8000", new MockEnvironment());

        assertThat(restClient).isNotNull();
    }

    private MockEnvironment productionEnvironment() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("prod");
        return environment;
    }
}
