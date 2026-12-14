package com.proaula.aula.config;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.proaula.aula.exception.SharedStateUnavailableException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

@Component
public class AuthenticationRateLimiter {
    private static final long WINDOW_MILLIS = 60_000L;
    private static final long WINDOW_NANOS = Duration.ofMinutes(1).toNanos();
    private static final int MAX_ATTEMPTS = 10;
    private static final int MAX_TRACKED_ADDRESSES = 10_000;
    private static final String KEY_PREFIX = "bustraker:auth-rate-limit:";
    private static final DefaultRedisScript<Long> INCREMENT_SCRIPT = new DefaultRedisScript<>(
        "local count = redis.call('INCR', KEYS[1]); " +
            "if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); end; return count",
        Long.class);

    private final boolean redisEnabled;
    private final Optional<StringRedisTemplate> redisTemplate;
    private final Map<String, AttemptWindow> attemptsByAddress = new HashMap<>();

    @Autowired
    public AuthenticationRateLimiter(
            @Value("${app.shared-state.redis-enabled:false}") boolean redisEnabled,
            org.springframework.beans.factory.ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
        this.redisEnabled = redisEnabled;
        this.redisTemplate = redisEnabled ? Optional.of(redisTemplateProvider.getObject()) : Optional.empty();
    }

    public AuthenticationRateLimiter() {
        this(false, null);
    }

    public boolean isRateLimited(String remoteAddress, String path) {
        String category = rateLimitCategory(path);
        if (redisEnabled) {
            return isRedisRateLimited(remoteAddress, category);
        }
        return isLocallyRateLimited(remoteAddress, category);
    }

    private boolean isRedisRateLimited(String remoteAddress, String category) {
        String key = KEY_PREFIX + category + ":" + hashAddress(remoteAddress);
        try {
            Long attempts = redisTemplate.orElseThrow().execute(INCREMENT_SCRIPT, List.of(key),
                Long.toString(WINDOW_MILLIS));
            if (attempts == null) {
                throw new SharedStateUnavailableException("Redis did not return the authentication attempt count.");
            }
            return attempts > MAX_ATTEMPTS;
        } catch (DataAccessException ex) {
            throw new SharedStateUnavailableException("Redis is unavailable for authentication rate limiting.", ex);
        }
    }

    private synchronized boolean isLocallyRateLimited(String remoteAddress, String category) {
        long now = System.nanoTime();
        String key = String.valueOf(remoteAddress) + "|" + category;
        AttemptWindow current = attemptsByAddress.get(key);
        if (current == null || now - current.startedAtNanos() >= WINDOW_NANOS) {
            if (current == null && attemptsByAddress.size() >= MAX_TRACKED_ADDRESSES) {
                removeExpiredWindows(now);
                if (attemptsByAddress.size() >= MAX_TRACKED_ADDRESSES) {
                    return true;
                }
            }
            attemptsByAddress.put(key, new AttemptWindow(now, 1));
            return false;
        }
        if (current.attempts() >= MAX_ATTEMPTS) {
            return true;
        }
        attemptsByAddress.put(key, new AttemptWindow(current.startedAtNanos(), current.attempts() + 1));
        return false;
    }

    private String rateLimitCategory(String path) {
        if ("/login".equals(path) || "/api/usuarios/login".equals(path)) {
            return "user-login";
        }
        if ("/admin/login".equals(path) || "/admin/verificar-codigo".equals(path)) {
            return "admin-login";
        }
        return "registration";
    }

    private void removeExpiredWindows(long now) {
        Iterator<AttemptWindow> iterator = attemptsByAddress.values().iterator();
        while (iterator.hasNext()) {
            if (now - iterator.next().startedAtNanos() >= WINDOW_NANOS) {
                iterator.remove();
            }
        }
    }

    private String hashAddress(String remoteAddress) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(String.valueOf(remoteAddress).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is required for authentication rate-limit keys.", ex);
        }
    }

    private record AttemptWindow(long startedAtNanos, int attempts) {
    }
}
