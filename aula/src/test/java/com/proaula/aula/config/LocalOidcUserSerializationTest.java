package com.proaula.aula.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.ObjectInputStream;
import java.io.ObjectOutputStream;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;

class LocalOidcUserSerializationTest {
    @Test
    void serializesOidcPrincipalsForRedisBackedSessions() throws Exception {
        var authorities = List.of(new SimpleGrantedAuthority("ROLE_USER"));
        Instant issuedAt = Instant.parse("2026-10-30T18:00:00Z");
        var idToken = new OidcIdToken("token", issuedAt, issuedAt.plusSeconds(600),
            Map.of("sub", "rider-1", "email", "rider@example.com"));
        var delegate = new DefaultOidcUser(authorities, idToken);
        var localUser = new DefaultOAuth2User(authorities, Map.of("username", "rider-1"), "username");
        var principal = new CustomOAuth2UserService.LocalOidcUser(delegate, localUser);
        var context = new SecurityContextImpl(
            new OAuth2AuthenticationToken(principal, authorities, "google"));

        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ObjectOutputStream output = new ObjectOutputStream(bytes)) {
            output.writeObject(context);
        }

        SecurityContextImpl restored;
        try (ObjectInputStream input = new ObjectInputStream(new ByteArrayInputStream(bytes.toByteArray()))) {
            restored = (SecurityContextImpl) input.readObject();
        }

        var restoredPrincipal = (CustomOAuth2UserService.LocalOidcUser)
            restored.getAuthentication().getPrincipal();
        assertThat(restoredPrincipal.getName()).isEqualTo("rider-1");
        assertThat(restored.getAuthentication().getAuthorities())
            .extracting("authority").containsExactly("ROLE_USER");
        assertThat(restoredPrincipal.getIdToken().getTokenValue()).isEqualTo("token");
    }
}
