(() => {
    const form = document.getElementById("incidentForm");
    const tipoSelect = document.getElementById("tipo");
    const rutaSelect = document.getElementById("rutaId");
    const description = document.getElementById("descripcion");
    const counter = document.getElementById("descripcion-contador");
    const submitButton = document.getElementById("incidentSubmit");
    const submitLabel = submitButton?.querySelector(".incident-submit-label");

    const telemetryStage = document.getElementById("incidentTelemetryStage");
    const hudLabel = document.getElementById("incidentHudLabel");
    const dockStatus = document.getElementById("incidentDockStatus");
    const previewType = document.getElementById("incidentPreviewType");
    const previewRoute = document.getElementById("incidentPreviewRoute");
    const previewLength = document.getElementById("incidentPreviewLength");
    const formChips = Array.from(document.querySelectorAll("[data-incident-chip-type]"));

    const typeMeta = {
        RETRASO: { hud: "Telemetría · Demora en frecuencia", dock: "Simulación activa: demora de frecuencia en corredor" },
        ACCIDENTE: { hud: "Prioridad alta · Alerta de accidente", dock: "Alerta prioritaria activada en radar urbano" },
        FALLA_SERVICIO: { hud: "Operación · Falla mecánica o de servicio", dock: "Diagnóstico activo sobre unidad reportada" },
        RUTA_DESVIADA: { hud: "Trazado · Desvío o bloqueo en vía", dock: "Ruta alterna trazada alrededor del bloqueo" },
        OTRO: { hud: "Atención ciudadana · Novedad general", dock: "Novedad ciudadana lista para revisión" }
    };

    function syncIncidentTelemetry() {
        const selectedType = tipoSelect?.value || "RETRASO";
        const selectedOptionText = tipoSelect?.selectedOptions?.[0]?.textContent?.trim() || "Retraso";
        const selectedRouteText = rutaSelect?.selectedOptions?.[0]?.textContent?.trim() || "Sin ruta seleccionada";

        if (telemetryStage) {
            telemetryStage.setAttribute("data-incident-type", selectedType);
        }
        if (hudLabel) {
            hudLabel.textContent = typeMeta[selectedType]?.hud || `Reporte · ${selectedOptionText}`;
        }
        if (dockStatus) {
            dockStatus.textContent = typeMeta[selectedType]?.dock || selectedOptionText;
        }
        if (previewType) {
            previewType.textContent = selectedOptionText;
        }
        if (previewRoute) {
            previewRoute.textContent = rutaSelect?.value ? selectedRouteText : "Por seleccionar";
        }

        formChips.forEach((chip) => {
            const active = chip.dataset.incidentChipType === selectedType;
            chip.classList.toggle("is-selected", active);
            chip.setAttribute("aria-pressed", String(active));
        });
    }

    formChips.forEach((chip) => {
        chip.addEventListener("click", () => {
            if (!tipoSelect) {
                return;
            }
            const nextValue = chip.dataset.incidentChipType;
            if (Array.from(tipoSelect.options).some((opt) => opt.value === nextValue)) {
                tipoSelect.value = nextValue;
                syncIncidentTelemetry();
            }
        });
    });

    if (tipoSelect) {
        tipoSelect.addEventListener("change", syncIncidentTelemetry);
    }
    if (rutaSelect) {
        rutaSelect.addEventListener("change", syncIncidentTelemetry);
    }

    if (description && counter) {
        const maximum = Number.parseInt(description.getAttribute("maxlength"), 10) || 2000;
        const updateCounter = () => {
            const length = description.value.length;
            counter.textContent = `${length} / ${maximum}`;
            counter.classList.toggle("incident-counter--near-limit", maximum - length <= maximum * 0.1);
            if (previewLength) {
                previewLength.textContent = length > 0 ? `${length} caracteres` : "Pendiente de redacción";
            }
        };

        description.addEventListener("input", updateCounter);
        updateCounter();
    }

    syncIncidentTelemetry();

    if (form && submitButton && submitLabel) {
        const defaultSubmitText = submitLabel.textContent || "Enviar reporte";

        const resetSubmittingState = () => {
            form.dataset.submitting = "false";
            delete submitButton.dataset.submitting;
            submitButton.setAttribute("aria-busy", "false");
            submitButton.disabled = false;
            submitLabel.textContent = defaultSubmitText;
        };

        form.addEventListener("submit", (event) => {
            if (form.dataset.submitting === "true") {
                event.preventDefault();
                return;
            }

            form.dataset.submitting = "true";
            submitButton.dataset.submitting = "true";
            submitButton.setAttribute("aria-busy", "true");
            submitButton.disabled = true;
            submitLabel.textContent = "Enviando reporte…";
        });

        window.addEventListener("pageshow", (event) => {
            if (event.persisted || form.dataset.submitting === "true") {
                resetSubmittingState();
            }
        });
    }
})();
