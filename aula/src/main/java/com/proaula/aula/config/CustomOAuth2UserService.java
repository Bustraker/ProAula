package com.proaula.aula.config;

import java.util.Locale;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.time.Duration;
import java.io.IOException;
import java.io.Serial;
import java.io.Serializable;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClientException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;

import com.proaula.aula.Entity.Usuario;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.Service.UsuarioService;

@Service
public class CustomOAuth2UserService extends DefaultOAuth2UserService {

    private static final Logger log = LoggerFactory.getLogger(CustomOAuth2UserService.class);
    private static final String PROVIDER_GOOGLE = "google";
    private static final String PROVIDER_GITHUB = "github";
    private static final String ATTRIBUTE_EMAIL = "email";
    private static final int MAX_USERNAME_GENERATION_ATTEMPTS = 100;

    private final UsuarioRepository usuarioRepository;
    private final UsuarioService usuarioService;

    public CustomOAuth2UserService(UsuarioRepository usuarioRepository, UsuarioService usuarioService) {
        this.usuarioRepository = usuarioRepository;
        this.usuarioService = usuarioService;
    }

    @Override
    @Transactional
    public OAuth2User loadUser(OAuth2UserRequest userRequest) throws OAuth2AuthenticationException {
        OAuth2User oauth2User = super.loadUser(userRequest);
        return processOAuth2User(userRequest, oauth2User);
    }

    @Transactional
    public OidcUser loadOidcUser(OidcUserRequest userRequest) {
        OidcUser oidcUser = new OidcUserService().loadUser(userRequest);
        OAuth2User localUser = processOAuth2User(userRequest, oidcUser);
        return new LocalOidcUser(oidcUser, localUser);
    }

    OAuth2User processOAuth2User(OAuth2UserRequest userRequest, OAuth2User oauth2User) {
        String registrationId = userRequest.getClientRegistration().getRegistrationId().toLowerCase(Locale.ROOT);
        String email = getProviderEmail(userRequest, oauth2User, registrationId);

        if (email == null || email.isBlank()) {
            throw new OAuth2AuthenticationException(
                "El proveedor OAuth2 no devolvió un correo electrónico utilizable");
        }

        String providerId = getProviderId(oauth2User, registrationId);
        if (providerId == null || providerId.isBlank()) {
            throw new OAuth2AuthenticationException(
                "El proveedor OAuth2 no devolvió un identificador de cuenta válido");
        }
        Usuario usuario = usuarioRepository.findByProviderAndProviderId(
            registrationId.toUpperCase(Locale.ROOT), providerId);
        if (usuario == null) {
            usuario = usuarioRepository.findByEmail(email);
            if (usuario != null) {
                if (!usuario.isEmailVerified()) {
                    throw new OAuth2AuthenticationException(
                        "El correo ya está registrado pero aún no ha sido verificado. Revisa tu correo o inicia sesión con la cuenta local.");
                }
                throw new OAuth2AuthenticationException(
                    "El correo ya pertenece a otra cuenta; inicia sesión con esa cuenta antes de vincular un proveedor externo");
            }
            if (usuarioRepository.existsByEmail(email)) {
                if (!isProviderEmailVerified(oauth2User, registrationId)) {
                    throw new OAuth2AuthenticationException(
                        "El correo ya está registrado pero aún no ha sido verificado. Revisa tu correo o inicia sesión con la cuenta local.");
                }
                throw new OAuth2AuthenticationException(
                    "El correo ya pertenece a otra cuenta; inicia sesión con esa cuenta antes de vincular un proveedor externo");
            }
        }
        if (usuario == null) {
            usuario = createUsuarioFromOAuth2User(oauth2User, registrationId, email);
        } else {
            if (!email.equalsIgnoreCase(usuario.getEmail())
                    && usuarioRepository.existsByEmail(email)) {
                throw new OAuth2AuthenticationException(
                    "El correo verificado ya está asociado a otra cuenta");
            }
            usuario.setProvider(registrationId.toUpperCase(Locale.ROOT));
            usuario.setProviderId(providerId);
            usuario.setEmail(email);
            usuarioRepository.save(usuario);
        }

        Map<String, Object> attributes = new HashMap<>(oauth2User.getAttributes());
        attributes.put("username", usuario.getUsername());
        attributes.put("sub", usuario.getUsername());
        Set<GrantedAuthority> authorities = new HashSet<>(oauth2User.getAuthorities());
        if (usuario.getRoles().isEmpty()) {
            authorities.add(new SimpleGrantedAuthority(normalizarRol(usuario.getRole())));
        } else {
            usuario.getRoles().stream()
                .map(rol -> normalizarRol(rol.getNombre()))
                .map(SimpleGrantedAuthority::new)
                .forEach(authorities::add);
        }
        return new DefaultOAuth2User(authorities, attributes, "username");
    }

    private String normalizarRol(String role) {
        String normalized = role == null || role.isBlank() ? "ROLE_USER" : role.trim().toUpperCase(Locale.ROOT);
        return normalized.startsWith("ROLE_") ? normalized : "ROLE_" + normalized;
    }

    private Usuario createUsuarioFromOAuth2User(OAuth2User oauth2User, String registrationId, String email) {
        Usuario usuario = new Usuario();
        usuario.setProvider(registrationId.toUpperCase(Locale.ROOT));
        usuario.setProviderId(getProviderId(oauth2User, registrationId));
        usuario.setEmail(email);
        usuario.setUsername(generateUsername(email));
        usuario.setPassword(UUID.randomUUID().toString());
        usuario.setRole("ROLE_USER");
        usuario.setEmailVerified(isProviderEmailVerified(oauth2User, registrationId));
        usuario.setPasswordSetupRequired(true);
        usuario.setNombres(getFirstName(oauth2User, registrationId));
        usuario.setApellidos(getLastName(oauth2User, registrationId));
        return usuarioService.register(usuario);
    }

    private String generateUsername(String email) {
        String prefix = email.contains("@") ? email.substring(0, email.indexOf('@')) : email;
        prefix = prefix.replaceAll("[^A-Za-z0-9]", "");
        if (prefix.isBlank()) {
            prefix = "user";
        } else if (prefix.length() < 4) {
            prefix = "user" + prefix;
        }

        for (int suffix = 0; suffix < MAX_USERNAME_GENERATION_ATTEMPTS; suffix++) {
            String suffixText = suffix == 0 ? "" : Integer.toString(suffix);
            int maxPrefixLength = 20 - suffixText.length();
            String truncatedPrefix = prefix.substring(0, Math.min(prefix.length(), maxPrefixLength));
            String username = truncatedPrefix + suffixText;
            if (!usuarioRepository.existsByUsernameIgnoreCase(username)) {
                return username;
            }
        }
        throw new OAuth2AuthenticationException(new OAuth2Error(
            "username_generation_failed",
            "No fue posible asignar un nombre de usuario único a la cuenta externa",
            null));
    }

    private String getProviderEmail(OAuth2UserRequest userRequest, OAuth2User user, String registrationId) {
        String email = user.getAttribute(ATTRIBUTE_EMAIL);
        if (PROVIDER_GITHUB.equals(registrationId)) {
            email = fetchGithubEmail(userRequest);
        } else if (PROVIDER_GOOGLE.equals(registrationId)) {
            if (!Boolean.TRUE.equals(user.getAttribute("email_verified"))) {
                return null;
            }
        } else if ("discord".equals(registrationId)) {
            if (!Boolean.TRUE.equals(user.getAttribute("verified"))) {
                return null;
            }
        } else if (!"facebook".equals(registrationId)) {
            return null;
        }
        return email == null ? null : email.trim().toLowerCase(Locale.ROOT);
    }

    private String getProviderId(OAuth2User user, String registrationId) {
        if (PROVIDER_GOOGLE.equals(registrationId)) {
            return user.getAttribute("sub");
        }
        Object providerId = user.getAttribute("id");
        return providerId == null ? null : providerId.toString();
    }

    private String getFirstName(OAuth2User user, String registrationId) {
        if (PROVIDER_GOOGLE.equals(registrationId)) {
            return nonBlankOrDefault(user.getAttribute("given_name"), "Usuario");
        }
        if ("discord".equals(registrationId)) {
            String displayName = user.getAttribute("global_name");
            if (displayName == null || displayName.isBlank()) {
                displayName = user.getAttribute("username");
            }
            return nonBlankOrDefault(displayName, "Usuario");
        }
        String name = user.getAttribute("name");
        if (name != null && name.contains(" ")) {
            return name.substring(0, name.lastIndexOf(' '));
        }
        return nonBlankOrDefault(name, "Usuario");
    }

    private String getLastName(OAuth2User user, String registrationId) {
        if (PROVIDER_GOOGLE.equals(registrationId)) {
            return nonBlankOrDefault(user.getAttribute("family_name"), "No especificado");
        }
        String name = user.getAttribute("name");
        if (name != null && name.contains(" ")) {
            return name.substring(name.lastIndexOf(' ') + 1);
        }
        return "No especificado";
    }

    private boolean isProviderEmailVerified(OAuth2User oauth2User, String registrationId) {
        if (PROVIDER_GOOGLE.equals(registrationId)) {
            return Boolean.TRUE.equals(oauth2User.getAttribute("email_verified"));
        }
        if (PROVIDER_GITHUB.equals(registrationId)) {
            return true;
        }
        return Boolean.TRUE.equals(oauth2User.getAttribute("verified"));
    }

    private String nonBlankOrDefault(String value, String defaultValue) {
        return value == null || value.isBlank() ? defaultValue : value.trim();
    }

    private String fetchGithubEmail(OAuth2UserRequest userRequest) {
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setBearerAuth(userRequest.getAccessToken().getTokenValue());
            headers.setAccept(List.of(MediaType.APPLICATION_JSON));
            SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
            requestFactory.setConnectTimeout(Duration.ofSeconds(3));
            requestFactory.setReadTimeout(Duration.ofSeconds(5));
            ResponseEntity<String> response = new RestTemplate(requestFactory).exchange(
                "https://api.github.com/user/emails", HttpMethod.GET,
                new HttpEntity<>(headers), String.class);
            String body = response.getBody();
            if (body == null || body.isBlank()) {
                return null;
            }
            List<Map<String, Object>> emails = new ObjectMapper().readValue(
                    body, new TypeReference<List<Map<String, Object>>>() {});
            for (Map<String, Object> entry : emails) {
                if (Boolean.TRUE.equals(entry.get("primary"))
                        && Boolean.TRUE.equals(entry.get("verified"))) {
                    return (String) entry.get("email");
                }
            }
            return emails.stream()
                    .filter(entry -> Boolean.TRUE.equals(entry.get("verified")))
                    .map(entry -> (String) entry.get("email"))
                    .filter(email -> email != null && !email.isBlank())
                    .findFirst().orElse(null);
        } catch (IOException | RestClientException exception) {
            log.warn("No se pudo verificar el correo de GitHub durante el inicio OAuth2", exception);
            throw new OAuth2AuthenticationException(
                "No se pudo verificar el correo electrónico de GitHub");
        }
    }

    static final class LocalOidcUser implements OidcUser, Serializable {
        @Serial
        private static final long serialVersionUID = 1L;

        private final OidcUser delegate;
        private final OAuth2User localUser;

        LocalOidcUser(OidcUser delegate, OAuth2User localUser) {
            this.delegate = delegate;
            this.localUser = localUser;
        }

        @Override public Map<String, Object> getAttributes() { return localUser.getAttributes(); }
        @Override public Collection<? extends org.springframework.security.core.GrantedAuthority> getAuthorities() { return localUser.getAuthorities(); }
        @Override public String getName() { return localUser.getName(); }
        @Override public Map<String, Object> getClaims() { return delegate.getClaims(); }
        @Override public OidcUserInfo getUserInfo() { return delegate.getUserInfo(); }
        @Override public OidcIdToken getIdToken() { return delegate.getIdToken(); }
    }
}
