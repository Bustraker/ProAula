package com.proaula.aula.Service;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

import com.proaula.aula.Entity.Usuario;
import com.proaula.aula.Entity.Rol;
import com.proaula.aula.Repository.RolRepository;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.Repository.ViajeRepository;
import com.proaula.aula.Repository.PasajeRepository;
import com.proaula.aula.Repository.NotificacionRepository;
import com.proaula.aula.Repository.ConductorRepository;
import com.proaula.aula.exception.AulaException;
import com.proaula.aula.exception.UsuarioNotFoundException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;

@Service
public class UsuarioService {
    private static final String DUMMY_BCRYPT_HASH =
        new BCryptPasswordEncoder().encode("bustraker-timing-shield-equalizer");

    @Autowired
    private UsuarioRepository usuarioRepository;

    @Autowired
    private BCryptPasswordEncoder passwordEncoder;

    @Autowired
    private RolRepository rolRepository;

    @Autowired
    private ViajeRepository viajeRepository;

    @Autowired
    private PasajeRepository pasajeRepository;

    @Autowired
    private NotificacionRepository notificacionRepository;

    @Autowired
    private ConductorRepository conductorRepository;

    // Registra usuario y encripta contraseña no hasheada
    // Normaliza rol a ROLE_USER o ROLE_ADMIN
    @Transactional
    public Usuario register(Usuario usuario) {
        usuario.setUsername(normalizarIdentificador(usuario.getUsername()));
        usuario.setEmail(normalizarIdentificador(usuario.getEmail()));
        if (usuario.getProvider() == null || usuario.getProvider().isBlank()) {
            usuario.setProvider("LOCAL");
        }
        if ("LOCAL".equalsIgnoreCase(usuario.getProvider()) && !usuario.isEmailVerified()) {
            usuario.setEmailVerified(true);
        }

        String role = usuario.getRole();
        if (role == null || role.trim().isEmpty()) {
            usuario.setRole("ROLE_USER");
        } else {
            role = role.trim().toUpperCase(Locale.ROOT);
            if (!role.startsWith("ROLE_")) {
                usuario.setRole("ROLE_" + role);
            } else {
                usuario.setRole(role);
            }
        }

        String password = usuario.getPassword();
        PasswordPolicy.validateNewPassword(password);
        usuario.setPassword(passwordEncoder.encode(password));

        String nombreRol = usuario.getRole();
        Rol rol = rolRepository.findByNombreIgnoreCase(nombreRol)
            .orElseGet(() -> {
                Rol nuevoRol = new Rol();
                nuevoRol.setNombre(nombreRol);
                return rolRepository.save(nuevoRol);
            });
        if (usuario.getRoles() == null) {
            usuario.setRoles(new HashSet<>());
        }
        usuario.getRoles().clear();
        usuario.getRoles().add(rol);

        return usuarioRepository.save(usuario);
    }

    public boolean isAdminUser(String username) {
        Usuario usuario = usuarioRepository.findByUsername(username);
        return usuario != null &&
               usuario.getRole() != null &&
               usuario.getRole().equalsIgnoreCase("ROLE_ADMIN");
    }

    public Usuario getAdminByUsername(String username) {
        Usuario usuario = usuarioRepository.findByUsername(username);
        if (usuario != null &&
            usuario.getRole() != null &&
            usuario.getRole().equalsIgnoreCase("ROLE_ADMIN")) {
            return usuario;
        }
        return null;
    }

    public Usuario login(String username, String password) {
        Usuario user = usuarioRepository.findByUsername(username);
        String candidateHash = user != null && user.getPassword() != null
            ? user.getPassword()
            : DUMMY_BCRYPT_HASH;
        boolean matches = passwordEncoder.matches(password == null ? "" : password, candidateHash);
        if (user == null) {
            throw new UsuarioNotFoundException(username);
        }
        if (!matches) {
            throw new AulaException("Contraseña incorrecta", "INVALID_PASSWORD");
        }
        return user;
    }

    public void verifyTimingEqualizer(String rawPassword) {
        passwordEncoder.matches(rawPassword == null ? "" : rawPassword, DUMMY_BCRYPT_HASH);
    }

    @Transactional
    public void revokeTokens(String username) {
        if (username == null || username.isBlank() || "anonymousUser".equalsIgnoreCase(username)) {
            return;
        }
        Usuario usuario = usuarioRepository.findByUsername(username);
        if (usuario == null) {
            return;
        }
        usuario.incrementTokenVersion();
        usuarioRepository.save(usuario);
    }

    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public List<Usuario> getAllUsuarios() {
        return usuarioRepository.findAllWithRoles();
    }

    /** Returns up to {@code limit} most recently created user accounts without loading the full table. */
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public List<Usuario> getRecentUsuarios(int limit) {
        int safeLimit = Math.max(1, limit);
        return usuarioRepository.findAll(
            org.springframework.data.domain.PageRequest.of(
                0,
                safeLimit,
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Order.desc("id"))
            )
        ).getContent();
    }

    public Usuario getUsuarioById(Long id) {
        return usuarioRepository.findById(id).orElse(null);
    }

    @Transactional
    public void deleteById(Long id) {
        if (id == null || !usuarioRepository.existsById(id)) {
            return;
        }
        if (hasRelatedRecords(id)) {
            throw new AulaException(
                "No se puede eliminar el usuario porque tiene viajes, pasajes, notificaciones o un perfil de conductor asociado.",
                "RESOURCE_IN_USE");
        }
        usuarioRepository.deleteById(id);
    }

    @Transactional(readOnly = true)
    public boolean hasRelatedRecords(Long id) {
        return id != null && (viajeRepository.existsByUsuario_Id(id)
                || pasajeRepository.existsByUsuario_Id(id)
                || notificacionRepository.existsByUsuario_Id(id)
                || conductorRepository.existsByUsuario_Id(id));
    }

    public Usuario findByUsername(String username) {
        return usuarioRepository.findByUsername(username);
    }

    public long count() {
        return usuarioRepository.count();
    }

    // Actualiza perfil básico sin cambiar rol o contraseña
    @Transactional
    public Usuario updateUsuario(Long id, Usuario usuarioDetails) {
        Usuario usuario = usuarioRepository.findById(id)
            .orElseThrow(() -> new RuntimeException("Usuario no encontrado con id: " + id));

        String emailNormalizado = normalizarIdentificador(usuarioDetails.getEmail());
        if (emailNormalizado == null || emailNormalizado.isBlank()
                || usuarioDetails.getNombres() == null || usuarioDetails.getNombres().isBlank()
                || usuarioDetails.getApellidos() == null || usuarioDetails.getApellidos().isBlank()) {
            throw new AulaException("Nombres, apellidos y correo son obligatorios", "VALIDATION_ERROR");
        }
        if (!emailNormalizado.equalsIgnoreCase(usuario.getEmail())
                && usuarioRepository.existsByEmail(emailNormalizado)) {
            throw new AulaException("El correo electrónico ya está registrado", "EMAIL_ALREADY_EXISTS");
        }
        usuario.setNombres(usuarioDetails.getNombres().trim());
        usuario.setApellidos(usuarioDetails.getApellidos().trim());
        usuario.setEmail(emailNormalizado);

        return usuarioRepository.save(usuario);
    }

    // Cambia y encripta contraseña existente
    @Transactional
    public Usuario changePassword(Long id, String newPassword) {
        PasswordPolicy.validateNewPassword(newPassword);
        Usuario usuario = usuarioRepository.findById(id)
            .orElseThrow(() -> new RuntimeException("Usuario no encontrado con id: " + id));

        usuario.setPassword(passwordEncoder.encode(newPassword));
        usuario.incrementTokenVersion();

        return usuarioRepository.save(usuario);
    }

    @Transactional
    public Usuario completePasswordSetup(String username, String newPassword) {
        PasswordPolicy.validateNewPassword(newPassword);
        Usuario usuario = usuarioRepository.findByUsername(username);
        if (usuario == null) {
            throw new UsuarioNotFoundException(username);
        }

        usuario.setPassword(passwordEncoder.encode(newPassword));
        usuario.setPasswordSetupRequired(false);
        usuario.incrementTokenVersion();
        return usuarioRepository.save(usuario);
    }

    /** Updates user details and optionally rotates the password in one atomic transaction. */
    @Transactional
    public Usuario updateUsuarioWithOptionalPassword(Long id, Usuario usuarioDetails, String newPassword) {
        Usuario updated = updateUsuario(id, usuarioDetails);
        if (newPassword != null && !newPassword.trim().isEmpty()) {
            updated = changePassword(id, newPassword);
        }
        return updated;
    }

    public boolean existsByUsername(String username) {
        return usuarioRepository.existsByUsername(username);
    }

    public boolean existsByEmail(String email) {
        return usuarioRepository.existsByEmail(email);
    }

    public Optional<Usuario> findByIdOptional(Long id) {
        return usuarioRepository.findById(id);
    }

    private String normalizarIdentificador(String value) {
        return value == null ? null : value.trim().toLowerCase(Locale.ROOT);
    }
}
