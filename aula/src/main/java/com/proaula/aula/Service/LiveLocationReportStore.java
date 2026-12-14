package com.proaula.aula.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.function.UnaryOperator;

public interface LiveLocationReportStore {
    Optional<LiveLocationReport> update(
        String reportKey,
        Instant now,
        Duration ttl,
        int maxReports,
        UnaryOperator<LiveLocationReport> updater);

    List<LiveLocationReport> findByPrefix(String prefix, Instant now, Duration ttl);

    void removeBySuffix(String suffix);

    void removeExpired(Instant now, Duration ttl);
}
