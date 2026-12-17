package com.proaula.aula.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.proaula.aula.Service.InMemoryLiveLocationReportStore;
import com.proaula.aula.Service.LiveLocationReportStore;
import com.proaula.aula.Service.RedisLiveLocationReportStore;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

class ProductionFreeTierConfigurationTest {

    @Test
    void productionKeepsRedisOptionalAndHasNoInsecureModelsApiDefault() {
        new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withPropertyValues("spring.profiles.active=prod", "MODELS_API_BASE_URL=")
            .run(context -> {
                assertThat(context.getEnvironment().getProperty(
                    "app.shared-state.redis-enabled", Boolean.class)).isFalse();
                assertThat(context.getEnvironment().getProperty(
                    "management.health.redis.enabled", Boolean.class)).isFalse();
                assertThat(context.getEnvironment().getProperty("app.models.base-url"))
                    .isEmpty();
                assertThat(context.getEnvironment().getProperty("app.models.api-token")).isEmpty();
            });
    }

    @Test
    void productionEnablesTemplateCachingCompressionGracefulShutdownAndHikariPoolTuning() {
        new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withPropertyValues("spring.profiles.active=prod")
            .run(context -> {
                var env = context.getEnvironment();
                assertThat(env.getProperty("spring.thymeleaf.cache", Boolean.class)).isTrue();
                assertThat(env.getProperty("server.compression.enabled", Boolean.class)).isTrue();
                assertThat(env.getProperty("server.shutdown")).isEqualTo("graceful");
                assertThat(env.getProperty("spring.lifecycle.timeout-per-shutdown-phase"))
                    .isEqualTo("20s");
                assertThat(env.getProperty("spring.web.resources.cache.cachecontrol.max-age"))
                    .isEqualTo("7d");
                assertThat(env.getProperty("spring.datasource.hikari.max-lifetime", Long.class))
                    .isEqualTo(540000L);
                assertThat(env.getProperty("spring.datasource.hikari.keepalive-time", Long.class))
                    .isEqualTo(120000L);
            });
    }

    @Test
    void redisCanBeEnabledLaterForSharedProductionState() {
        new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withPropertyValues(
                "spring.profiles.active=prod",
                "REDIS_ENABLED=true",
                "REDIS_URL=redis://redis.example:6379")
            .run(context -> {
                assertThat(context.getEnvironment().getProperty(
                    "app.shared-state.redis-enabled", Boolean.class)).isTrue();
                assertThat(context.getEnvironment().getProperty(
                    "management.health.redis.enabled", Boolean.class)).isTrue();
                assertThat(context.getEnvironment().getProperty("spring.data.redis.url"))
                    .isEqualTo("redis://redis.example:6379");
            });
    }

    @Test
    void usesInMemoryReportsWhenRedisIsDisabled() {
        new ApplicationContextRunner()
            .withUserConfiguration(LiveLocationStoreConfiguration.class)
            .withPropertyValues("app.shared-state.redis-enabled=false")
            .run(context -> {
                assertThat(context).hasSingleBean(InMemoryLiveLocationReportStore.class);
                assertThat(context).doesNotHaveBean(RedisLiveLocationReportStore.class);
                assertThat(context).hasSingleBean(LiveLocationReportStore.class);
            });
    }

    @Configuration(proxyBeanMethods = false)
    @Import({InMemoryLiveLocationReportStore.class, RedisLiveLocationReportStore.class})
    static class LiveLocationStoreConfiguration {
    }
}
