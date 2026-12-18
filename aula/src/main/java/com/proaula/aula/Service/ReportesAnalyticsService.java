package com.proaula.aula.Service;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Entity.Parada;
import com.proaula.aula.Entity.Ruta;
import com.proaula.aula.Repository.BusRepository;
import com.proaula.aula.Repository.FavoritoRepository;
import com.proaula.aula.Repository.IncidenteRepository;
import com.proaula.aula.Repository.ParadaRepository;
import com.proaula.aula.Repository.PasajeRepository;
import com.proaula.aula.Repository.RutaRepository;
import com.proaula.aula.Repository.UsuarioRepository;
import com.proaula.aula.Repository.ViajeRepository;
import com.proaula.aula.dto.ReportesAnalyticsResponse;
import com.proaula.aula.dto.modelos.PrioridadCoberturaResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ReportesAnalyticsService {
    private static final DateTimeFormatter MONTH_FORMAT =
        DateTimeFormatter.ofPattern("MMM yy", Locale.forLanguageTag("es"));

    private final BusRepository busRepository;
    private final RutaRepository rutaRepository;
    private final UsuarioRepository usuarioRepository;
    private final ParadaRepository paradaRepository;
    private final ViajeRepository viajeRepository;
    private final PasajeRepository pasajeRepository;
    private final IncidenteRepository incidenteRepository;
    private final FavoritoRepository favoritoRepository;
    private final ModeloPrioridadCoberturaService modeloPrioridadCoberturaService;
    private final boolean datosSinteticosConfigurados;

    public ReportesAnalyticsService(
            BusRepository busRepository,
            RutaRepository rutaRepository,
            UsuarioRepository usuarioRepository,
            ParadaRepository paradaRepository,
            ViajeRepository viajeRepository,
            PasajeRepository pasajeRepository,
            IncidenteRepository incidenteRepository,
            FavoritoRepository favoritoRepository,
            ModeloPrioridadCoberturaService modeloPrioridadCoberturaService,
            @Value("${app.synthetic-data.enabled:false}") boolean datosSinteticosConfigurados) {
        this.busRepository = busRepository;
        this.rutaRepository = rutaRepository;
        this.usuarioRepository = usuarioRepository;
        this.paradaRepository = paradaRepository;
        this.viajeRepository = viajeRepository;
        this.pasajeRepository = pasajeRepository;
        this.incidenteRepository = incidenteRepository;
        this.favoritoRepository = favoritoRepository;
        this.modeloPrioridadCoberturaService = modeloPrioridadCoberturaService;
        this.datosSinteticosConfigurados = datosSinteticosConfigurados;
    }

    public ReportesAnalyticsResponse obtenerIndicadores() {
        DistributionResult flotaPorEstado = distribucionFlota();
        Map<String, Long> flotaPorOcupacion = distribucionOcupacion();
        long rutasVerificadas = rutaRepository.countByVerificadaTrue();
        DistributionResult rutasPorEstado = distribucionRutas(rutasVerificadas);
        long rutasActivas = rutasPorEstado.distribution().getOrDefault("Activas", 0L);
        Map<String, Long> incidentesPorEstado = distribucionIncidentesPorEstado();
        long totalIncidentes = sumarValores(incidentesPorEstado);
        long incidentesPorAtender = incidentesPorEstado.entrySet().stream()
            .filter(entry -> "PENDIENTE".equalsIgnoreCase(entry.getKey())
                || "EN_ATENCION".equalsIgnoreCase(entry.getKey()))
            .mapToLong(Map.Entry::getValue)
            .sum();
        List<ReportesAnalyticsResponse.Categoria> incidentesPorTipo =
            incidenteRepository.contarPorTipo().stream()
                .map(fila -> new ReportesAnalyticsResponse.Categoria(
                    String.valueOf(fila[0]), ((Number) fila[1]).longValue()))
                .toList();
        List<ReportesAnalyticsResponse.Categoria> rutasMasConsultadas =
            viajeRepository.contarPorRuta().stream()
                .limit(6)
                .map(fila -> new ReportesAnalyticsResponse.Categoria(
                    fila[0] == null ? "Sin ruta asociada" : fila[0].toString(),
                    ((Number) fila[1]).longValue()))
                .toList();
        List<ReportesAnalyticsResponse.ActividadMensual> actividadMensual =
            construirActividadMensual();
        PrioridadCoberturaResponse prioridadCoberturaBarrios =
            modeloPrioridadCoberturaService.analizarCobertura(datosSinteticosConfigurados);

        return new ReportesAnalyticsResponse(
            flotaPorEstado.total(),
            rutasPorEstado.total(),
            rutasActivas,
            rutasVerificadas,
            usuarioRepository.count(),
            paradaRepository.count(),
            paradaRepository.countByEstado(Parada.Estado.ACTIVA),
            viajeRepository.count(),
            pasajeRepository.count(),
            totalIncidentes,
            incidentesPorAtender,
            favoritoRepository.count(),
            datosSinteticosConfigurados,
            flotaPorEstado.distribution(),
            flotaPorOcupacion,
            rutasPorEstado.distribution(),
            incidentesPorEstado,
            incidentesPorTipo,
            rutasMasConsultadas,
            actividadMensual,
            prioridadCoberturaBarrios);
    }

    private record DistributionResult(Map<String, Long> distribution, long total) {}

    private long sumarValores(Map<String, Long> conteos) {
        long total = 0L;
        for (Long valor : conteos.values()) {
            if (valor != null) {
                total += valor;
            }
        }
        return total;
    }

    private DistributionResult distribucionFlota() {
        Map<String, Long> result = new LinkedHashMap<>();
        result.put("Activos", 0L);
        result.put("En mantenimiento", 0L);
        result.put("Fuera de servicio", 0L);
        long total = 0L;
        for (Object[] fila : busRepository.contarPorEstado()) {
            long cantidad = ((Number) fila[1]).longValue();
            total += cantidad;
            if (fila[0] instanceof Bus.Estado estado) {
                switch (estado) {
                    case ACTIVO -> result.put("Activos", cantidad);
                    case MANTENIMIENTO -> result.put("En mantenimiento", cantidad);
                    case FUERA_SERVICIO -> result.put("Fuera de servicio", cantidad);
                }
            }
        }
        return new DistributionResult(result, total);
    }

    private Map<String, Long> distribucionOcupacion() {
        Map<String, Long> result = new LinkedHashMap<>();
        result.put("Baja", 0L);
        result.put("Media", 0L);
        result.put("Alta", 0L);
        result.put("Sin dato", 0L);
        for (Object[] fila : busRepository.contarPorNivelOcupacionActual()) {
            long cantidad = ((Number) fila[1]).longValue();
            if (fila[0] instanceof Bus.NivelOcupacion nivel) {
                switch (nivel) {
                    case BAJA -> result.put("Baja", cantidad);
                    case MEDIA -> result.put("Media", cantidad);
                    case ALTA -> result.put("Alta", cantidad);
                    case SIN_DATO -> result.merge("Sin dato", cantidad, Long::sum);
                }
            } else {
                result.merge("Sin dato", cantidad, Long::sum);
            }
        }
        return result;
    }

    private DistributionResult distribucionRutas(long rutasVerificadas) {
        Map<String, Long> result = new LinkedHashMap<>();
        result.put("Activas", 0L);
        result.put("Inactivas", 0L);
        result.put("Suspendidas", 0L);
        result.put("Verificadas", rutasVerificadas);
        long total = 0L;
        for (Object[] fila : rutaRepository.contarPorEstado()) {
            long cantidad = ((Number) fila[1]).longValue();
            total += cantidad;
            if (fila[0] instanceof Ruta.Estado estado) {
                switch (estado) {
                    case ACTIVA -> result.put("Activas", cantidad);
                    case INACTIVA -> result.put("Inactivas", cantidad);
                    case SUSPENDIDA -> result.put("Suspendidas", cantidad);
                }
            }
        }
        return new DistributionResult(result, total);
    }

    private Map<String, Long> distribucionIncidentesPorEstado() {
        Map<String, Long> result = new LinkedHashMap<>();
        for (Object[] fila : incidenteRepository.contarPorEstado()) {
            result.put(String.valueOf(fila[0]), ((Number) fila[1]).longValue());
        }
        return result;
    }

    private List<ReportesAnalyticsResponse.ActividadMensual> construirActividadMensual() {
        YearMonth mesActual = YearMonth.now();
        YearMonth primerMes = mesActual.minusMonths(11);
        LocalDate inicio = primerMes.atDay(1);
        LocalDate fin = mesActual.plusMonths(1).atDay(1);

        Map<YearMonth, Long> viajes = new LinkedHashMap<>();
        for (Object[] fila : viajeRepository.contarPorMes(inicio, fin)) {
            viajes.put(YearMonth.of(
                ((Number) fila[0]).intValue(),
                ((Number) fila[1]).intValue()), ((Number) fila[2]).longValue());
        }

        Map<YearMonth, Long> incidentes = new LinkedHashMap<>();
        for (Object[] fila : incidenteRepository.contarPorMes(
                inicio.atStartOfDay(), fin.atStartOfDay())) {
            incidentes.put(YearMonth.of(
                ((Number) fila[0]).intValue(),
                ((Number) fila[1]).intValue()), ((Number) fila[2]).longValue());
        }

        List<ReportesAnalyticsResponse.ActividadMensual> result = new ArrayList<>(12);
        for (YearMonth mes = primerMes; !mes.isAfter(mesActual); mes = mes.plusMonths(1)) {
            result.add(new ReportesAnalyticsResponse.ActividadMensual(
                MONTH_FORMAT.format(mes.atDay(1)),
                viajes.getOrDefault(mes, 0L),
                incidentes.getOrDefault(mes, 0L)));
        }
        return result;
    }
}
