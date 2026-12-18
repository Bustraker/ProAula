package com.proaula.aula.Controller;

import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Entity.Ruta;
import com.proaula.aula.Service.BusService;
import com.proaula.aula.Service.RutaService;
import com.proaula.aula.exception.AulaException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.ui.ExtendedModelMap;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.web.servlet.mvc.support.RedirectAttributesModelMap;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BusControllerTest {

    @Mock
    private BusService busService;

    @Mock
    private RutaService rutaService;

    @InjectMocks
    private BusController busController;

    @Test
    void actualizarBusCambiaIdentificacionYConservaDatosOperativosExistentes() {
        Ruta ruta = new Ruta();
        ruta.setId(7L);
        ruta.setNombre("Centro - Manga");

        Bus existente = new Bus();
        existente.setId(12L);
        existente.setPlaca("ABC-123");
        existente.setModelo("Modelo anterior");
        existente.setColor("Azul");
        existente.setConductor("Ana Pérez");
        existente.setRuta(ruta);

        Bus formulario = new Bus();
        formulario.setPlaca("XYZ-987");
        formulario.setModelo("Modelo actualizado");
        formulario.setAccesibleMovilidadReducida(true);

        when(busService.getBusById(12L)).thenReturn(existente);

        String resultado = busController.actualizarBus(12L, formulario);

        assertThat(resultado).isEqualTo("redirect:/index_2");
        assertThat(existente.getPlaca()).isEqualTo("XYZ-987");
        assertThat(existente.getModelo()).isEqualTo("Modelo actualizado");
        assertThat(existente.getAccesibleMovilidadReducida()).isTrue();
        assertThat(existente.getColor()).isEqualTo("Azul");
        assertThat(existente.getConductor()).isEqualTo("Anónimo");
        assertThat(existente.getRuta()).isSameAs(ruta);
        verify(busService).saveBus(existente);
    }

    @Test
    void actualizarBusInexistenteRedirigeAlDirectorioSinLanzarExcepcion() {
        Bus formulario = new Bus();
        formulario.setPlaca("ABC-123");
        formulario.setModelo("Bus Urbano");
        when(busService.getBusById(99L)).thenReturn(null);
        RedirectAttributesModelMap redirectAttrs = new RedirectAttributesModelMap();

        String view = busController.actualizarBus(
            99L, formulario, new BeanPropertyBindingResult(formulario, "bus"),
            new ExtendedModelMap(), redirectAttrs, new MockHttpServletResponse());

        assertThat(view).isEqualTo("redirect:/actualizarbuses");
        assertThat(redirectAttrs.getFlashAttributes().get("error")).isNotNull();
        verify(busService, never()).saveBus(any());
    }

    @Test
    void registrarBusConPlacaDuplicadaDevuelveConflictoSinGuardar() {
        Bus formulario = new Bus();
        formulario.setPlaca("ABC-123");
        formulario.setModelo("Bus Urbano");
        when(busService.existsByPlaca("ABC-123")).thenReturn(true);
        when(rutaService.getAllRutas()).thenReturn(List.of());
        BeanPropertyBindingResult binding = new BeanPropertyBindingResult(formulario, "bus");
        MockHttpServletResponse response = new MockHttpServletResponse();

        String view = busController.registrarBus(
            formulario, binding, new ExtendedModelMap(), new RedirectAttributesModelMap(), response);

        assertThat(view).isEqualTo("Admin/registro_de_buses");
        assertThat(response.getStatus()).isEqualTo(409);
        assertThat(binding.hasFieldErrors("placa")).isTrue();
        verify(busService, never()).saveBus(any());
    }

    @Test
    void mostrarBusParaActualizarInexistenteRedirigeConError() {
        when(busService.getBusById(77L)).thenReturn(null);
        RedirectAttributesModelMap redirectAttrs = new RedirectAttributesModelMap();

        String view = busController.mostrarBusParaActualizar(77L, new ExtendedModelMap(), redirectAttrs);

        assertThat(view).isEqualTo("redirect:/actualizarbuses");
        assertThat(redirectAttrs.getFlashAttributes().get("error")).isNotNull();
    }

    @Test
    void eliminarBusEnUsoCapturaAulaExceptionYRedirigeConError() {
        doThrow(new AulaException("En uso", "RESOURCE_IN_USE")).when(busService).deleteBus(5L);
        RedirectAttributesModelMap redirectAttrs = new RedirectAttributesModelMap();

        String view = busController.eliminarBus(5L, redirectAttrs);

        assertThat(view).isEqualTo("redirect:/eliminarbuses");
        assertThat(redirectAttrs.getFlashAttributes().get("error")).isEqualTo("En uso");
    }
}
