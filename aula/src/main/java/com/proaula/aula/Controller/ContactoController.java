package com.proaula.aula.Controller;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.ui.Model;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

import com.proaula.aula.Entity.ContactoMensaje;
import com.proaula.aula.Service.ContactoMensajeService;
import com.proaula.aula.dto.ContactoMensajeDto;

@Controller
@RequestMapping("/contacto")
public class ContactoController {
    private static final Logger logger = LoggerFactory.getLogger(ContactoController.class);

    @Autowired
    private ContactoMensajeService contactoMensajeService;

    @GetMapping
    public String mostrarFormularioContacto(Authentication authentication) {
        if (authentication != null && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken)) {
            return "redirect:/contacto_usuario";
        }
        return "redirect:/contacto_public";
    }

    @PostMapping
    @Transactional
    public String guardarMensaje(@Valid @ModelAttribute("contactoMensaje") ContactoMensajeDto contactoMensajeDto,
                                 BindingResult bindingResult,
                                 Model model,
                                 RedirectAttributes redirectAttrs,
                                 HttpServletResponse response,
                                 Authentication authentication) {
        boolean authenticated = authentication != null && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken);
        if (bindingResult.hasErrors()) {
            if (response != null) {
                response.setStatus(HttpStatus.BAD_REQUEST.value());
            }
            model.addAttribute("error", "Revisa los campos obligatorios e ingresa un correo válido.");
            return authenticated ? "Usuario/contacto" : "Usuario/index_3_public";
        }

        try {
            ContactoMensaje contactoMensaje = contactoMensajeDto.toEntity();
            contactoMensajeService.guardarMensaje(contactoMensaje);
            redirectAttrs.addFlashAttribute("mensaje",
                "Gracias por tu mensaje. Nos pondremos en contacto contigo pronto.");
        } catch (DataAccessException ex) {
            logger.error("No se pudo guardar el mensaje de contacto.", ex);
            redirectAttrs.addFlashAttribute("error",
                "No fue posible enviar tu mensaje en este momento. Inténtalo de nuevo.");
        }

        return authenticated ? "redirect:/contacto_usuario" : "redirect:/contacto_public";
    }

    @GetMapping("/mensajes")
    public String verMensajes(Model model, @org.springframework.web.bind.annotation.RequestParam(value = "q", required = false) String q) {
        if (q != null && !q.trim().isEmpty()) {
            model.addAttribute("mensajes", contactoMensajeService.searchMensajes(q));
            model.addAttribute("busqueda", q);
        } else {
            model.addAttribute("mensajes", contactoMensajeService.getAllMensajes());
            model.addAttribute("busqueda", "");
        }
        return "Admin/lista_textos";
    }
}
