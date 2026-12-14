package com.proaula.aula.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

public record LiveLocationReport(double progresoMetros, Instant actualizadoEn, List<ProgressSample> muestras) {
    private static final Duration SAMPLE_WINDOW = Duration.ofSeconds(90);
    private static final Duration MAX_SAMPLE_GAP = Duration.ofSeconds(45);
    private static final Duration MIN_REPORT_INTERVAL = Duration.ofSeconds(5);
    private static final double MIN_SPEED_METERS_PER_SECOND = 0.6;
    private static final double MAX_SPEED_METERS_PER_SECOND = 22;

    public LiveLocationReport {
        muestras = List.copyOf(muestras);
    }

    public static LiveLocationReport inicial(double progresoMetros, Instant instante) {
        return new LiveLocationReport(progresoMetros, instante,
            List.of(new ProgressSample(progresoMetros, instante)));
    }

    public LiveLocationReport avanzar(double nuevoProgreso, Instant instante) {
        List<ProgressSample> muestrasNuevas = new ArrayList<>();
        if (Duration.between(actualizadoEn, instante).compareTo(MAX_SAMPLE_GAP) <= 0) {
            muestrasNuevas.addAll(muestras);
        }

        double progresoActual = Math.max(progresoMetros, nuevoProgreso);
        if (muestrasNuevas.isEmpty()
                || Duration.between(muestrasNuevas.get(muestrasNuevas.size() - 1).instante(), instante)
                    .compareTo(MIN_REPORT_INTERVAL) >= 0) {
            muestrasNuevas.add(new ProgressSample(progresoActual, instante));
        }
        while (muestrasNuevas.size() > 6
                || (!muestrasNuevas.isEmpty()
                    && Duration.between(muestrasNuevas.get(0).instante(), instante)
                        .compareTo(SAMPLE_WINDOW) > 0)) {
            muestrasNuevas.remove(0);
        }
        return new LiveLocationReport(progresoActual, instante, muestrasNuevas);
    }

    public Integer minutosHasta(double progresoParada) {
        Double velocidad = velocidadMetrosPorSegundo();
        if (velocidad == null || progresoParada <= progresoMetros) {
            return null;
        }
        return Math.max(1, (int) Math.ceil((progresoParada - progresoMetros) / velocidad / 60.0));
    }

    public boolean tieneVelocidadValida() {
        return velocidadMetrosPorSegundo() != null;
    }

    public String confianza() {
        return muestras.size() >= 3
                && Duration.between(muestras.get(0).instante(), muestras.get(muestras.size() - 1).instante())
                    .compareTo(Duration.ofSeconds(30)) >= 0
            ? "MEDIA" : "BAJA";
    }

    private Double velocidadMetrosPorSegundo() {
        if (muestras.size() < 2) {
            return null;
        }
        ProgressSample primera = muestras.get(0);
        ProgressSample ultima = muestras.get(muestras.size() - 1);
        double segundos = Duration.between(primera.instante(), ultima.instante()).toMillis() / 1000.0;
        double avance = ultima.progresoMetros() - primera.progresoMetros();
        double velocidad = segundos > 0 ? avance / segundos : 0;
        if (velocidad < MIN_SPEED_METERS_PER_SECOND || velocidad > MAX_SPEED_METERS_PER_SECOND) {
            return null;
        }
        return velocidad;
    }

    public record ProgressSample(double progresoMetros, Instant instante) {
    }
}
