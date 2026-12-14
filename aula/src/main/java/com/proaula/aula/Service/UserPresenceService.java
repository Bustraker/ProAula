package com.proaula.aula.Service;

import com.proaula.aula.exception.SharedStateUnavailableException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class UserPresenceService {
    private static final long ONLINE_THRESHOLD_MS = 60_000L;
    private static final String KEY_PREFIX = "bustraker:user-presence:";

    private final Map<Long, Long> lastActiveTimeByUserId = new ConcurrentHashMap<>();
    private final Optional<StringRedisTemplate> redisTemplate;

    @Autowired
    public UserPresenceService(
            @Value("${app.shared-state.redis-enabled:false}") boolean redisEnabled,
            ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
        this.redisTemplate = redisEnabled
            ? Optional.of(redisTemplateProvider.getObject())
            : Optional.empty();
    }

    public UserPresenceService() {
        this.redisTemplate = Optional.empty();
    }

    public void registrarActividad(Long usuarioId) {
        if (usuarioId != null) {
            long now = System.currentTimeMillis();
            if (redisTemplate.isPresent()) {
                try {
                    redisTemplate.get().opsForValue().set(
                        key(usuarioId),
                        Long.toString(now),
                        Duration.ofMillis(ONLINE_THRESHOLD_MS + 1_000));
                } catch (DataAccessException ex) {
                    throw unavailable(ex);
                }
            } else {
                lastActiveTimeByUserId.put(usuarioId, now);
            }
        }
    }

    public void registrarDesconexion(Long usuarioId) {
        if (usuarioId != null) {
            if (redisTemplate.isPresent()) {
                try {
                    redisTemplate.get().delete(key(usuarioId));
                } catch (DataAccessException ex) {
                    throw unavailable(ex);
                }
            } else {
                lastActiveTimeByUserId.remove(usuarioId);
            }
        }
    }

    public boolean estaEnLinea(Long usuarioId) {
        if (usuarioId == null) {
            return false;
        }
        Long lastSeen;
        if (redisTemplate.isPresent()) {
            try {
                String timestamp = redisTemplate.get().opsForValue().get(key(usuarioId));
                lastSeen = timestamp == null ? null : Long.valueOf(timestamp);
            } catch (DataAccessException ex) {
                throw unavailable(ex);
            } catch (NumberFormatException ex) {
                throw new SharedStateUnavailableException("Redis returned an invalid user presence timestamp.", ex);
            }
        } else {
            lastSeen = lastActiveTimeByUserId.get(usuarioId);
        }
        if (lastSeen == null) {
            return false;
        }
        return (System.currentTimeMillis() - lastSeen) <= ONLINE_THRESHOLD_MS;
    }

    private String key(Long usuarioId) {
        return KEY_PREFIX + usuarioId;
    }

    private SharedStateUnavailableException unavailable(DataAccessException ex) {
        return new SharedStateUnavailableException("Redis is unavailable for user presence.", ex);
    }
}
