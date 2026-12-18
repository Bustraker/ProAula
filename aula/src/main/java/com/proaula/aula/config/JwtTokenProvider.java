package com.proaula.aula.config;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.util.Collection;
import java.util.Date;
import java.util.stream.Collectors;

@Component
public class JwtTokenProvider {

    private static final String CLAIM_TOKEN_VERSION = "ver";

    private final Key key;
    private final long expirationMs;

    public JwtTokenProvider(
            @Value("${jwt.secret}") String secret,
            @Value("${jwt.expiration-ms}") long expirationMs) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.expirationMs = expirationMs;
    }

    public String generateToken(Authentication authentication) {
        return generateToken(authentication, 0);
    }

    public String generateToken(Authentication authentication, int tokenVersion) {
        String username = authentication.getName();
        Collection<? extends GrantedAuthority> authorities = authentication.getAuthorities();
        return generateToken(username, authorities, tokenVersion);
    }

    public String generateTokenFromUsername(String username, Collection<? extends GrantedAuthority> authorities) {
        return generateToken(username, authorities, 0);
    }

    public String generateTokenFromUsername(String username,
                                            Collection<? extends GrantedAuthority> authorities,
                                            int tokenVersion) {
        return generateToken(username, authorities, tokenVersion);
    }

    private String generateToken(String username,
                                 Collection<? extends GrantedAuthority> authorities,
                                 int tokenVersion) {
        String authoritiesString = authorities.stream()
                .map(GrantedAuthority::getAuthority)
                .collect(Collectors.joining(","));

        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + expirationMs);

        return Jwts.builder()
                .setSubject(username)
                .claim("roles", authoritiesString)
                .claim(CLAIM_TOKEN_VERSION, tokenVersion)
                .setIssuedAt(now)
                .setExpiration(expiryDate)
                .signWith(key, SignatureAlgorithm.HS256)
                .compact();
    }

    public String getUsernameFromJwt(String token) {
        Claims claims = parseClaims(token);
        return claims.getSubject();
    }

    public int getTokenVersionFromJwt(String token) {
        Claims claims = parseClaims(token);
        Number version = claims.get(CLAIM_TOKEN_VERSION, Number.class);
        return version == null ? -1 : version.intValue();
    }

    private Claims parseClaims(String token) {
        return Jwts.parserBuilder()
                .setSigningKey(key)
                .build()
                .parseClaimsJws(token)
                .getBody();
    }

    public boolean validateToken(String token) {
        try {
            parseClaims(token);
            return true;
        } catch (Exception ex) {
            return false;
        }
    }
}
