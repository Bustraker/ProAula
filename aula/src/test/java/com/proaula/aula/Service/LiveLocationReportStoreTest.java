package com.proaula.aula.Service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;

class LiveLocationReportStoreTest {
    private static final Instant NOW = Instant.parse("2026-10-30T18:00:00Z");
    private static final Duration TTL = Duration.ofSeconds(90);

    private final InMemoryLiveLocationReportStore store = new InMemoryLiveLocationReportStore();

    @Test
    void enforcesCapacityAcrossReportKeys() {
        store.update("17|IDA|first", NOW, TTL, 1, ignored -> LiveLocationReport.inicial(10, NOW));

        var result = store.update("17|IDA|second", NOW, TTL, 1,
            ignored -> LiveLocationReport.inicial(20, NOW));

        assertThat(result).isEmpty();
        assertThat(store.findByPrefix("17|IDA|", NOW, TTL)).hasSize(1);
    }

    @Test
    void expiresReportsAndRemovesReportsByReporterSuffix() {
        store.update("17|IDA|first", NOW, TTL, 5, ignored -> LiveLocationReport.inicial(10, NOW));
        store.update("18|VUELTA|first", NOW, TTL, 5, ignored -> LiveLocationReport.inicial(20, NOW));
        store.update("17|IDA|second", NOW, TTL, 5, ignored -> LiveLocationReport.inicial(30, NOW));

        store.removeBySuffix("|first");

        assertThat(store.findByPrefix("17|IDA|", NOW, TTL)).hasSize(1);
        assertThat(store.findByPrefix("18|VUELTA|", NOW, TTL)).isEmpty();
        assertThat(store.findByPrefix("17|IDA|", NOW.plusSeconds(91), TTL)).isEmpty();
    }
}
