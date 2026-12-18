package com.proaula.aula.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.proaula.aula.Entity.Parada;
import com.proaula.aula.Entity.Ruta;
import com.proaula.aula.Entity.RutaParada;
import com.proaula.aula.Repository.RutaParadaRepository;
import com.proaula.aula.Repository.RutaRepository;
import com.proaula.aula.dto.LlegadaParadaEstimada;
import com.proaula.aula.dto.LlegadasRutaResponse;
import com.proaula.aula.dto.UbicacionBusEstimada;
import com.proaula.aula.dto.UbicacionBusReporteRequest;

@Service
public class LlegadaBusService {
    private static final Duration REPORT_TTL = Duration.ofSeconds(90);
    private static final Duration MIN_REPORT_INTERVAL = Duration.ofSeconds(5);
    private static final double MAX_ROUTE_DISTANCE_METERS = 250;
    private static final int MAX_REPORTS = 5000;
    private static final int MAX_ARRIVALS = 3;

    private final RutaRepository rutaRepository;
    private final RutaParadaRepository rutaParadaRepository;
    private final LiveLocationReportStore reportStore;
    private final Clock clock;

    @Autowired
    public LlegadaBusService(RutaRepository rutaRepository, RutaParadaRepository rutaParadaRepository,
                             LiveLocationReportStore reportStore) {
        this(rutaRepository, rutaParadaRepository, reportStore, Clock.systemUTC());
    }

    LlegadaBusService(RutaRepository rutaRepository, RutaParadaRepository rutaParadaRepository, Clock clock) {
        this(rutaRepository, rutaParadaRepository, new InMemoryLiveLocationReportStore(), clock);
    }

    LlegadaBusService(RutaRepository rutaRepository, RutaParadaRepository rutaParadaRepository,
                      LiveLocationReportStore reportStore, Clock clock) {
        this.rutaRepository = rutaRepository;
        this.rutaParadaRepository = rutaParadaRepository;
        this.reportStore = reportStore;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public LlegadasRutaResponse obtenerLlegadas(Long rutaId, RutaParada.Sentido sentido) {
        Instant ahora = clock.instant();
        eliminarReportesExpirados(ahora);
        Ruta ruta = obtenerRutaVerificada(rutaId);
        List<TrackStop> paradas = cargarParadas(rutaId, sentido);
        if (paradas.size() < 2) {
            return respuesta(ruta, sentido, "SIN_COORDENADAS",
                "La ruta necesita al menos dos paradas activas con coordenadas para estimar la ubicación; " +
                    "el recorrido seleccionado sigue visible.",
                null, 0, List.of());
        }

        List<LiveLocationReport> activos = reportesDeRuta(rutaId, sentido, ahora);
        if (activos.isEmpty()) {
            return respuesta(ruta, sentido, "SIN_REPORTES",
                "No hay reportes recientes de pasajeros en esta ruta; el recorrido seleccionado sigue visible.",
                null, 0, List.of());
        }

        UbicacionBusEstimada ubicacionEstimada = estimarUbicacion(activos, paradas);
        List<LlegadaParadaEstimada> llegadas = new ArrayList<>();
        Instant actualizadoEn = activos.stream().map(reporte -> reporte.actualizadoEn())
            .max(Comparator.naturalOrder()).orElse(null);
        for (TrackStop parada : paradas) {
            if (llegadas.size() >= MAX_ARRIVALS) {
                break;
            }
            List<ArrivalCandidate> candidatas = new ArrayList<>();
            for (LiveLocationReport reporte : activos) {
                Integer minutos = reporte.minutosHasta(parada.progresoMetros);
                if (minutos != null) {
                    candidatas.add(new ArrivalCandidate(minutos, reporte.confianza()));
                }
            }
            if (candidatas.isEmpty()) {
                continue;
            }
            ArrivalCandidate mejor = candidatas.stream()
                .min(Comparator.comparingInt(ArrivalCandidate::minutosMinimos))
                .orElseThrow();
            llegadas.add(new LlegadaParadaEstimada(
                parada.parada.getId(),
                parada.parada.getNombre(),
                parada.parada.getBarrio(),
                mejor.minutosMinimos,
                mejor.minutosMaximos,
                mejor.confianza));
        }

        if (llegadas.isEmpty()) {
            boolean movimientoValido = activos.stream().anyMatch(reporte -> reporte.tieneVelocidadValida());
            return respuesta(ruta, sentido,
                movimientoValido ? "SIN_PARADAS_PENDIENTES" : "SIN_VELOCIDAD",
                movimientoValido
                    ? "Hay movimiento reciente, pero no quedan paradas registradas por delante en este sentido."
                    : "Hay ubicación compartida, pero aún no hay suficientes reportes en movimiento para estimar llegadas.",
                actualizadoEn, activos.size(), List.of(), ubicacionEstimada);
        }
        return respuesta(ruta, sentido, "ESTIMADO",
            "Estimación orientativa basada en reportes GPS recientes. El tráfico y los desvíos pueden cambiarla.",
            actualizadoEn, activos.size(), llegadas, ubicacionEstimada);
    }

    public void reportarUbicacion(Long rutaId, RutaParada.Sentido sentido, String reportante,
                                  UbicacionBusReporteRequest ubicacion) {
        if (reportante == null || reportante.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Inicia sesión para compartir tu ubicación.");
        }
        Instant ahora = clock.instant();
        eliminarReportesExpirados(ahora);
        Ruta ruta = obtenerRutaVerificada(rutaId);
        List<TrackStop> paradas = cargarParadas(rutaId, sentido);
        if (paradas.size() < 2) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Esta ruta no tiene dos paradas activas con coordenadas registradas.");
        }
        if (ruta.getNombre() == null || ruta.getNombre().isBlank()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La ruta no tiene un nombre válido.");
        }
        String reportanteHash = hashReportante(reportante);
        String reportKey = claveReporte(rutaId, sentido, reportanteHash);
        Optional<LiveLocationReport> actualizado = reportStore.update(
            reportKey, ahora, REPORT_TTL, MAX_REPORTS, anterior -> {
                Projection projection = proyectar(ubicacion.latitud(), ubicacion.longitud(), paradas,
                    anterior == null ? null : anterior.progresoMetros());
                if (projection.distanciaMetros > MAX_ROUTE_DISTANCE_METERS + ubicacion.precisionMetros()) {
                    throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                        "La ubicación está demasiado lejos del recorrido registrado y no se compartió.");
                }
                if (anterior != null
                        && Duration.between(anterior.actualizadoEn(), ahora).compareTo(MIN_REPORT_INTERVAL) < 0) {
                    throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Espera unos segundos antes de compartir otra actualización.");
                }
                return anterior == null
                    ? LiveLocationReport.inicial(projection.progresoMetros, ahora)
                    : anterior.avanzar(projection.progresoMetros, ahora);
            });
        if (actualizado.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                "El servicio de reportes está temporalmente ocupado. Inténtalo más tarde.");
        }
    }

    public void detenerReportes(String reportante) {
        if (reportante != null && !reportante.isBlank()) {
            reportStore.removeBySuffix("|" + hashReportante(reportante));
        }
    }

    @Scheduled(fixedDelay = 30_000)
    public void limpiarReportesExpirados() {
        eliminarReportesExpirados(clock.instant());
    }

    private Ruta obtenerRutaVerificada(Long rutaId) {
        Ruta ruta = rutaRepository.findById(rutaId).orElseThrow(
            () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No se encontró la ruta solicitada."));
        if (!Boolean.TRUE.equals(ruta.getVerificada()) || !ruta.isOrdenBarriosConfirmado()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Solo se aceptan reportes para rutas verificadas y con sentido confirmado.");
        }
        if (ruta.getEstado() != Ruta.Estado.ACTIVA) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "La ruta no está activa y no puede recibir reportes de ubicación.");
        }
        return ruta;
    }

    private List<TrackStop> cargarParadas(Long rutaId, RutaParada.Sentido sentido) {
        List<RutaParada> relaciones = rutaParadaRepository
            .findByRutaIdAndSentidoOrderByOrdenAsc(rutaId, sentido);
        List<TrackStop> resultado = new ArrayList<>();
        double progreso = 0;
        TrackStop anterior = null;
        for (RutaParada relacion : relaciones) {
            Parada parada = relacion.getParada();
            if (parada == null || parada.getEstado() != Parada.Estado.ACTIVA) {
                continue;
            }
            if (parada.getLatitud() == null || parada.getLongitud() == null) {
                return List.of();
            }
            TrackStop punto = new TrackStop(parada, progreso);
            if (anterior != null) {
                progreso += distanciaMetros(anterior.parada.getLatitud(), anterior.parada.getLongitud(),
                    parada.getLatitud(), parada.getLongitud());
                punto = new TrackStop(parada, progreso);
            }
            resultado.add(punto);
            anterior = punto;
        }
        return resultado;
    }

    private List<LiveLocationReport> reportesDeRuta(Long rutaId, RutaParada.Sentido sentido, Instant ahora) {
        return reportStore.findByPrefix(prefijoReportes(rutaId, sentido), ahora, REPORT_TTL);
    }

    private void eliminarReportesExpirados(Instant ahora) {
        reportStore.removeExpired(ahora, REPORT_TTL);
    }

    private Projection proyectar(double latitud, double longitud, List<TrackStop> paradas, Double progresoAnterior) {
        Projection mejor = null;
        for (int indice = 1; indice < paradas.size(); indice++) {
            TrackStop inicio = paradas.get(indice - 1);
            TrackStop fin = paradas.get(indice);
            double latMedia = (inicio.parada.getLatitud() + fin.parada.getLatitud()) / 2;
            double escalaX = 111_320 * Math.cos(Math.toRadians(latMedia));
            double dx = (fin.parada.getLongitud() - inicio.parada.getLongitud()) * escalaX;
            double dy = (fin.parada.getLatitud() - inicio.parada.getLatitud()) * 110_574;
            double px = (longitud - inicio.parada.getLongitud()) * escalaX;
            double py = (latitud - inicio.parada.getLatitud()) * 110_574;
            double largoCuadrado = dx * dx + dy * dy;
            double fraccion = largoCuadrado == 0 ? 0
                : Math.max(0, Math.min(1, (px * dx + py * dy) / largoCuadrado));
            double distancia = Math.hypot(px - fraccion * dx, py - fraccion * dy);
            double progreso = inicio.progresoMetros + fraccion * (fin.progresoMetros - inicio.progresoMetros);
            if (mejor == null || distancia < mejor.distanciaMetros - 5
                    || (progresoAnterior != null && Math.abs(distancia - mejor.distanciaMetros) <= 20
                        && Math.abs(progreso - progresoAnterior)
                            < Math.abs(mejor.progresoMetros - progresoAnterior))) {
                mejor = new Projection(progreso, distancia);
            }
        }
        return mejor;
    }

    private UbicacionBusEstimada estimarUbicacion(List<LiveLocationReport> reportes, List<TrackStop> paradas) {
        LiveLocationReport reciente = reportes.stream()
            .max(Comparator.comparing((LiveLocationReport reporte) -> reporte.actualizadoEn()))
            .orElseThrow();
        double progreso = reciente.progresoMetros();
        TrackStop inicio = paradas.get(0);
        for (int indice = 1; indice < paradas.size(); indice++) {
            TrackStop fin = paradas.get(indice);
            if (progreso <= fin.progresoMetros || indice == paradas.size() - 1) {
                double distancia = fin.progresoMetros - inicio.progresoMetros;
                double fraccion = distancia <= 0 ? 0
                    : Math.max(0, Math.min(1, (progreso - inicio.progresoMetros) / distancia));
                double latitud = inicio.parada.getLatitud()
                    + fraccion * (fin.parada.getLatitud() - inicio.parada.getLatitud());
                double longitud = inicio.parada.getLongitud()
                    + fraccion * (fin.parada.getLongitud() - inicio.parada.getLongitud());
                return new UbicacionBusEstimada(redondearCoordenada(latitud), redondearCoordenada(longitud),
                    reciente.actualizadoEn(), reciente.confianza());
            }
            inicio = fin;
        }
        throw new IllegalStateException("No se pudo proyectar la ubicación estimada sobre la ruta.");
    }

    private double redondearCoordenada(double coordenada) {
        return Math.round(coordenada * 1000.0) / 1000.0;
    }

    private LlegadasRutaResponse respuesta(Ruta ruta, RutaParada.Sentido sentido, String estado, String mensaje,
                                            Instant actualizadoEn, int reportantes,
                                            List<LlegadaParadaEstimada> llegadas) {
        return respuesta(ruta, sentido, estado, mensaje, actualizadoEn, reportantes, llegadas, null);
    }

    private LlegadasRutaResponse respuesta(Ruta ruta, RutaParada.Sentido sentido, String estado, String mensaje,
                                            Instant actualizadoEn, int reportantes,
                                            List<LlegadaParadaEstimada> llegadas,
                                            UbicacionBusEstimada ubicacionEstimada) {
        return new LlegadasRutaResponse(ruta.getId(), ruta.getNombre(), sentido.name(), estado, mensaje,
            actualizadoEn, reportantes, llegadas, ubicacionEstimada);
    }

    private static double distanciaMetros(double lat1, double lon1, double lat2, double lon2) {
        double radio = 6_371_000;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return radio * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    private String prefijoReportes(Long rutaId, RutaParada.Sentido sentido) {
        return rutaId + "|" + sentido.name() + "|";
    }

    private String claveReporte(Long rutaId, RutaParada.Sentido sentido, String reportanteHash) {
        return prefijoReportes(rutaId, sentido) + reportanteHash;
    }

    private String hashReportante(String reportante) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(reportante.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 is required for live report keys.", ex);
        }
    }

    private record TrackStop(Parada parada, double progresoMetros) {
    }

    private record Projection(double progresoMetros, double distanciaMetros) {
    }

    private record ArrivalCandidate(int minutosMinimos, int minutosMaximos, String confianza) {
        ArrivalCandidate(int minutosMinimos, String confianza) {
            this(minutosMinimos, Math.max(minutosMinimos, (int) Math.ceil(minutosMinimos * 1.4)), confianza);
        }
    }

}
