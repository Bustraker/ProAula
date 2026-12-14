package com.proaula.aula.Service;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.UnaryOperator;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.proaula.aula.exception.SharedStateUnavailableException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(prefix = "app.shared-state", name = "redis-enabled", havingValue = "true")
public class RedisLiveLocationReportStore implements LiveLocationReportStore {
    private static final String KEY_PREFIX = "bustraker:live-reports:";
    private static final String INDEX_KEY = KEY_PREFIX + "index";
    private static final int CLEANUP_BATCH_SIZE = 250;
    private static final Duration LOCK_TTL = Duration.ofSeconds(30);
    private static final DefaultRedisScript<Long> RESERVE_SCRIPT = new DefaultRedisScript<>(
        "if redis.call('ZSCORE', KEYS[1], ARGV[2]) then return 1 end; " +
            "if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end; " +
            "redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2]); return 1",
        Long.class);
    private static final DefaultRedisScript<Long> STORE_REPORT_SCRIPT = new DefaultRedisScript<>(
        "redis.call('SET', KEYS[2], ARGV[1], 'PX', ARGV[2]); " +
            "redis.call('ZADD', KEYS[1], ARGV[3], ARGV[4]); return 1",
        Long.class);
    private static final DefaultRedisScript<Long> RELEASE_LOCK_SCRIPT = new DefaultRedisScript<>(
        "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end",
        Long.class);
    private static final DefaultRedisScript<Long> REMOVE_EXPIRED_SCRIPT = new DefaultRedisScript<>(
        "local expired = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], " +
            "'LIMIT', 0, ARGV[2]); " +
            "local removed = 0; " +
            "for _, reportKey in ipairs(expired) do " +
                "if redis.call('EXISTS', ARGV[3] .. reportKey) == 0 then " +
                    "redis.call('DEL', ARGV[4] .. reportKey); " +
                    "redis.call('ZREM', KEYS[1], reportKey); " +
                    "removed = removed + 1; " +
                "end; " +
            "end; " +
            "return removed",
        Long.class);

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;

    public RedisLiveLocationReportStore(StringRedisTemplate redisTemplate, ObjectMapper objectMapper) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
    }

    @Override
    public Optional<LiveLocationReport> update(
            String reportKey,
            Instant now,
            Duration ttl,
            int maxReports,
            UnaryOperator<LiveLocationReport> updater) {
        removeExpired(now, ttl);
        String lockKey = KEY_PREFIX + "lock:" + reportKey;
        String lockToken = UUID.randomUUID().toString();
        acquireLock(lockKey, lockToken);

        String redisReportKey = reportRedisKey(reportKey);
        boolean alreadyIndexed = false;
        boolean reserved = false;
        boolean committed = false;
        try {
            alreadyIndexed = redisTemplate.opsForZSet().score(INDEX_KEY, reportKey) != null;
            Long reservation = redisTemplate.execute(RESERVE_SCRIPT, List.of(INDEX_KEY),
                Long.toString(now.toEpochMilli()), reportKey, Integer.toString(maxReports));
            if (reservation == null) {
                throw new SharedStateUnavailableException("Redis did not confirm the live report reservation.");
            }
            if (reservation == 0) {
                return Optional.empty();
            }
            reserved = true;

            LiveLocationReport current = read(redisReportKey).orElse(null);
            LiveLocationReport updated = updater.apply(current);
            if (updated == null) {
                throw new IllegalStateException("Live location report updater returned null.");
            }
            Long stored = redisTemplate.execute(STORE_REPORT_SCRIPT, List.of(INDEX_KEY, redisReportKey),
                serialize(updated), Long.toString(ttl.plusSeconds(1).toMillis()),
                Long.toString(updated.actualizadoEn().toEpochMilli()), reportKey);
            if (stored == null || stored != 1) {
                throw new SharedStateUnavailableException("Redis did not confirm the live report update.");
            }
            committed = true;
            return Optional.of(updated);
        } catch (DataAccessException ex) {
            throw unavailable(ex);
        } finally {
            try {
                if (reserved && !committed && !alreadyIndexed) {
                    redisTemplate.opsForZSet().remove(INDEX_KEY, reportKey);
                }
            } catch (DataAccessException ex) {
                throw unavailable(ex);
            } finally {
                releaseLock(lockKey, lockToken);
            }
        }
    }

    @Override
    public List<LiveLocationReport> findByPrefix(String prefix, Instant now, Duration ttl) {
        removeExpired(now, ttl);
        try {
            Set<String> indexedKeys = redisTemplate.opsForZSet()
                .rangeByScore(INDEX_KEY, now.minus(ttl).toEpochMilli(), now.toEpochMilli());
            if (indexedKeys == null || indexedKeys.isEmpty()) {
                return List.of();
            }
            List<String> matchingKeys = indexedKeys.stream()
                .filter(key -> key.startsWith(prefix))
                .toList();
            if (matchingKeys.isEmpty()) {
                return List.of();
            }
            List<String> serializedReports = redisTemplate.opsForValue()
                .multiGet(matchingKeys.stream().map(this::reportRedisKey).toList());
            if (serializedReports == null) {
                throw new SharedStateUnavailableException("Redis did not return the live location reports.");
            }
            List<LiveLocationReport> reports = new ArrayList<>();
            for (String serialized : serializedReports) {
                if (serialized != null) {
                    reports.add(deserialize(serialized));
                }
            }
            return reports;
        } catch (DataAccessException ex) {
            throw unavailable(ex);
        }
    }

    @Override
    public void removeBySuffix(String suffix) {
        try {
            Set<String> indexedKeys = redisTemplate.opsForZSet().range(INDEX_KEY, 0, -1);
            if (indexedKeys == null || indexedKeys.isEmpty()) {
                return;
            }
            List<String> matchingKeys = indexedKeys.stream().filter(key -> key.endsWith(suffix)).toList();
            for (String reportKey : matchingKeys) {
                removeIndexedReport(reportKey);
            }
        } catch (DataAccessException ex) {
            throw unavailable(ex);
        }
    }

    @Override
    public void removeExpired(Instant now, Duration ttl) {
        try {
            long expiredBefore = now.minus(ttl).toEpochMilli() - 1;
            Long removed;
            do {
                removed = redisTemplate.execute(REMOVE_EXPIRED_SCRIPT, List.of(INDEX_KEY),
                    Long.toString(expiredBefore), Integer.toString(CLEANUP_BATCH_SIZE),
                    KEY_PREFIX + "lock:", KEY_PREFIX + "report:");
                if (removed == null) {
                    throw new SharedStateUnavailableException("Redis did not confirm expired report cleanup.");
                }
            } while (removed == CLEANUP_BATCH_SIZE);
        } catch (DataAccessException ex) {
            throw unavailable(ex);
        }
    }

    private void removeIndexedReport(String reportKey) {
        String lockKey = KEY_PREFIX + "lock:" + reportKey;
        String lockToken = UUID.randomUUID().toString();
        acquireLock(lockKey, lockToken);
        try {
            if (redisTemplate.opsForZSet().score(INDEX_KEY, reportKey) != null) {
                redisTemplate.delete(reportRedisKey(reportKey));
                redisTemplate.opsForZSet().remove(INDEX_KEY, reportKey);
            }
        } catch (DataAccessException ex) {
            throw unavailable(ex);
        } finally {
            releaseLock(lockKey, lockToken);
        }
    }

    private Optional<LiveLocationReport> read(String redisReportKey) {
        String serialized = redisTemplate.opsForValue().get(redisReportKey);
        return serialized == null ? Optional.empty() : Optional.of(deserialize(serialized));
    }

    private String serialize(LiveLocationReport report) {
        try {
            return objectMapper.writeValueAsString(report);
        } catch (JsonProcessingException ex) {
            throw new SharedStateUnavailableException("Could not serialize a live location report.", ex);
        }
    }

    private LiveLocationReport deserialize(String serialized) {
        try {
            return objectMapper.readValue(serialized, LiveLocationReport.class);
        } catch (IOException ex) {
            throw new SharedStateUnavailableException("Could not read a live location report from Redis.", ex);
        }
    }

    private String reportRedisKey(String reportKey) {
        return KEY_PREFIX + "report:" + reportKey;
    }

    private void acquireLock(String lockKey, String token) {
        try {
            for (int attempt = 0; attempt < 50; attempt++) {
                Boolean acquired = redisTemplate.opsForValue().setIfAbsent(lockKey, token, LOCK_TTL);
                if (Boolean.TRUE.equals(acquired)) {
                    return;
                }
                Thread.sleep(10);
            }
        } catch (DataAccessException ex) {
            throw unavailable(ex);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new SharedStateUnavailableException("Interrupted while waiting for the live report lock.", ex);
        }
        throw new SharedStateUnavailableException("Timed out waiting for the live report lock.");
    }

    private void releaseLock(String lockKey, String token) {
        try {
            redisTemplate.execute(RELEASE_LOCK_SCRIPT, List.of(lockKey), token);
        } catch (DataAccessException ex) {
            throw unavailable(ex);
        }
    }

    private SharedStateUnavailableException unavailable(DataAccessException ex) {
        return new SharedStateUnavailableException("Redis is unavailable for live location reports.", ex);
    }
}
