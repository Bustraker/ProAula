package com.proaula.aula.Controller;

import org.springframework.stereotype.Controller;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.validation.BindingResult;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import com.proaula.aula.exception.AulaException;
import java.util.List;
import java.util.Comparator;
import java.util.Locale;
import java.util.regex.Pattern;
import java.nio.charset.StandardCharsets;

import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Entity.ContactoMensaje;
import com.proaula.aula.Entity.Usuario;
import com.proaula.aula.Entity.Viaje;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.dto.ContactoMensajeDto;
import com.proaula.aula.dto.BusConsultaDto;
import com.proaula.aula.dto.UsuarioFormDto;
import com.proaula.aula.Service.AvisoFavoritoService;
import com.proaula.aula.Service.BusService;
import com.proaula.aula.Service.ContactoMensajeService;
import com.proaula.aula.Service.FavoritoService;
import com.proaula.aula.Service.LegalConsentService;
import com.proaula.aula.Service.RutaService;
import com.proaula.aula.Service.TrayectoFavoritoService;
import com.proaula.aula.Service.UsuarioService;
import com.proaula.aula.Service.ViajeService;

@Controller
public class HomeController {
    private static final Logger log = LoggerFactory.getLogger(HomeController.class);
    private static final String MODEL_ATTR_USUARIO = "usuario";
    private static final Pattern NAME_PATTERN = Pattern.compile("^[\\p{L}\\p{M}][\\p{L}\\p{M} .'-]*$");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final String MODEL_ATTR_ERROR = "error";
    private static final String VIEW_REGISTRO_MEJORADO = "registro-mejorado";
    private static final String ROLE_ADMIN = "ROLE_ADMIN";
    private static final String ROLE_USER = "ROLE_USER";
    private static final String MODEL_ATTR_CONTACTO_MENSAJE = "contactoMensaje";
    private static final String MODEL_ATTR_MENSAJE = "mensaje";
    private static final String MODEL_ATTR_BUSES = "buses";
    private static final String VIEW_ADMIN_GESTIONAR_USUARIOS = "Admin/gestionar_usuarios";
    private static final String VIEW_USUARIO_INDEX_3 = "Usuario/index_3";
    private static final String VIEW_USUARIO_VIAJAR = "Usuario/viajar";
    private static final String VIEW_USUARIO_CONTACTO = "Usuario/contacto";
    private static final String VIEW_USUARIO_HISTORIAL = "Usuario/historial";
    private static final String VIEW_USUARIO_INDEX_3_PUBLIC = "Usuario/index_3_public";
    private static final String REDIRECT_GESTIONAR_USUARIOS = "redirect:/gestionar-usuarios";

    private final BusService busService;
    private final RutaService rutaService;
    private final UsuarioService usuarioService;
    private final ViajeService viajeService;
    private final UsuarioRepository usuarioRepository;
    private final ContactoMensajeService contactoMensajeService;
    private final FavoritoService favoritoService;
    private final AvisoFavoritoService avisoFavoritoService;
    private final TrayectoFavoritoService trayectoFavoritoService;
    private final LegalConsentService legalConsentService;
    private final String adminApproverEmail;

    public HomeController(BusService busService,
                          RutaService rutaService,
                          UsuarioService usuarioService,
                          ViajeService viajeService,
                          UsuarioRepository usuarioRepository,
                          ContactoMensajeService contactoMensajeService,
                          FavoritoService favoritoService,
                          AvisoFavoritoService avisoFavoritoService,
                          TrayectoFavoritoService trayectoFavoritoService,
                          LegalConsentService legalConsentService,
                          @Value("${app.admin.approver-email:}") String adminApproverEmail) {
        this.busService = busService;
        this.rutaService = rutaService;
        this.usuarioService = usuarioService;
        this.viajeService = viajeService;
        this.usuarioRepository = usuarioRepository;
        this.contactoMensajeService = contactoMensajeService;
        this.favoritoService = favoritoService;
        this.avisoFavoritoService = avisoFavoritoService;
        this.trayectoFavoritoService = trayectoFavoritoService;
        this.legalConsentService = legalConsentService;
        this.adminApproverEmail = adminApproverEmail;
    }

    @GetMapping("/")
    public String index() {
        return "index";
    }

    @GetMapping({"/inicio-de-sesion-mejorado.html", "/inicio-de-sesion-mejorado", "/inicio_de_sesion"})
    public String login(Model model) {
        model.addAttribute(MODEL_ATTR_USUARIO, new UsuarioFormDto());
        model.addAttribute("legalVersion", LegalConsentService.CURRENT_VERSION);
        return "inicio-de-sesion-mejorado";
    }

    @GetMapping({"/registro-mejorado.html", "/registro-mejorado", "/registro"})
    public String registro(Model model) {
        model.addAttribute(MODEL_ATTR_USUARIO, new UsuarioFormDto());
        model.addAttribute("legalVersion", LegalConsentService.CURRENT_VERSION);
        return VIEW_REGISTRO_MEJORADO;
    }

    @PostMapping("/registro")
    @Transactional
    public String registrar(@Valid @ModelAttribute("usuarioForm") UsuarioFormDto usuarioForm,
                           BindingResult bindingResult,
                           @RequestParam(required = false) String passwordConfirm,
                           @RequestParam(required = false) Boolean terminos,
                           @RequestParam(required = false) Boolean mayorEdad,
                           @RequestParam(required = false) String legalVersion,
                           HttpServletResponse response,
                           Model model) {
        model.addAttribute("legalVersion", LegalConsentService.CURRENT_VERSION);
        if (bindingResult.hasErrors()) {
            model.addAttribute(MODEL_ATTR_ERROR, "Revisa los datos ingresados y corrige los campos marcados.");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        if (passwordConfirm == null || !usuarioForm.getPassword().equals(passwordConfirm)) {
            model.addAttribute(MODEL_ATTR_ERROR, "Las contraseñas no coinciden.");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        if (usuarioForm.getPassword().getBytes(StandardCharsets.UTF_8).length > 72) {
            model.addAttribute(MODEL_ATTR_ERROR, "La contraseña no puede superar 72 bytes en UTF-8.");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        if (!Boolean.TRUE.equals(terminos)) {
            model.addAttribute(MODEL_ATTR_ERROR,
                "Debes aceptar los Términos, la Política de privacidad y el tratamiento descrito para registrarte.");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        if (!Boolean.TRUE.equals(mayorEdad)) {
            model.addAttribute(MODEL_ATTR_ERROR, "Debes confirmar que tienes al menos 18 años para crear una cuenta.");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        if (!LegalConsentService.CURRENT_VERSION.equals(legalVersion)) {
            model.addAttribute(MODEL_ATTR_ERROR,
                "La información legal cambió. Recarga la página y vuelve a aceptar antes de registrarte.");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        if (usuarioService.findByUsername(usuarioForm.getUsername()) != null) {
            model.addAttribute(MODEL_ATTR_ERROR, "El nombre de usuario ya está en uso");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        if (usuarioRepository.findByEmail(usuarioForm.getEmail()) != null) {
            model.addAttribute(MODEL_ATTR_ERROR, "El email ya está registrado");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        Usuario usuario = new Usuario();
        usuario.setUsername(usuarioForm.getUsername());
        usuario.setPassword(usuarioForm.getPassword());
        usuario.setNombres(usuarioForm.getNombres().trim());
        usuario.setApellidos(usuarioForm.getApellidos().trim());
        usuario.setEmail(usuarioForm.getEmail());
        usuario.setProvider("LOCAL");
        usuario.setProviderId(null);

        usuario.setRole(ROLE_USER);

        try {
            Usuario creado = usuarioService.register(usuario);
            legalConsentService.recordAcceptance(creado, legalVersion, true, "REGISTRATION");
        } catch (DataIntegrityViolationException ex) {
            if (response != null) {
                response.setStatus(HttpStatus.CONFLICT.value());
            }
            model.addAttribute(MODEL_ATTR_ERROR, "El nombre de usuario o correo electrónico ya está registrado.");
            model.addAttribute(MODEL_ATTR_USUARIO, usuarioForm);
            return VIEW_REGISTRO_MEJORADO;
        }

        return "redirect:/inicio-de-sesion-mejorado?registrado=true";
    }

    @GetMapping("/index_3")
    public String index3(Model model, Authentication authentication) {
        String username = authentication.getName();
        Usuario usuario = usuarioService.findByUsername(username);

        if (usuario == null) {
            return "redirect:/inicio-de-sesion-mejorado?error=usuario_no_encontrado";
        }

        model.addAttribute(MODEL_ATTR_USUARIO, usuario);
        model.addAttribute("totalRutas", rutaService.count());
        model.addAttribute("rutasPopulares", rutaService.findTop4ByOrderByNombre());
        model.addAttribute("viajesRealizados", 0);
        model.addAttribute("proximoViaje", "--");
        model.addAttribute("busesActivos", rutaService.countActiveBuses());
        model.addAttribute(MODEL_ATTR_CONTACTO_MENSAJE, new ContactoMensaje());
        model.addAttribute("favoritos", favoritoService.listar(username));
        model.addAttribute("favoritosTitulo", "Tus favoritos");
        model.addAttribute("avisosFavoritos", avisoFavoritoService.listar(usuario.getId()));
        model.addAttribute("avisosFavoritosNoLeidos", avisoFavoritoService.contarNoLeidos(usuario.getId()));
        model.addAttribute("trayectosFavoritos", trayectoFavoritoService.listar(username));

        return VIEW_USUARIO_INDEX_3;
    }

    @GetMapping({"/public_index_3", "/index_3_public"})
    public String publicIndex3(Model model) {
        model.addAttribute(MODEL_ATTR_USUARIO, null);
        model.addAttribute(MODEL_ATTR_CONTACTO_MENSAJE, new ContactoMensaje());
        return VIEW_USUARIO_INDEX_3_PUBLIC;
    }

    @GetMapping("/viajar")
    public String viajar(Model model) {
        model.addAttribute(MODEL_ATTR_USUARIO, new UsuarioFormDto());
        return VIEW_USUARIO_VIAJAR;
    }

    @GetMapping("/contacto_usuario")
    public String contactoUsuario(Model model) {
        model.addAttribute(MODEL_ATTR_CONTACTO_MENSAJE, new ContactoMensajeDto());
        model.addAttribute(MODEL_ATTR_USUARIO, new UsuarioFormDto());
        return VIEW_USUARIO_CONTACTO;
    }

    @PostMapping("/contacto_usuario")
    public String contactoUsuarioSubmit(@Valid @ModelAttribute(MODEL_ATTR_CONTACTO_MENSAJE) ContactoMensajeDto contactoMensajeDto,
                                        BindingResult bindingResult,
                                        Model model,
                                        HttpServletResponse response) {
        model.addAttribute(MODEL_ATTR_USUARIO, new UsuarioFormDto());
        if (bindingResult.hasErrors()) {
            if (response != null) {
                response.setStatus(HttpStatus.BAD_REQUEST.value());
            }
            model.addAttribute(MODEL_ATTR_ERROR, "Revisa los campos del formulario e ingresa un correo válido.");
            return VIEW_USUARIO_CONTACTO;
        }

        try {
            contactoMensajeService.guardarMensaje(contactoMensajeDto.toEntity());
            model.addAttribute(MODEL_ATTR_MENSAJE, "Gracias por tu mensaje. Nos pondremos en contacto contigo pronto.");
            model.addAttribute(MODEL_ATTR_CONTACTO_MENSAJE, new ContactoMensajeDto());
        } catch (DataAccessException ex) {
            log.error("Error guardando mensaje de contacto de usuario.", ex);
            if (response != null) {
                response.setStatus(HttpStatus.INTERNAL_SERVER_ERROR.value());
            }
            model.addAttribute(MODEL_ATTR_ERROR, "No se pudo enviar tu mensaje en este momento. Inténtalo de nuevo.");
        }
        return VIEW_USUARIO_CONTACTO;
    }

    @GetMapping("/tarifas")
    public String tarifasYHorarios() {
        return "Usuario/tarifas_Y_horarios";
    }

    @GetMapping("/viajar_public")
    public String viajarPublic(Model model) {
        return "Usuario/viajar_public";
    }

    @GetMapping("/contacto_public")
    public String contactoPublic(Model model) {
        model.addAttribute(MODEL_ATTR_CONTACTO_MENSAJE, new ContactoMensajeDto());
        return VIEW_USUARIO_INDEX_3_PUBLIC;
    }

    @PostMapping("/contacto_public")
    public String contactoPublicPost(@Valid @ModelAttribute(MODEL_ATTR_CONTACTO_MENSAJE) ContactoMensajeDto contactoMensajeDto,
                                     BindingResult bindingResult,
                                     Model model,
                                     HttpServletResponse response) {
        if (bindingResult.hasErrors()) {
            if (response != null) {
                response.setStatus(HttpStatus.BAD_REQUEST.value());
            }
            model.addAttribute(MODEL_ATTR_ERROR, "Por favor completa todos los campos del contacto con un correo válido.");
            return VIEW_USUARIO_INDEX_3_PUBLIC;
        }

        try {
            contactoMensajeService.guardarMensaje(contactoMensajeDto.toEntity());
            model.addAttribute(MODEL_ATTR_MENSAJE, "Gracias por tu consulta. Nos pondremos en contacto pronto.");
            model.addAttribute(MODEL_ATTR_CONTACTO_MENSAJE, new ContactoMensajeDto());
        } catch (DataAccessException ex) {
            log.error("Error guardando mensaje de contacto público.", ex);
            if (response != null) {
                response.setStatus(HttpStatus.INTERNAL_SERVER_ERROR.value());
            }
            model.addAttribute(MODEL_ATTR_ERROR, "No se pudo registrar tu consulta en este momento. Inténtalo de nuevo.");
        }
        return VIEW_USUARIO_INDEX_3_PUBLIC;
    }

    @GetMapping("/gestionar-usuarios")
    public String gestionarUsuarios(@RequestParam(value = "buscar", defaultValue = "") String buscar,
                                    Authentication authentication,
                                    Model model) {
        model.addAttribute("isAdminApprover", isConfiguredAdminApprover(authentication));
        return prepararGestionUsuarios(buscar, model);
    }

    private boolean isConfiguredAdminApprover(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()
                || adminApproverEmail == null || adminApproverEmail.isBlank()) {
            return false;
        }

        String username = authentication.getName();
        Usuario user = usuarioService.findByUsername(username);
        return usuarioService.isAdminUser(username) && user != null && user.getEmail() != null
                && user.getEmail().equalsIgnoreCase(adminApproverEmail);
    }

    private String prepararGestionUsuarios(String buscar, Model model) {
        List<Usuario> cuentas = usuarioService.getAllUsuarios();
        String consulta = buscar == null ? "" : buscar.trim();
        List<Usuario> coincidencias = cuentas;

        if (!consulta.isEmpty()) {
            String consultaNormalizada = consulta.toLowerCase(Locale.ROOT);
            coincidencias = cuentas.stream()
                    .filter(usuario -> contieneTexto(usuario.getNombres(), consultaNormalizada)
                            || contieneTexto(usuario.getApellidos(), consultaNormalizada)
                            || contieneTexto(usuario.getEmail(), consultaNormalizada)
                            || contieneTexto(usuario.getUsername(), consultaNormalizada)
                            || contieneTexto(usuario.getRole(), consultaNormalizada))
                    .toList();
        }

        Comparator<Usuario> porNombre = Comparator
                .comparing((Usuario usuario) -> usuario.getNombres(), Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                .thenComparing(usuario -> usuario.getApellidos(), Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));
        List<Usuario> administradores = coincidencias.stream()
                .filter(usuario -> usuario.getRole() != null && usuario.getRole().equalsIgnoreCase(ROLE_ADMIN))
                .sorted(porNombre)
                .toList();
        List<Usuario> usuarios = coincidencias.stream()
                .filter(usuario -> usuario.getRole() == null || !usuario.getRole().equalsIgnoreCase(ROLE_ADMIN))
                .sorted(porNombre)
                .toList();
        long totalAdministradores = cuentas.stream()
                .filter(usuario -> usuario.getRole() != null && usuario.getRole().equalsIgnoreCase(ROLE_ADMIN))
                .count();

        model.addAttribute("administradores", administradores);
        model.addAttribute("usuarios", usuarios);
        model.addAttribute("buscar", consulta);
        model.addAttribute("totalCuentas", cuentas.size());
        model.addAttribute("totalCoincidencias", coincidencias.size());
        model.addAttribute("totalAdministradores", totalAdministradores);
        model.addAttribute("totalUsuarios", cuentas.size() - totalAdministradores);
        return VIEW_ADMIN_GESTIONAR_USUARIOS;
    }

    private boolean contieneTexto(String valor, String consultaNormalizada) {
        return valor != null && valor.toLowerCase(Locale.ROOT).contains(consultaNormalizada);
    }

    private boolean isProtectedApproverAccount(Usuario target) {
        return target != null && isApproverEmailValue(target.getEmail());
    }

    private boolean isApproverEmailValue(String email) {
        return email != null && !email.isBlank()
                && adminApproverEmail != null && !adminApproverEmail.isBlank()
                && adminApproverEmail.trim().equalsIgnoreCase(email.trim());
    }

    private String validateAdminEditableName(String rawValue, String label) {
        if (rawValue == null) {
            return null;
        }
        String trimmed = rawValue.trim();
        if (trimmed.isEmpty() || trimmed.length() > 80 || !NAME_PATTERN.matcher(trimmed).matches()) {
            return null;
        }
        return trimmed;
    }

    private String validateAdminEditableEmail(String rawEmail) {
        if (rawEmail == null) {
            return null;
        }
        String trimmed = rawEmail.trim();
        if (trimmed.isEmpty() || trimmed.length() > 254 || !EMAIL_PATTERN.matcher(trimmed).matches()) {
            return null;
        }
        return trimmed;
    }

    @GetMapping("/editar-usuario/{id}")
    public String editarUsuario(@PathVariable Long id, Authentication authentication, Model model) {
        Usuario usuario = usuarioService.getUsuarioById(id);
        if (usuario == null) {
            return REDIRECT_GESTIONAR_USUARIOS;
        }
        if (isProtectedApproverAccount(usuario) && !isConfiguredAdminApprover(authentication)) {
            throw new AccessDeniedException(
                "Solo el administrador aprobador configurado puede modificar esta cuenta.");
        }
        model.addAttribute("isAdminApprover", isConfiguredAdminApprover(authentication));
        model.addAttribute(MODEL_ATTR_USUARIO, usuario);
        return "Admin/editar_usuario";
    }

    @PostMapping("/eliminar-usuario/{id}")
    public String eliminarUsuario(@PathVariable Long id,
                                  Authentication authentication,
                                  org.springframework.web.servlet.mvc.support.RedirectAttributes redirectAttrs) {
        Usuario u = usuarioService.getUsuarioById(id);
        if (u != null) {
            if (isProtectedApproverAccount(u)) {
                if (!isConfiguredAdminApprover(authentication)) {
                    throw new AccessDeniedException(
                        "Solo el administrador aprobador configurado puede gestionar esta cuenta.");
                }
                redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR,
                    "No puedes eliminar la cuenta del administrador aprobador configurado.");
            } else if (authentication != null && u.getUsername() != null
                    && u.getUsername().equalsIgnoreCase(authentication.getName())) {
                redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR,
                    "No puedes eliminar tu propia cuenta mientras mantienes la sesión iniciada.");
            } else if (usuarioService.hasRelatedRecords(id)) {
                redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR,
                    "No se puede eliminar el usuario porque conserva historial o datos relacionados.");
            } else {
                usuarioService.deleteById(id);
                redirectAttrs.addFlashAttribute(MODEL_ATTR_MENSAJE, "Usuario eliminado correctamente.");
            }
        } else {
            redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR, "Usuario no encontrado.");
        }
        return REDIRECT_GESTIONAR_USUARIOS;
    }

    @PostMapping("/actualizar-usuario")
    public String actualizarUsuario(@ModelAttribute UsuarioFormDto usuarioForm,
                                    @RequestParam(required = false) String newPassword,
                                    Authentication authentication,
                                    Model model,
                                    org.springframework.web.servlet.mvc.support.RedirectAttributes redirectAttrs) {
        if (usuarioForm.getId() == null) {
            String view = gestionarUsuarios("", authentication, model);
            model.addAttribute(MODEL_ATTR_ERROR, "Usuario no encontrado.");
            return view;
        }
        Usuario existente = usuarioService.getUsuarioById(usuarioForm.getId());
        if (existente == null) {
            String view = gestionarUsuarios("", authentication, model);
            model.addAttribute(MODEL_ATTR_ERROR, "Usuario no encontrado.");
            return view;
        }
        boolean approverActor = isConfiguredAdminApprover(authentication);
        if ((isProtectedApproverAccount(existente) || isApproverEmailValue(usuarioForm.getEmail()))
                && !approverActor) {
            throw new AccessDeniedException(
                "Solo el administrador aprobador configurado puede modificar esta cuenta o asignar ese correo.");
        }
        if (isProtectedApproverAccount(existente) && !isApproverEmailValue(usuarioForm.getEmail())) {
            redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR,
                "No puedes cambiar el correo de la cuenta aprobadora configurada.");
            return "redirect:/editar-usuario/" + existente.getId();
        }

        String nombresLimpios = validateAdminEditableName(usuarioForm.getNombres(), "Los nombres");
        String apellidosLimpios = validateAdminEditableName(usuarioForm.getApellidos(), "Los apellidos");
        String emailLimpio = validateAdminEditableEmail(usuarioForm.getEmail());
        if (nombresLimpios == null || apellidosLimpios == null || emailLimpio == null) {
            redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR,
                "Los nombres, apellidos y correo deben tener un formato válido.");
            return "redirect:/editar-usuario/" + existente.getId();
        }

        Usuario datosActualizados = new Usuario();
        datosActualizados.setNombres(nombresLimpios);
        datosActualizados.setApellidos(apellidosLimpios);
        datosActualizados.setEmail(emailLimpio);
        try {
            usuarioService.updateUsuarioWithOptionalPassword(existente.getId(), datosActualizados, newPassword);
            redirectAttrs.addFlashAttribute(MODEL_ATTR_MENSAJE, "Usuario actualizado correctamente.");
            return REDIRECT_GESTIONAR_USUARIOS;
        } catch (IllegalArgumentException | AulaException ex) {
            redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR, ex.getMessage());
            return "redirect:/editar-usuario/" + existente.getId();
        } catch (DataIntegrityViolationException ex) {
            redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR,
                "Ese correo electrónico ya pertenece a otra cuenta registrada.");
            return "redirect:/editar-usuario/" + existente.getId();
        }
    }

    @GetMapping("/reportes")
    public String reportes(@RequestParam(value = "buscar", defaultValue = "") String buscar, Model model) {
        List<Bus> todosLosBuses = busService.getAllBuses();
        List<Bus> buses = todosLosBuses;
        String termino = buscar == null ? "" : buscar.trim();

        if (!termino.isEmpty()) {
            String terminoNormalizado = termino.toLowerCase(Locale.ROOT);
            buses = todosLosBuses.stream()
                    .filter(bus -> (bus.getPlaca() != null
                            && bus.getPlaca().toLowerCase(Locale.ROOT).contains(terminoNormalizado))
                            || (bus.getModelo() != null
                            && bus.getModelo().toLowerCase(Locale.ROOT).contains(terminoNormalizado)))
                    .toList();
        }

        long totalBuses = todosLosBuses.size();
        long totalUsuarios = usuarioService.count();
        long totalRutas = rutaService.count();

        model.addAttribute("totalBuses", totalBuses);
        model.addAttribute(MODEL_ATTR_BUSES, buses);
        model.addAttribute("totalRutas", totalRutas);
        model.addAttribute("totalUsuarios", totalUsuarios);
        model.addAttribute("resultadosBuses", buses.size());
        model.addAttribute("buscar", termino);
        return "Admin/reportes";
    }

    @GetMapping("/consultas")
    public String consultas(Model model) {
        List<BusConsultaDto> buses = busService.getBusConsultations();
        long rutasConBuses = buses.stream()
                .map(bus -> bus.getRutaNombre())
                .filter(nombre -> nombre != null && !nombre.isBlank())
                .distinct()
                .count();
        long barriosCubiertos = buses.stream()
                .flatMap(bus -> bus.getBarrios().stream())
                .distinct()
                .count();
        model.addAttribute("autenticado", true);
        model.addAttribute(MODEL_ATTR_BUSES, buses);
        model.addAttribute("totalBuses", buses.size());
        model.addAttribute("rutasConBuses", rutasConBuses);
        model.addAttribute("barriosCubiertos", barriosCubiertos);
        return "Usuario/consultas";
    }

    @GetMapping("/historial")
    public String historial(Model model, org.springframework.security.core.Authentication authentication) {
        String username = authentication != null ? authentication.getName() : null;
        Usuario usuario = username != null ? usuarioService.findByUsername(username) : null;
        model.addAttribute(MODEL_ATTR_USUARIO, usuario);
        addHistorySummary(model, username);
        return VIEW_USUARIO_HISTORIAL;
    }

    @GetMapping("/historial/{id}")
    public String historialDetalle(@PathVariable Long id, Model model, org.springframework.security.core.Authentication authentication) {
        String username = authentication != null ? authentication.getName() : null;
        Usuario usuario = username != null ? usuarioService.findByUsername(username) : null;
        model.addAttribute(MODEL_ATTR_USUARIO, usuario);
        addHistorySummary(model, username);

        model.addAttribute("detalleId", id);
        Viaje viaje = username != null ? viajeService.getViajeDetalle(id, username) : null;
        if (viaje == null) {
            model.addAttribute("detalleEncontrado", false);
            model.addAttribute("detalleMensaje", "No se encontró el viaje o no tienes permiso para verlo.");
        } else {
            model.addAttribute("detalleEncontrado", true);
            model.addAttribute("detalleMensaje", "Detalle del viaje '" + viaje.getNombreRuta() + "' cargado correctamente.");
        }

        return VIEW_USUARIO_HISTORIAL;
    }

    private void addHistorySummary(Model model, String username) {
        List<Viaje> viajes = username != null
                ? viajeService.getViajesByUsername(username)
                : java.util.Collections.emptyList();
        model.addAttribute("viajes", viajes);
        model.addAttribute("viajesTotal", viajes.size());
        model.addAttribute("viajesCompletados", countViajesWithStatus(viajes, "Completado"));
        model.addAttribute("viajesPendientes", countViajesWithStatus(viajes, "Pendiente"));
        model.addAttribute("viajesCancelados", countViajesWithStatus(viajes, "Cancelado"));
    }

    private long countViajesWithStatus(List<Viaje> viajes, String estado) {
        return viajes.stream()
                .filter(viaje -> viaje.getEstado() != null && estado.equalsIgnoreCase(viaje.getEstado().trim()))
                .count();
    }

    @GetMapping("/mensajes_contacto")
    public String mensajesContacto(Model model) {
        List<ContactoMensaje> mensajes = contactoMensajeService.getAllMensajes();
        model.addAttribute("mensajes", mensajes);
        return "Admin/lista_mensajes";
    }

    @PostMapping("/eliminar_mensaje/{id}")
    public String eliminarMensaje(@PathVariable Long id, org.springframework.web.servlet.mvc.support.RedirectAttributes redirectAttrs) {
        if (contactoMensajeService.getMensajeById(id) == null) {
            redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR, "No se encontró el mensaje solicitado.");
            return "redirect:/mensajes_contacto";
        }
        try {
            contactoMensajeService.deleteMensaje(id);
            redirectAttrs.addFlashAttribute(MODEL_ATTR_MENSAJE, "Mensaje eliminado correctamente.");
        } catch (DataAccessException ex) {
            log.error("No se pudo eliminar el mensaje {}.", id, ex);
            redirectAttrs.addFlashAttribute(MODEL_ATTR_ERROR, "No se pudo eliminar el mensaje. Inténtalo nuevamente.");
        }
        return "redirect:/mensajes_contacto";
    }

    @GetMapping("/privacidad")
    public String privacidad() { return "privacidad"; }

    @GetMapping("/privacidad.html")
    public String privacidadHtml() { return "privacidad"; }

    @GetMapping("/terminos")
    public String terminos() { return "terminos"; }

    @GetMapping("/terminos.html")
    public String terminosHtml() { return "terminos"; }
}
