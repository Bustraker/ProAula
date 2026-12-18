package com.proaula.aula.Controller;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;
import org.springframework.web.servlet.mvc.support.RedirectAttributesModelMap;

import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Service.BusService;
import com.proaula.aula.Service.RutaService;
import com.proaula.aula.exception.AulaException;

@Controller
public class BusController {
    private static final String VIEW_REGISTRO_BUSES = "Admin/registro_de_buses";
    private static final String VIEW_ACTUALIZAR_BUSES = "Admin/actualizarbuses";
    private static final String ATTR_ERROR = "error";
    private static final String ATTR_MENSAJE = "mensaje";

    @Autowired
    private BusService busService;
    @Autowired
    private RutaService rutaService;

    // Vistas para administración (templates/Admin/*)
    @GetMapping("/registro-buses")
    public String registroBuses(Model model) {
        if (!model.containsAttribute("bus")) {
            model.addAttribute("bus", new Bus());
        }
        model.addAttribute("rutas", rutaService.getAllRutas());
        return VIEW_REGISTRO_BUSES;
    }

    @PostMapping("/registro-buses")
    public String registrarBus(@Valid @ModelAttribute("bus") Bus bus,
                               BindingResult bindingResult,
                               Model model,
                               RedirectAttributes redirectAttributes,
                               HttpServletResponse response) {
        if (bindingResult.hasErrors()) {
            return renderRegisterError(model, response, HttpStatus.BAD_REQUEST,
                "Revisa la placa y el modelo ingresados.");
        }
        if (busService.existsByPlaca(bus.getPlaca())) {
            bindingResult.rejectValue("placa", "duplicate.placa", "Ya existe un bus registrado con esa placa.");
            return renderRegisterError(model, response, HttpStatus.CONFLICT,
                "Ya existe un bus registrado con esa placa.");
        }

        try {
            Bus nuevoBus = new Bus();
            nuevoBus.setPlaca(bus.getPlaca());
            nuevoBus.setModelo(bus.getModelo());
            nuevoBus.setAccesibleMovilidadReducida(bus.getAccesibleMovilidadReducida());
            if (bus.getRuta() != null && bus.getRuta().getId() != null) {
                var rutaAsociada = rutaService.getRutaById(bus.getRuta().getId());
                if (rutaAsociada == null) {
                    return renderRegisterError(model, response, HttpStatus.BAD_REQUEST,
                        "La ruta seleccionada no existe.");
                }
                nuevoBus.setRuta(rutaAsociada);
            }
            busService.saveBus(nuevoBus);
            redirectAttributes.addFlashAttribute(ATTR_MENSAJE, "Bus registrado correctamente.");
            return "redirect:/index_2";
        } catch (DataIntegrityViolationException ex) {
            bindingResult.rejectValue("placa", "duplicate.placa", "Ya existe un bus registrado con esa placa.");
            return renderRegisterError(model, response, HttpStatus.CONFLICT,
                "Ya existe un bus registrado con esa placa o código interno.");
        }
    }

    @GetMapping("/actualizarbuses")
    public String actualizarBuses(Model model) {
        model.addAttribute("buses", busService.getAllBuses());
        return VIEW_ACTUALIZAR_BUSES;
    }

    @GetMapping("/actualizar-bus/{id}")
    public String mostrarBusParaActualizar(@PathVariable Long id,
                                           Model model,
                                           RedirectAttributes redirectAttributes) {
        Bus bus = busService.getBusById(id);
        if (bus == null) {
            redirectAttributes.addFlashAttribute(ATTR_ERROR, "No se encontró el bus solicitado.");
            return "redirect:/actualizarbuses";
        }
        model.addAttribute("buses", busService.getAllBuses());
        model.addAttribute("bus", bus);
        return VIEW_ACTUALIZAR_BUSES;
    }

    @PostMapping("/actualizar-bus/{id}")
    public String actualizarBus(@PathVariable Long id,
                                @Valid @ModelAttribute("bus") Bus bus,
                                BindingResult bindingResult,
                                Model model,
                                RedirectAttributes redirectAttributes,
                                HttpServletResponse response) {
        Bus busExistente = busService.getBusById(id);
        if (busExistente == null) {
            redirectAttributes.addFlashAttribute(ATTR_ERROR, "No se encontró el bus que intentas actualizar.");
            return "redirect:/actualizarbuses";
        }
        if (bindingResult.hasErrors()) {
            preserveBusDisplayDetails(busExistente, bus);
            return renderEditError(model, response, HttpStatus.BAD_REQUEST,
                "Revisa la placa y el modelo ingresados.");
        }
        if (busService.existsByPlacaExcludingId(bus.getPlaca(), id)) {
            bindingResult.rejectValue("placa", "duplicate.placa", "Ya existe otro bus con esa placa.");
            preserveBusDisplayDetails(busExistente, bus);
            return renderEditError(model, response, HttpStatus.CONFLICT,
                "Ya existe otro bus registrado con esa placa.");
        }

        busExistente.setPlaca(bus.getPlaca());
        busExistente.setModelo(bus.getModelo());
        busExistente.setAccesibleMovilidadReducida(bus.getAccesibleMovilidadReducida());
        try {
            busService.saveBus(busExistente);
            redirectAttributes.addFlashAttribute(ATTR_MENSAJE, "Bus actualizado correctamente.");
            return "redirect:/index_2";
        } catch (DataIntegrityViolationException ex) {
            bindingResult.rejectValue("placa", "duplicate.placa", "Ya existe otro bus con esa placa.");
            preserveBusDisplayDetails(busExistente, bus);
            return renderEditError(model, response, HttpStatus.CONFLICT,
                "Ya existe otro bus registrado con esa placa.");
        }
    }

    public String actualizarBus(Long id, Bus bus) {
        return actualizarBus(
            id,
            bus,
            new BeanPropertyBindingResult(bus, "bus"),
            new org.springframework.ui.ExtendedModelMap(),
            new RedirectAttributesModelMap(),
            null);
    }

    @GetMapping("/eliminarbuses")
    public String eliminarBuses(Model model) {
        model.addAttribute("buses", busService.getAllBuses());
        return "Admin/eliminarbuses";
    }

    @PostMapping("/eliminar-buses")
    public String eliminarBus(@RequestParam(required = false) Long busId,
                              RedirectAttributes redirectAttributes) {
        if (busId == null) {
            redirectAttributes.addFlashAttribute(ATTR_ERROR, "Selecciona una unidad válida para retirar.");
            return "redirect:/eliminarbuses";
        }
        try {
            busService.deleteBus(busId);
            redirectAttributes.addFlashAttribute(ATTR_MENSAJE, "Bus eliminado correctamente.");
            return "redirect:/index_2";
        } catch (AulaException ex) {
            redirectAttributes.addFlashAttribute(ATTR_ERROR, ex.getMessage());
            return "redirect:/eliminarbuses";
        }
    }

    private String renderRegisterError(Model model, HttpServletResponse response, HttpStatus status, String message) {
        if (response != null) {
            response.setStatus(status.value());
        }
        model.addAttribute("rutas", rutaService.getAllRutas());
        model.addAttribute(ATTR_ERROR, message);
        return VIEW_REGISTRO_BUSES;
    }

    private String renderEditError(Model model, HttpServletResponse response, HttpStatus status, String message) {
        if (response != null) {
            response.setStatus(status.value());
        }
        model.addAttribute("buses", busService.getAllBuses());
        model.addAttribute(ATTR_ERROR, message);
        return VIEW_ACTUALIZAR_BUSES;
    }

    private void preserveBusDisplayDetails(Bus existente, Bus formBus) {
        formBus.setId(existente.getId());
        formBus.setColor(existente.getColor());
        formBus.setRuta(existente.getRuta());
    }
}