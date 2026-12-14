package com.proaula.aula.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.UnaryOperator;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(prefix = "app.shared-state", name = "redis-enabled", havingValue = "false", matchIfMissing = true)
public class InMemoryLiveLocationReportStore implements LiveLocationReportStore {
    private final Map<String, LiveLocationReport> reports = new HashMap<>();

    @Override
    public synchronized Optional<LiveLocationReport> update(
            String reportKey,
            Instant now,
            Duration ttl,
            int maxReports,
            UnaryOperator<LiveLocationReport> updater) {
        removeExpired(now, ttl);
        LiveLocationReport current = reports.get(reportKey);
        if (current == null && reports.size() >= maxReports) {
            return Optional.empty();
        }
        LiveLocationReport updated = updater.apply(current);
        if (updated == null) {
            throw new IllegalStateException("Live location report updater returned null.");
        }
        reports.put(reportKey, updated);
        return Optional.of(updated);
    }

    @Override
    public synchronized List<LiveLocationReport> findByPrefix(String prefix, Instant now, Duration ttl) {
        removeExpired(now, ttl);
        return reports.entrySet().stream()
            .filter(entry -> entry.getKey().startsWith(prefix))
            .map(Map.Entry::getValue)
            .toList();
    }

    @Override
    public synchronized void removeBySuffix(String suffix) {
        reports.keySet().removeIf(key -> key.endsWith(suffix));
    }

    @Override
    public synchronized void removeExpired(Instant now, Duration ttl) {
        reports.entrySet().removeIf(entry ->
            Duration.between(entry.getValue().actualizadoEn(), now).compareTo(ttl) > 0);
    }
}
