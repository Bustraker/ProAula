package com.proaula.aula.Controller;

import java.util.List;
import java.util.regex.Pattern;

import com.proaula.aula.Entity.Usuario;
import com.proaula.aula.Entity.Viaje;
import com.proaula.aula.Service.UsuarioService;
import com.proaula.aula.Service.ViajeService;
import com.proaula.aula.Service.LegalConsentService;
import com.proaula.aula.Service.PasswordPolicy;
import com.proaula.aula.exception.AulaException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

@Controller
public class PerfilController {

    private static final Logger log = LoggerFactory.getLogger(PerfilController.class);
    private static final Pattern NAME_PATTERN = Pattern.compile("^[\\p{L}\\p{M}][\\p{L}\\p{M} .'-]*$");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private final UsuarioService usuarioService;
    private final ViajeService viajeService;
    private final BCryptPasswordEncoder passwordEncoder;
    private final LegalConsentService legalConsentService;
    private final String adminApproverEmail;

    public PerfilController(UsuarioService usuarioService,
                            ViajeService viajeService,
                            BCryptPasswordEncoder passwordEncoder,
                            LegalConsentService legalConsentService) {
        this(usuarioService, viajeService, passwordEncoder, legalConsentService, "");
    }

    @Autowired
    public PerfilController(UsuarioService usuarioService,
                            ViajeService viajeService,
                            BCryptPasswordEncoder passwordEncoder,
                            LegalConsentService legalConsentService,
                            @Value("${app.admin.approver-email:}") String adminApproverEmail) {
        this.usuarioService = usuarioService;
        this.viajeService = viajeService;
        this.passwordEncoder = passwordEncoder;
        this.legalConsentService = legalConsentService;
        this.adminApproverEmail = adminApproverEmail;
    }

    @GetMapping("/perfil")
    public String perfil(Model model, Authentication authentication) {
        String username = authentication.getName();
        Usuario usuario = usuarioService.findByUsername(username);

        if (usuario == null) {
            return "redirect:/inicio-de-sesion-mejorado?error=usuario_no_encontrado";
        }

        List<Viaje> viajes = viajeService.getViajesByUsername(username);
        model.addAttribute("usuario", usuario);
        model.addAttribute("viajesTotal", viajes.size());
        model.addAttribute("viajesCompletados", viajes.stream()
                .filter(viaje -> viaje.getEstado() != null
                        && "Completado".equalsIgnoreCase(viaje.getEstado().trim()))
                .count());
        model.addAttribute("providerLabel", providerLabel(usuario.getProvider()));
        model.addAttribute("legalConsentCurrent", legalConsentService.hasCurrentConsent(username));

        return "perfil-usuario";
    }

    private String providerLabel(String provider) {
        if (provider == null || provider.isBlank() || "LOCAL".equalsIgnoreCase(provider)) {
            return "Cuenta local";
        }
        return switch (provider.toUpperCase(java.util.Locale.ROOT)) {
            case "GOOGLE" -> "Google";
            case "GITHUB" -> "GitHub";
            case "DISCORD" -> "Discord";
            case "FACEBOOK" -> "Facebook";
            default -> "Cuenta vinculada";
        };
    }

    @PostMapping("/perfil/actualizar")
    public String actualizarPerfil(@RequestParam(required = false) String nombres,
                                   @RequestParam(required = false) String apellidos,
                                   @RequestParam(required = false) String email,
                                   Authentication authentication,
                                   RedirectAttributes redirectAttributes) {
        try {
            String username = authentication.getName();
            Usuario usuario = usuarioService.findByUsername(username);

            if (usuario == null) {
                redirectAttributes.addFlashAttribute("error", "Usuario no encontrado");
                return "redirect:/perfil";
            }

            String cleanNombres = validatePersonName(nombres, "Los nombres");
            String cleanApellidos = validatePersonName(apellidos, "Los apellidos");
            String cleanEmail = validateEmail(email);

            boolean targetingReservedApproverEmail = adminApproverEmail != null && !adminApproverEmail.isBlank()
                && adminApproverEmail.trim().equalsIgnoreCase(cleanEmail);
            boolean keepingOwnApproverEmail = usuario.getEmail() != null
                && usuario.getEmail().trim().equalsIgnoreCase(cleanEmail);
            if (targetingReservedApproverEmail && !keepingOwnApproverEmail) {
                throw new IllegalArgumentException(
                    "Ese correo electrónico está reservado para el administrador aprobador configurado.");
            }

            // Usa updateUsuario() para evitar doble hash
            usuarioService.updateUsuario(usuario.getId(), buildUsuarioUpdate(cleanNombres, cleanApellidos, cleanEmail));

            redirectAttributes.addFlashAttribute("success", "Perfil actualizado exitosamente.");
        } catch (IllegalArgumentException | AulaException e) {
            redirectAttributes.addFlashAttribute("error", e.getMessage());
        } catch (DataIntegrityViolationException e) {
            log.warn("Conflicto de integridad al actualizar el perfil de usuario.", e);
            redirectAttributes.addFlashAttribute("error", "Ese correo electrónico ya se encuentra registrado en otra cuenta.");
        } catch (Exception e) {
            log.error("Error al actualizar el perfil", e);
            redirectAttributes.addFlashAttribute("error", "No se pudo actualizar el perfil. Inténtalo de nuevo.");
        }

        return "redirect:/perfil";
    }

    @PostMapping("/perfil/cambiar-password")
    public String cambiarPassword(@RequestParam(required = false) String passwordActual,
                                  @RequestParam(required = false) String passwordNuevo,
                                  @RequestParam(required = false) String passwordConfirmar,
                                  Authentication authentication,
                                  RedirectAttributes redirectAttributes) {
        try {
            String username = authentication.getName();
            Usuario usuario = usuarioService.findByUsername(username);

            if (usuario == null) {
                redirectAttributes.addFlashAttribute("error", "Usuario no encontrado");
                return "redirect:/perfil";
            }

            if (passwordActual == null || passwordActual.trim().isEmpty()) {
                redirectAttributes.addFlashAttribute("error", "La contraseña actual es requerida.");
                return "redirect:/perfil";
            }

            if (passwordNuevo == null || passwordNuevo.trim().isEmpty()) {
                redirectAttributes.addFlashAttribute("error", "La nueva contraseña es requerida.");
                return "redirect:/perfil";
            }

            if (!passwordEncoder.matches(passwordActual, usuario.getPassword())) {
                redirectAttributes.addFlashAttribute("error", "La contraseña actual es incorrecta.");
                return "redirect:/perfil";
            }

            if (!passwordNuevo.equals(passwordConfirmar)) {
                redirectAttributes.addFlashAttribute("error", "Las nuevas contraseñas no coinciden.");
                return "redirect:/perfil";
            }

            if (passwordEncoder.matches(passwordNuevo, usuario.getPassword())) {
                redirectAttributes.addFlashAttribute("error", "La nueva contraseña debe ser diferente a la actual.");
                return "redirect:/perfil";
            }

            if (!PasswordPolicy.isValidNewPassword(passwordNuevo)) {
                redirectAttributes.addFlashAttribute("error", PasswordPolicy.ERROR_MESSAGE);
                return "redirect:/perfil";
            }

            // Usa changePassword() para no re-encriptar doble
            usuarioService.changePassword(usuario.getId(), passwordNuevo);

            redirectAttributes.addFlashAttribute("success", "Contraseña cambiada exitosamente.");
        } catch (IllegalArgumentException | AulaException e) {
            redirectAttributes.addFlashAttribute("error", e.getMessage());
        } catch (Exception e) {
            log.error("Error al cambiar la contraseña", e);
            redirectAttributes.addFlashAttribute("error", "No se pudo cambiar la contraseña.");
        }

        return "redirect:/perfil";
    }

    private String validatePersonName(String rawValue, String label) {
        String trimmed = rawValue == null ? "" : rawValue.trim();
        if (trimmed.isEmpty()) {
            throw new IllegalArgumentException(label + " son obligatorios.");
        }
        if (trimmed.length() > 80) {
            throw new IllegalArgumentException(label + " no pueden superar 80 caracteres.");
        }
        if (!NAME_PATTERN.matcher(trimmed).matches()) {
            throw new IllegalArgumentException(label + " contienen caracteres no permitidos.");
        }
        return trimmed;
    }

    private String validateEmail(String rawEmail) {
        String trimmed = rawEmail == null ? "" : rawEmail.trim();
        if (trimmed.isEmpty() || trimmed.length() > 254 || !EMAIL_PATTERN.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("Ingresa un correo electrónico válido.");
        }
        return trimmed;
    }

    private Usuario buildUsuarioUpdate(String nombres, String apellidos, String email) {
        Usuario u = new Usuario();
        u.setNombres(nombres);
        u.setApellidos(apellidos);
        u.setEmail(email);
        return u;
    }
}
