package com.proaula.aula.Controller;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.proaula.aula.Service.BarrioService;
import com.proaula.aula.Service.RutaService;
import com.proaula.aula.Entity.Parada;
import com.proaula.aula.Entity.Ruta;
import com.proaula.aula.Entity.RutaParada;

@RestController
@RequestMapping("/api")
public class RutaRestController {
    private static final String CAMPO_NOMBRE = "nombre";
    private static final String CAMPO_BARRIOS = "barrios";

    private final RutaService rutaService;
    private final BarrioService barrioService;

    public RutaRestController(RutaService rutaService, BarrioService barrioService) {
        this.rutaService = rutaService;
        this.barrioService = barrioService;
    }
    
    // API REST para obtener rutas con coordenadas
    @GetMapping("/rutas-con-coordenadas")
    public ResponseEntity<List<Map<String, Object>>> obtenerRutasConCoordenadas(Authentication authentication) {
        boolean autenticado = authentication != null
            && authentication.isAuthenticated()
            && !(authentication instanceof AnonymousAuthenticationToken);
        List<Map<String, Object>> rutasConCoords = new ArrayList<>();
        List<Ruta> rutasActivas = rutaService.getRutasVerificadas().stream()
            .filter(ruta -> ruta.getEstado() == Ruta.Estado.ACTIVA)
            .toList();
        List<Long> rutaIds = rutasActivas.stream()
            .map(Ruta::getId)
            .filter(id -> id != null)
            .toList();
        Map<Long, EnumMap<RutaParada.Sentido, List<RutaParada>>> paradasAgrupadas =
            rutaService.getParadasAgrupadasPorRutas(rutaIds);

        rutasActivas.forEach(ruta -> {
            Map<String, Object> mapa = new HashMap<>();
            mapa.put("id", ruta.getId());
            mapa.put(CAMPO_NOMBRE, ruta.getNombre());
            mapa.put("origen", ruta.getOrigen());
            mapa.put("destino", ruta.getDestino());
            mapa.put("descripcion", ruta.getDescripcion());
            mapa.put("accesibleMovilidadReducida", ruta.getAccesibleMovilidadReducida());
            mapa.put("observacionesAccesibilidad", ruta.getObservacionesAccesibilidad());
            mapa.put(CAMPO_BARRIOS, ruta.getBarrios());
            mapa.put("barriosOrdenados", ruta.getBarriosOrdenados());
            mapa.put("ordenBarriosConfirmado", ruta.isOrdenBarriosConfirmado());
            mapa.put("horaAproximada", ruta.getHoraAproximada() != null ? ruta.getHoraAproximada().toString() : null);
            List<Map<String, Object>> paradas = new ArrayList<>();
            ruta.getParadas().stream()
                .filter(parada -> parada.getEstado() == Parada.Estado.ACTIVA)
                .sorted((primera, segunda) -> Integer.compare(
                    primera.getOrden() == null ? Integer.MAX_VALUE : primera.getOrden(),
                    segunda.getOrden() == null ? Integer.MAX_VALUE : segunda.getOrden()))
                .forEach(parada -> {
                    Map<String, Object> datosParada = new HashMap<>();
                    datosParada.put("id", parada.getId());
                    datosParada.put("nombre", parada.getNombre());
                    datosParada.put("ubicacion", parada.getUbicacion());
                    datosParada.put("referencia", parada.getReferencia());
                    datosParada.put("barrio", parada.getBarrio());
                    datosParada.put("orden", parada.getOrden());
                    datosParada.put("latitud", parada.getLatitud());
                    datosParada.put("longitud", parada.getLongitud());
                    datosParada.put("estado", parada.getEstado().name());
                    datosParada.put("accesibleMovilidadReducida", parada.getAccesibleMovilidadReducida());
                    datosParada.put("observacionesAccesibilidad", parada.getObservacionesAccesibilidad());
                    paradas.add(datosParada);
                });
            mapa.put("paradas", paradas);
            Map<RutaParada.Sentido, List<Map<String, Object>>> paradasPorSentido =
                new EnumMap<>(RutaParada.Sentido.class);
            EnumMap<RutaParada.Sentido, List<RutaParada>> relacionesDeRuta =
                paradasAgrupadas != null && ruta.getId() != null ? paradasAgrupadas.get(ruta.getId()) : null;
            boolean tieneParadasPorSentido = false;
            for (RutaParada.Sentido sentido : RutaParada.Sentido.values()) {
                List<RutaParada> relaciones = relacionesDeRuta != null
                    ? relacionesDeRuta.getOrDefault(sentido, List.of())
                    : List.of();
                tieneParadasPorSentido |= !relaciones.isEmpty();
                List<Map<String, Object>> paradasDelSentido = relaciones.stream()
                    .filter(relacion -> relacion.getParada().getEstado() == Parada.Estado.ACTIVA)
                    .map(relacion -> mapearParada(relacion.getParada(), relacion.getOrden()))
                    .collect(Collectors.toList());
                paradasPorSentido.put(sentido, paradasDelSentido);
            }
            if (!tieneParadasPorSentido) {
                paradasPorSentido.put(RutaParada.Sentido.IDA, paradas);
            }
            mapa.put("paradasPorSentido", paradasPorSentido);

            // Obtener coordenadas reales para cada barrio
            List<String> barriosCoordenadas = ruta.isOrdenBarriosConfirmado()
                ? ruta.getBarriosOrdenados()
                : ruta.getBarrios();
            Map<String, double[]> coords = barrioService.obtenerCoordenadas(barriosCoordenadas);
            mapa.put("coordenadasBarrios", coords);
            mapa.put("coordenadasEstimadas", barriosCoordenadas.stream()
                .filter(barrio -> !barrioService.tieneCoordenadaCatastral(barrio))
                .toList());

            List<Map<String, Object>> buses = new ArrayList<>();
            ruta.getBuses().forEach(bus -> {
                Map<String, Object> datosBus = new HashMap<>();
                datosBus.put("id", bus.getId());
                datosBus.put("placa", bus.getPlaca());
                datosBus.put("modelo", bus.getModelo());
                datosBus.put("color", bus.getColor());
                datosBus.put("accesibleMovilidadReducida", bus.getAccesibleMovilidadReducida());
                if (autenticado) {
                    datosBus.put("conductor", "Anónimo");
                }
                buses.add(datosBus);
            });
            mapa.put("buses", buses);
            
            rutasConCoords.add(mapa);
        });
        
        return ResponseEntity.ok(rutasConCoords);
    }
    
    // API REST para obtener todas las rutas
    @GetMapping("/rutas")
    public ResponseEntity<List<Map<String, Object>>> getAllRutas() {
        List<Map<String, Object>> rutas = new ArrayList<>();
        
        rutaService.getRutasVerificadas().stream()
            .filter(ruta -> ruta.getEstado() == Ruta.Estado.ACTIVA)
            .forEach(ruta -> {
            Map<String, Object> mapa = new HashMap<>();
            mapa.put("id", ruta.getId());
            mapa.put(CAMPO_NOMBRE, ruta.getNombre());
            mapa.put("origen", ruta.getOrigen());
            mapa.put("destino", ruta.getDestino());
            mapa.put("descripcion", ruta.getDescripcion());
            mapa.put("accesibleMovilidadReducida", ruta.getAccesibleMovilidadReducida());
            mapa.put("observacionesAccesibilidad", ruta.getObservacionesAccesibilidad());
            mapa.put(CAMPO_BARRIOS, ruta.getBarrios());
            mapa.put("barriosOrdenados", ruta.getBarriosOrdenados());
            mapa.put("ordenBarriosConfirmado", ruta.isOrdenBarriosConfirmado());
            mapa.put("horaAproximada", ruta.getHoraAproximada() != null ? ruta.getHoraAproximada().toString() : null);
            rutas.add(mapa);
        });
        
        return ResponseEntity.ok(rutas);
    }

    private Map<String, Object> mapearParada(Parada parada, Integer orden) {
        Map<String, Object> datos = new HashMap<>();
        datos.put("id", parada.getId());
        datos.put("nombre", parada.getNombre());
        datos.put("ubicacion", parada.getUbicacion());
        datos.put("referencia", parada.getReferencia());
        datos.put("barrio", parada.getBarrio());
        datos.put("orden", orden);
        datos.put("latitud", parada.getLatitud());
        datos.put("longitud", parada.getLongitud());
        datos.put("estado", parada.getEstado().name());
        datos.put("accesibleMovilidadReducida", parada.getAccesibleMovilidadReducida());
        datos.put("observacionesAccesibilidad", parada.getObservacionesAccesibilidad());
        return datos;
    }
}
