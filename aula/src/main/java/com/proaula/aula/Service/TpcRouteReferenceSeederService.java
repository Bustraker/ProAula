package com.proaula.aula.Service;

import com.proaula.aula.Entity.Parada;
import com.proaula.aula.Entity.Ruta;
import com.proaula.aula.Repository.RutaRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Component
@Order(1)
@Profile("(local | validation) & !prod")
public class TpcRouteReferenceSeederService implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(TpcRouteReferenceSeederService.class);
    private static final String SOURCE_NOTE =
        "Fuente: listado compartido por el usuario el 9 de diciembre de 2026; "
            + "los puntos que no corresponden a barrios catastrales fueron reemplazados por barrios cercanos "
            + "para mantener la cartografía válida.";
    private static final List<String> LEGACY_PROVISIONAL_CODES =
        List.of("RUT-CAMP-SOC-BCG-CG", "RUT-POZ-TORICES", "RUT-37-SIM-CENTRO", "RUT-30A-NB-CENTRO");

    private static final List<RouteReference> ROUTES = List.of(
        new RouteReference("R50", "Bayunca", "Transportes Renaciente",
            List.of("Bayunca", "Puerto Rey", "La India", "Pontezuela", "El Pozon",
                "Pie De La Popa", "El Bosque", "Centro"),
            "Bayunca → Puerto Rey → Santa Rosa → La India → Pontezuela → Pozón → Central de Abastos → El Amparo → Bazurto → Pie de la Popa → Centro → Terminal",
            "Terminal → Centro → Pie de la Popa → Bazurto → El Amparo → Central de Abastos → Pozón → Pontezuela → La India → Santa Rosa → Puerto Rey → Bayunca",
            "Bayunca", "#1f77b4"),
        new RouteReference("R52C", "Punta Canoa", "Pemape",
            List.of("Punta Canoa", "Puerto Rey", "La India", "Bayunca", "El Pozon", "Centro"),
            "Punta Canoa → Vía Punta Canoa → Vía al Mar → Vía Bayunca → Bayunca → Puerto Rey → La India → Pozón → Terminal",
            "Terminal → Pozón → La India → Puerto Rey → Bayunca → Vía Bayunca → Vía al Mar → Vía Punta Canoa → Punta Canoa",
            "Punta Canoa", "#2a6f97"),
        new RouteReference("R34", "Pasacaballos", "Operador no informado",
            List.of("Pasacaballos", "Ararca", "Santana", "Mamonal", "Membrillal",
                "Cerro Albornoz", "El Bosque", "Centro"),
            "Pasacaballos → Ararca → Santana → Zona Industrial Mamonal → Membrillal → Albornoz → Bosque → Bazurto → Centro",
            "Centro → Bazurto → Bosque → Albornoz → Membrillal → Mamonal → Santana → Ararca → Pasacaballos",
            "Pasacaballos", "#2a9d8f"),
        new RouteReference("R28-CAM", "Campestre", "COOINTRACAR",
            List.of("El Campestre", "El Bosque", "Los Caracoles", "Zaragocilla", "Blas De Lezo",
                "Centro", "Bocagrande"),
            "Campestre → El Bosque → Los Caracoles → Zaragocilla → Avenida Pedro de Heredia → Centro → Bocagrande",
            "Bocagrande → Centro → Avenida Pedro de Heredia → Zaragocilla → Los Caracoles → El Bosque → Campestre",
            "El Campestre", "#457b9d"),
        new RouteReference("R28-ROD", "El Rodeo", "Coointracar",
            List.of("Ternera", "El Campestre", "San Fernando", "El Socorro", "Santa Lucia",
                "Los Corales", "El Bosque", "Los Caracoles", "Piedra De Bolivar",
                "Centro", "Bocagrande", "Castillogrande"),
            "Ternera → El Rodeo → San Fernando → Socorro → Santa Lucía → Campestre → Los Corrales → El Bosque → Caracoles → Piedra de Bolívar → Bazurto → Centro → Bocagrande → Castillogrande",
            "Castillogrande → Bocagrande → Centro → Bazurto → Piedra de Bolívar → Caracoles → El Bosque → Los Corrales → Campestre → Santa Lucía → Socorro → San Fernando → El Rodeo → Ternera",
            "Ternera", "#6a994e"),
        new RouteReference("R25A", "Socorro", "Transportes Rodríguez Torices",
            List.of("El Socorro", "San Fernando", "El Recreo", "El Bosque", "Centro",
                "Bocagrande", "Castillogrande"),
            "Socorro → San Fernando → La Plazuela → El Amparo → Bazurto → Centro → Bocagrande → Castillogrande",
            "Castillogrande → Bocagrande → Centro → Bazurto → El Amparo → La Plazuela → San Fernando → Socorro",
            "El Socorro", "#e76f51"),
        new RouteReference("R29B", "Bicentenario", "Cootransurb",
            List.of("Ciudad Bicentenario", "El Pozon", "El Bosque", "Torices",
                "El Cabrero", "Centro"),
            "Bicentenario → Pozón → La Sevillana → El Bosque → Torices → El Cabrero → Avenida Santander → Centro",
            "Centro → Avenida Santander → El Cabrero → Torices → El Bosque → Pozón → Bicentenario",
            "Ciudad Bicentenario", "#bc6c25"),
        new RouteReference("R30B", "Nuevo Bosque", "Cootransurb",
            List.of("Ciudad Bicentenario", "El Pozon", "Nuevo Bosque", "Zaragocilla",
                "El Bosque", "Centro"),
            "Bicentenario → Pozón → Nuevo Bosque → Zaragocilla → El Bosque → Centro",
            "Centro → El Bosque → Zaragocilla → Nuevo Bosque → Pozón → Bicentenario",
            "Ciudad Bicentenario", "#6d597a"),
        new RouteReference("R46", "San José", "Vehitrans",
            List.of("San Jose De Los Campanos", "Las Gaviotas", "Los Alpes", "Los Caracoles",
                "Zaragocilla", "Centro", "Bocagrande"),
            "San José de los Campanos → Las Gaviotas → Los Alpes → Caracoles → Zaragocilla → Centro → Bocagrande",
            "Bocagrande → Centro → Zaragocilla → Caracoles → Los Alpes → Las Gaviotas → San José de los Campanos",
            "San Jose De Los Campanos", "#8d6e63"),
        new RouteReference("SB100", "Boquilla", "Vehitrans",
            List.of("San Jose De Los Campanos", "Los Caracoles", "Zaragocilla", "Chambacu",
                "Crespo", "La Boquilla"),
            "San José de los Campanos → Caracoles → Zaragocilla → Chambacú → Crespo → La Boquilla",
            "La Boquilla → Crespo → Chambacú → Zaragocilla → Caracoles → San José de los Campanos",
            "San Jose De Los Campanos", "#f4a261"),
        new RouteReference("R44B", "Bosque - Boquilla", "Metrocar",
            List.of("Centro", "El Bosque", "Los Caracoles", "Zaragocilla", "Chambacu",
                "Crespo", "La Boquilla"),
            "Terminal → Bosque → Caracoles → Zaragocilla → Chambacú → Crespo → La Boquilla",
            "La Boquilla → Crespo → Chambacú → Zaragocilla → Caracoles → Bosque → Terminal",
            "Centro", "#457b9d")
    );

    private final RutaRepository rutaRepository;
    private final BarrioService barrioService;

    public TpcRouteReferenceSeederService(RutaRepository rutaRepository, BarrioService barrioService) {
        this.rutaRepository = rutaRepository;
        this.barrioService = barrioService;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        deactivateLegacyProvisionalRoutes();
        deactivateObsoleteReferenceRoutes();
        for (RouteReference route : ROUTES) {
            saveDirection(route, true);
            saveDirection(route, false);
        }
    }

    private void deactivateObsoleteReferenceRoutes() {
        Set<String> activeCodes = new HashSet<>();
        for (RouteReference route : ROUTES) {
            activeCodes.add("TPC-" + route.code() + "-IDA");
            activeCodes.add("TPC-" + route.code() + "-VUELTA");
        }

        for (Ruta route : rutaRepository.findAll()) {
            if (route.getCodigo() != null
                    && route.getCodigo().startsWith("TPC-")
                    && !activeCodes.contains(route.getCodigo())) {
                route.setEstado(Ruta.Estado.INACTIVA);
                route.setVerificada(false);
            }
        }
        rutaRepository.saveAll(rutaRepository.findAll());
    }

    private void deactivateLegacyProvisionalRoutes() {
        for (String code : LEGACY_PROVISIONAL_CODES) {
            Optional<Ruta> legacyRoute = rutaRepository.findByCodigo(code);
            if (legacyRoute.isPresent()) {
                Ruta route = legacyRoute.get();
                if (route.getDescripcion() != null
                        && route.getDescripcion().startsWith("DATOS PROVISIONALES")) {
                    route.setEstado(Ruta.Estado.INACTIVA);
                    route.setVerificada(false);
                    List<String> barrios = normalizarBarriosCatastrales(route.getBarriosOrdenados());
                    route.setBarrios(new ArrayList<>(barrios));
                    route.setBarriosOrdenados(new ArrayList<>(barrios));
                    if (!barrios.isEmpty()) {
                        route.setOrigen(barrios.get(0));
                        route.setDestino(barrios.get(barrios.size() - 1));
                    } else {
                        route.setOrigen(null);
                        route.setDestino(null);
                    }
                    for (Parada parada : route.getParadas()) {
                        String barrioAnterior = parada.getBarrio();
                        String barrioCanonico = barrioService.obtenerNombreCanonico(barrioAnterior);
                        if (barrioCanonico.isBlank() && barrioAnterior != null && !barrioAnterior.isBlank()) {
                            log.warn("Se quitó el barrio no catastral '{}' de la parada '{}' en la ruta {}.",
                                barrioAnterior, parada.getNombre(), code);
                        }
                        parada.setBarrio(barrioCanonico.isBlank() ? null : barrioCanonico);
                    }
                    rutaRepository.save(route);
                }
            }
        }
    }

    private void saveDirection(RouteReference reference, boolean ida) {
        String direction = ida ? "IDA" : "VUELTA";
        String code = "TPC-" + reference.code() + "-" + direction;
        List<String> neighborhoods = new ArrayList<>(reference.neighborhoods().stream()
            .map(barrioService::obtenerNombreCanonico)
            .toList());
        if (neighborhoods.stream().anyMatch(String::isBlank)) {
            throw new IllegalStateException("La ruta " + reference.code()
                + " contiene un nombre que no existe en la cartografía catastral.");
        }
        if (!ida) {
            java.util.Collections.reverse(neighborhoods);
        }

        Ruta route = rutaRepository.findByCodigo(code).orElseGet(Ruta::new);
        route.setCodigo(code);
        route.setNombre(reference.signboard() + " · " + direction);
        route.setOrigen(neighborhoods.get(0));
        route.setDestino(neighborhoods.get(neighborhoods.size() - 1));
        route.setEstado(Ruta.Estado.ACTIVA);
        route.setVerificada(true);
        route.setColorHex(reference.color());
        route.setBarrios(new ArrayList<>(neighborhoods));
        route.setBarriosOrdenados(new ArrayList<>(neighborhoods));
        route.setDescripcion("Cooperativa: " + reference.cooperative()
            + " | Letrero: " + reference.signboard()
            + " | Código de ruta actual: " + reference.code()
            + " | Ida: " + reference.outbound()
            + " | Vuelta: " + reference.inbound()
            + " | Punto de despacho: " + reference.dispatch()
            + " | " + SOURCE_NOTE);
        rutaRepository.save(route);
    }

    private List<String> normalizarBarriosCatastrales(List<String> barrios) {
        if (barrios == null) {
            return List.of();
        }
        List<String> nombresCanonicos = new ArrayList<>();
        for (String barrio : barrios) {
            String nombreCanonico = barrioService.obtenerNombreCanonico(barrio);
            if (nombreCanonico.isBlank()) {
                log.warn("Se omitió el nombre no catastral '{}' de una ruta provisional.", barrio);
            } else {
                nombresCanonicos.add(nombreCanonico);
            }
        }
        return nombresCanonicos;
    }

    private record RouteReference(String code, String signboard, String cooperative,
                                  List<String> neighborhoods, String outbound, String inbound,
                                  String dispatch, String color) {
    }
}
