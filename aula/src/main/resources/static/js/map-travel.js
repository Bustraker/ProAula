/*
 * Bustraker · Lógica compartida de "Viajar" (Leaflet)
 *
 * Lo usan viajar.js (usuario con sesión) y viajar_public.js (público). Las dos páginas
 * tienen exactamente la misma estructura; solo cambia la configuración:
 *     BustrakerTravel.iniciar({ privado: true | false });
 *
 * Qué resuelve:
 *   - Origen / destino por barrio y búsqueda explícita con validación.
 *   - Hasta tres itinerarios, priorizados por rapidez estimada y rutas directas.
 *   - Detalle del tramo: paradas en orden (línea de tiempo), buses asignados e información.
 *   - Mapa: pines A/B, paradas numeradas, trazado por calles (OSRM) y conexiones a pie.
 *   - Ubicación en vivo: barrio, parada más cercana a pie y siguiente barrio del trazado.
 *   - Estado en la URL (?o=…&d=…&r=…) para compartir una consulta.
 *
 * Honestidad de datos: no se inventan horarios ni posiciones de buses. El trazado y el tiempo son
 * estimaciones en auto por calles, y así se rotula en la interfaz.
 */
(function (global) {
    'use strict';

    var M = global.BustrakerMap;
    var METROS_POR_MINUTO_A_PIE = 80;
    var MAX_PUNTOS_OSRM = 40;
    var COLORES_TRAMOS = ['#35d1d5', '#a78bfa', '#fb923c'];
    var COLORES_BUS = {
        azul: '#2563eb', rojo: '#dc2626', verde: '#16a34a', amarillo: '#eab308', blanco: '#f1f5f9',
        negro: '#111827', gris: '#6b7280', naranja: '#f97316', morado: '#7c3aed', rosado: '#ec4899',
        naranjado: '#f97316', beige: '#d6c7a1', plateado: '#cbd5e1'
    };

    /* ===================== UTILIDADES ===================== */
    function $(id) { return document.getElementById(id); }

    function normalizar(texto) {
        return String(texto == null ? '' : texto).trim().toLowerCase()
            .normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ');
    }

    function mayuscula(texto) {
        texto = String(texto == null ? '' : texto);
        return texto.charAt(0).toUpperCase() + texto.slice(1);
    }

    function h(etiqueta, clase, texto) {
        var e = document.createElement(etiqueta);
        if (clase) e.className = clase;
        if (texto != null) e.textContent = texto;
        return e;
    }

    function icono(clases) {
        var i = document.createElement('i');
        i.className = clases;
        i.setAttribute('aria-hidden', 'true');
        return i;
    }

    function vaciar(nodo) { while (nodo && nodo.firstChild) nodo.removeChild(nodo.firstChild); }

    function haversineKm(lat1, lng1, lat2, lng2) {
        var R = 6371, rad = Math.PI / 180;
        var dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** "06:30[:00]" → "6:30 a. m." */
    function formatearHora(valor) {
        if (!valor) return null;
        var m = /^(\d{1,2}):(\d{2})/.exec(String(valor));
        if (!m) return String(valor);
        var hh = Number(m[1]), sufijo = hh >= 12 ? 'p. m.' : 'a. m.';
        hh = hh % 12 === 0 ? 12 : hh % 12;
        return hh + ':' + m[2] + ' ' + sufijo;
    }

    function formatearDistancia(metros) {
        return metros < 1000 ? Math.round(metros / 10) * 10 + ' m' : (metros / 1000).toFixed(1) + ' km';
    }

    /** Proyecta un punto sobre una línea GeoJSON (LineString / MultiLineString). */
    function proyectarEnTrayecto(lat, lng, geometria) {
        if (!geometria || !geometria.coordinates) return null;
        var lineas = geometria.type === 'MultiLineString' ? geometria.coordinates : [geometria.coordinates];
        var acumulado = 0, mejor = null;
        lineas.forEach(function (linea) {
            for (var i = 1; i < linea.length; i++) {
                var a = linea[i - 1], b = linea[i];
                var escalaX = 111.32 * Math.cos(((lat + a[1] + b[1]) / 3) * Math.PI / 180);
                var dx = (b[0] - a[0]) * escalaX, dy = (b[1] - a[1]) * 110.574;
                var px = (lng - a[0]) * escalaX, py = (lat - a[1]) * 110.574;
                var largo2 = dx * dx + dy * dy;
                var f = largo2 === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / largo2));
                var distSegmento = Math.hypot(px - f * dx, py - f * dy);
                var largoKm = haversineKm(a[1], a[0], b[1], b[0]);
                if (!mejor || distSegmento < mejor.distanciaAlTrayectoKm) {
                    mejor = { distanciaAlTrayectoKm: distSegmento, distanciaDesdeInicioKm: acumulado + f * largoKm };
                }
                acumulado += largoKm;
            }
        });
        return mejor;
    }

    function muestrear(puntos, maximo) {
        if (puntos.length <= maximo) return puntos;
        var resultado = [], paso = (puntos.length - 1) / (maximo - 1);
        for (var i = 0; i < maximo; i++) resultado.push(puntos[Math.round(i * paso)]);
        return resultado;
    }

    /* ===================== INICIO ===================== */
    function iniciar(config) {
        config = config || {};
        var privado = !!config.privado;

        var estado = {
            barrios: [],            // [{nombre, nombreN, lat, lng}]
            coordenadas: {},        // nombreN → {lat, lng}
            barriosCartograficos: new Map(),
            rutas: [],              // rutas normalizadas
            servidos: new Map(),    // nombreN → nombre visible (barrios con ruta verificada)
            origen: '', destino: '',
            tramos: [], activo: null, pestana: 'paradas',
            items: [],              // paradas/puntos del tramo activo
            solicitud: 0,
            colaRiesgo: [],
            solicitudesRiesgoActivas: 0,
            solicitudIncidentesRuta: 0,
            controlador: null,
            trayecto: null, geometriasTramos: [], barriosTrayecto: [],
            ubicacion: null, seguimiento: null,
            gpsError: '',
            reportandoLlegadas: null,
            tarjetasLlegadas: [],
            alertasBusCercano: new Set(),
            temporizadorLlegadas: null,
            movimientoRuta: { ultimaMuestra: null, avances: 0, detectado: false },
            llegadaCandidata: 0,
            llegadaInicioTimestamp: null,
            llegadaAvisada: false,
            resumenEstimado: null,
            resumenConfirmado: false,
            dialogoTrayecto: null,
            favoritosHabilitados: privado,
            favoritos: [],
            trayectosFavoritos: [],
            barriosFavoritos: new Set(),
            origenGpsPendiente: false,
            solicitudBarrio: 0
        };
        var capas = {
            paradas: L.layerGroup(), pinOrigen: null, pinDestino: null,
            base: null, linea: null, flujo: null, caminatas: null,
            usuario: null, precision: null, ubicacionesEstimadas: L.layerGroup(),
            marcadorClick: null,
            limitesBarrios: L.layerGroup(), barrioResaltado: null, barrioCentroide: null,
            estelaSimulacion: null
        };
        var el = {};
        var panelEstado = {};

        var mapa = M.crearMapa('map', {
            obtenerLimites: function () {
                if (capas.linea) return capas.linea.getBounds();
                if (estado.items.length) return L.latLngBounds(estado.items.map(function (p) { return [p.lat, p.lng]; }));
                return null;
            }
        });
        var seleccionMapaPendiente = null;
        var temporizadorConfirmacionMapa = null;
        var dobleClickZoomDesactivado = false;
        capas.paradas.addTo(mapa);
        capas.ubicacionesEstimadas.addTo(mapa);
        agregarLeyenda();
        agregarPanelSeguimiento();

        var arrancado = false;
        document.addEventListener('DOMContentLoaded', arrancar);
        if (document.readyState !== 'loading') arrancar();

        function arrancar() {
            if (arrancado) return;
            arrancado = true;
            if (privado) crearDialogoTrayecto();
            ['origen', 'destino', 'listaOrigen', 'listaDestino', 'btnInvertir', 'btnPlanificar', 'plannerStatus',
                'btnSeguirUbicacion', 'btnFinalizarTrayecto', 'locationStatus',
                'resultados', 'resumenBusqueda', 'rutaDetalle', 'detalleTitulo', 'detalleTramo', 'rutaStats', 'detalleHora',
                'panelParadas', 'panelBuses', 'panelInfo', 'favoriteActions', 'llegadasRutaPanel',
                'mostrarParadas', 'barriosTrayecto',
                'mostrarLimitesBarrios', 'inputExplorarBarrio', 'btnVerBarrio', 'btnLimpiarResaltadoBarrio', 'listaExplorarBarrios', 'fichaBarrioCatastral',
                'btnPanel', 'btnCompartir', 'btnLimpiar', 'contadorParadas', 'contadorBuses',
                'pubTelemetryRutas', 'pubTelemetryBarrios',
                'privTelemetryRutas', 'privTelemetryBarrios', 'privTelemetryFavoritos', 'panelFavoritosRapidos'
            ].forEach(function (id) { el[id] = $(id); });

            el.origen.addEventListener('input', alCambiarOrigen);
            el.origen.addEventListener('change', alCambiarOrigen);
            el.destino.addEventListener('input', alCambiarDestino);
            el.destino.addEventListener('change', alCambiarDestino);
            el.btnInvertir.addEventListener('click', invertir);
            el.btnPlanificar.addEventListener('click', planificar);
            el.btnSeguirUbicacion.addEventListener('click', alternarSeguimiento);
            if (privado) {
                el.btnFinalizarTrayecto.addEventListener('click', function () { mostrarDialogoLlegada(false); });
            }
            el.btnLimpiar.addEventListener('click', reiniciarConsulta);
            el.btnCompartir.addEventListener('click', compartirEnlace);
            el.btnPanel.addEventListener('click', function () { minimizarPanel(); });
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden) actualizarLlegadasSeleccionadas();
            });
            window.addEventListener('pagehide', detenerCompartirLlegadas);
            el.mostrarParadas.addEventListener('change', function () {
                if (el.mostrarParadas.checked) capas.paradas.addTo(mapa); else mapa.removeLayer(capas.paradas);
            });
            if (el.mostrarLimitesBarrios) {
                el.mostrarLimitesBarrios.addEventListener('change', function () {
                    alternarLimitesBarrios(el.mostrarLimitesBarrios.checked);
                });
            }
            if (el.btnVerBarrio) {
                el.btnVerBarrio.addEventListener('click', function () {
                    resaltarBarrioCatastral(el.inputExplorarBarrio ? el.inputExplorarBarrio.value : '');
                });
            }
            if (el.inputExplorarBarrio) {
                el.inputExplorarBarrio.addEventListener('change', function () {
                    resaltarBarrioCatastral(el.inputExplorarBarrio.value);
                });
                el.inputExplorarBarrio.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        resaltarBarrioCatastral(el.inputExplorarBarrio.value);
                    }
                });
            }
            if (el.btnLimpiarResaltadoBarrio) {
                el.btnLimpiarResaltadoBarrio.addEventListener('click', limpiarResaltadoBarrio);
            }
            document.querySelectorAll('[role="tab"][data-pestana]').forEach(function (boton) {
                boton.addEventListener('click', function () { cambiarPestana(boton.getAttribute('data-pestana')); });
                boton.addEventListener('keydown', navegarPestanas);
            });

            // Interacción táctil y clic directo en el mapa para fijar puntos
            mapa.on('click', alHacerClicEnMapa);

            // Escuchar eventos de fijación de origen y destino desde popups interactivos
            global.addEventListener('bustraker:fijar-origen', function (e) {
                var barrio = e.detail && e.detail.barrio;
                if (!barrio) return;
                el.origen.value = barrio;
                alCambiarOrigen();
                M.mostrarAviso('Origen (A) establecido: ' + barrio, 'ok', 4000);
                if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                    global.BustrakerNotificaciones.chime();
                    global.BustrakerNotificaciones.hablar('Origen establecido en ' + barrio, true);
                }
                if (el.destino.value && el.destino.value.trim() !== '') {
                    planificar();
                }
            });

            global.addEventListener('bustraker:fijar-destino', function (e) {
                var barrio = e.detail && e.detail.barrio;
                if (!barrio) return;
                if (!el.origen.value || el.origen.value.trim() === '') {
                    M.mostrarAviso('Por favor indica primero el barrio de origen (A).', 'warn', 4500);
                    if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                        global.BustrakerNotificaciones.hablar('Por favor selecciona primero el origen de tu viaje.', true);
                    }
                    return;
                }
                el.destino.disabled = false;
                el.destino.value = barrio;
                alCambiarDestino();
                M.mostrarAviso('Destino (B) establecido: ' + barrio, 'ok', 4000);
                if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                    global.BustrakerNotificaciones.chime();
                    global.BustrakerNotificaciones.hablar('Destino establecido en ' + barrio, true);
                }
                planificar();
            });

            pintarResultados();
            cargarDatos();
        }

        async function alHacerClicEnMapa(e) {
            if (e.originalEvent && e.originalEvent.target && e.originalEvent.target.closest('.leaflet-control, .options-panel, .notif-toast, .notif-drawer, .notif-toast-container')) {
                return;
            }

            var lat = e.latlng.lat;
            var lng = e.latlng.lng;
            var ahora = Date.now();
            if (!seleccionMapaPendiente || ahora - seleccionMapaPendiente.ultimoClic > 5000 ||
                haversineKm(lat, lng, seleccionMapaPendiente.lat, seleccionMapaPendiente.lng) > 0.03) {
                reiniciarConfirmacionMapa();
                seleccionMapaPendiente = { lat: lat, lng: lng, cantidad: 0, ultimoClic: ahora };
                mapa.doubleClickZoom.disable();
                dobleClickZoomDesactivado = true;
            }
            seleccionMapaPendiente.cantidad++;
            seleccionMapaPendiente.ultimoClic = ahora;

            if (seleccionMapaPendiente.cantidad < 3) {
                var restantes = 3 - seleccionMapaPendiente.cantidad;
                M.mostrarAviso(
                    'Sitio seleccionado. Haz clic o toca el mismo lugar ' + restantes +
                    (restantes === 1 ? ' vez más' : ' veces más') +
                    ' para mostrar la ayuda y escuchar la ubicación.',
                    'info',
                    3000
                );
                clearTimeout(temporizadorConfirmacionMapa);
                temporizadorConfirmacionMapa = setTimeout(reiniciarConfirmacionMapa, 5000);
                return;
            }

            reiniciarConfirmacionMapa();
            var nombreCatastral;
            try {
                nombreCatastral = await barrioCatastralEnCoordenadas(lat, lng);
            } catch (error) {
                console.error('No se pudo consultar la cartografía catastral para el punto del mapa.', error);
                M.mostrarAviso('No se pudo consultar la cartografía catastral para identificar este punto.', 'error', 7000);
                return;
            }

            var barriosDisponibles = mapaBarriosDisponibles();
            var nombreLugar = nombreCatastral
                ? (barriosDisponibles.get(normalizar(nombreCatastral)) || nombreCatastral)
                : 'Ubicación seleccionada';
            var detalleTexto = nombreCatastral
                ? 'Punto seleccionado dentro del barrio ' + nombreLugar + '.'
                : 'El punto no está dentro de un barrio de la cartografía catastral.';
            var textoVoz = nombreCatastral
                ? 'Punto seleccionado dentro del barrio ' + nombreLugar + '.'
                : 'El punto seleccionado no coincide con un barrio catastral.';

            if (capas.marcadorClick) {
                mapa.removeLayer(capas.marcadorClick);
            }

            var iconoClick = L.divIcon({
                className: 'mu-click-marker-wrap',
                html: '<div class="mu-click-pulse"></div><div class="mu-click-dot"><i class="fas fa-location-crosshairs"></i></div>',
                iconSize: [36, 36],
                iconAnchor: [18, 18],
                popupAnchor: [0, -18]
            });

            var accionesBarrio = nombreCatastral
                ? '  <div class="mu-popup__actions">' +
                    '    <button type="button" class="mu-popup__btn-action mu-popup__btn--orig" data-set-origin="' + M.escapeHtml(nombreLugar) + '"><i class="fas fa-play"></i> Fijar como Origen (A)</button>' +
                    '    <button type="button" class="mu-popup__btn-action mu-popup__btn--dest" data-set-dest="' + M.escapeHtml(nombreLugar) + '"><i class="fas fa-flag"></i> Fijar como Destino (B)</button>' +
                    (global.BustrakerNotificaciones ? '    <button type="button" class="mu-popup__btn-speak" data-speak="' + M.escapeHtml(textoVoz) + '"><i class="fas fa-volume-high"></i> Escuchar</button>' : '') +
                    '  </div>'
                : '';
            var popupContent =
                '<div class="mu-popup mu-popup--pro mu-popup--click">' +
                '  <div class="mu-popup__banner mu-popup__banner--click">' +
                '    <i class="fas fa-crosshairs"></i><span>Punto interactivo</span>' +
                '  </div>' +
                '  <div class="mu-popup__body">' +
                '    <strong class="mu-popup__title">' + M.escapeHtml(nombreLugar) + '</strong>' +
                '    <p class="mu-popup__nota"><i class="fas fa-bullseye"></i> ' + M.escapeHtml(detalleTexto) + '</p>' +
                '  </div>' + accionesBarrio +
                '</div>';

            capas.marcadorClick = L.marker([lat, lng], { icon: iconoClick, riseOnHover: true })
                .addTo(mapa)
                .bindPopup(popupContent)
                .openPopup();

            if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                global.BustrakerNotificaciones.hablar(textoVoz, false);
            }
        }

        function reiniciarConfirmacionMapa() {
            if (temporizadorConfirmacionMapa) {
                clearTimeout(temporizadorConfirmacionMapa);
                temporizadorConfirmacionMapa = null;
            }
            seleccionMapaPendiente = null;
            if (dobleClickZoomDesactivado) {
                mapa.doubleClickZoom.enable();
                dobleClickZoomDesactivado = false;
            }
        }

        function hablarItinerarioGuiado() {
            if (!estado.activo) {
                var aviso = 'No hay ningún viaje planificado aún. Por favor selecciona tu barrio de origen y destino y pulsa Planificar.';
                M.mostrarAviso(aviso, 'warn');
                if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                    global.BustrakerNotificaciones.hablar(aviso, true);
                }
                return;
            }

            var tramo = estado.activo;
            var rutas = tramo.tramos.map(function (t) { return t.ruta.nombre; }).join(' y ');
            var numParadas = estado.items ? estado.items.length : 0;
            var distText = estado.resumenEstimado ? estado.resumenEstimado.distanciaKm.toFixed(1) + ' kilómetros' : '';
            var tiempoText = estado.resumenEstimado ? estado.resumenEstimado.tiempoMin + ' minutos' : '';
            var origenText = mayuscula(tramo.barrios[0]);
            var destinoText = mayuscula(tramo.barrios[tramo.barrios.length - 1]);

            var narrativa = 'Itinerario de viaje desde ' + origenText + ' hacia ' + destinoText + '. ';
            narrativa += 'Ruta recomendada: ' + rutas + '. ';
            if (numParadas > 0) {
                narrativa += 'El recorrido cuenta con ' + numParadas + ' puntos y paradas en total. ';
            }
            if (distText && tiempoText) {
                narrativa += 'Distancia calculada: ' + distText + ', con un tiempo aproximado en tránsito de ' + tiempoText + '. ';
            }
            if (tramo.puntosTransbordo && tramo.puntosTransbordo.length > 0) {
                narrativa += 'Atención: Este viaje requiere ' + tramo.puntosTransbordo.length + ' transbordo. ';
                tramo.puntosTransbordo.forEach(function (pt) {
                    narrativa += pt.detalle + '. ';
                });
            } else {
                narrativa += 'Este es un trayecto directo sin transbordos. ';
            }
            narrativa += 'Para escuchar los detalles de cada parada, pulsa sobre ella en la lista o en el mapa.';

            if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                global.BustrakerNotificaciones.chime();
                global.BustrakerNotificaciones.hablar(narrativa, true);
                global.BustrakerNotificaciones.anunciarLector(narrativa);
            }
        }

        /* ===================== DATOS ===================== */
        async function cargarDatos() {
            mostrarEsqueleto();
            M.mostrarCargando('Preparando el mapa y las rutas…');
            try {
                var resultados = await Promise.all([
                    M.fetchJSON(M.url('/api/barrios/todos'), 20000),
                    M.fetchJSON(M.url('/api/rutas-con-coordenadas'), 20000),
                    cargarBarriosCartograficos()
                ]);
                procesarBarrios(resultados[0] || []);
                procesarRutas(resultados[1] || []);
                if (estado.favoritosHabilitados) await cargarFavoritos();
                poblarOrigen();
                restaurarDesdeURL();
                pintarResultados();
                actualizarTelemetriaPanel();
                renderizarAccesosRapidos();
                el.btnSeguirUbicacion.disabled = false;
            } catch (error) {
                console.error('Error cargando datos de viaje:', error);
                M.mostrarAviso('No se pudieron cargar las rutas. Revisa tu conexión e intenta de nuevo.', 'error', 8000);
                pintarErrorCarga();
            } finally {
                M.ocultarCargando();
            }
        }

        function evaluarLlegada() {
            if (!privado || !estado.activo || !estado.ubicacion || estado.resumenConfirmado
                || !Number.isFinite(estado.ubicacion.precision) || estado.ubicacion.precision > 65) {
                estado.llegadaCandidata = 0;
                estado.llegadaInicioTimestamp = null;
                return;
            }
            var destino = estado.barrios.find(function (barrio) {
                return barrio.nombreN === estado.destino
                    && Number.isFinite(barrio.lat) && Number.isFinite(barrio.lng);
            });
            if (!destino) return;

            var radioMetros = destino.coordenadaEstimada ? 650 : 300;
            var distanciaMetros = haversineKm(
                estado.ubicacion.lat, estado.ubicacion.lng, destino.lat, destino.lng) * 1000;
            if (distanciaMetros > radioMetros + estado.ubicacion.precision) {
                estado.llegadaCandidata = 0;
                estado.llegadaInicioTimestamp = null;
                estado.llegadaAvisada = false;
                return;
            }
            if (!estado.movimientoRuta.detectado || estado.llegadaAvisada) {
                estado.llegadaCandidata = 0;
                estado.llegadaInicioTimestamp = null;
                return;
            }

            var timestamp = estado.ubicacion.timestamp;
            if (estado.llegadaInicioTimestamp === null) {
                estado.llegadaInicioTimestamp = timestamp;
                estado.llegadaCandidata = 1;
            } else if (timestamp - estado.llegadaInicioTimestamp >= 3000) {
                estado.llegadaCandidata = 2;
                if (estado.llegadaCandidata >= 2) {
                    estado.llegadaAvisada = true;
                    expandirPanelSeguimiento(true);
                    mostrarDialogoLlegada(true);
                }
            }
        }

        function procesarBarrios(lista) {
            estado.barrios = [];
            estado.coordenadas = {};
            lista.forEach(function (b) {
                var lat = Number.parseFloat(b.latitud), lng = Number.parseFloat(b.longitud);
                var n = normalizar(b.nombre);
                if (!n) return;
                estado.barrios.push({
                    nombre: b.nombre, nombreN: n, lat: lat, lng: lng,
                    coordenadaEstimada: b.coordenadaEstimada === true,
                    contextoDisponible: b.contextoDisponible === true,
                    contexto: b.contexto || null
                });
                if (Number.isFinite(lat) && Number.isFinite(lng)) estado.coordenadas[n] = { lat: lat, lng: lng };
            });
        }

        function procesarRutas(lista) {
            estado.servidos = new Map();
            estado.rutas = lista.filter(function (r) {
                return (r.estado == null || r.estado === 'ACTIVA')
                    && r.ordenBarriosConfirmado === true
                    && Array.isArray(r.barriosOrdenados)
                    && r.barriosOrdenados.length >= 2
                    && r.barriosOrdenados.every(function (barrio) {
                        return typeof barrio === 'string' && normalizar(barrio);
                    });
            }).map(function (r) {
                var barrios = r.barriosOrdenados.slice();
                var barriosN = barrios.map(normalizar);
                barrios.forEach(function (nombre, i) { if (!estado.servidos.has(barriosN[i])) estado.servidos.set(barriosN[i], nombre); });
                var legacyStops = normalizarParadas(r.paradas || []);
                var stopsByDirection = r.paradasPorSentido || {};
                var idaStops = normalizarParadas(stopsByDirection.IDA || []);
                var vueltaStops = normalizarParadas(stopsByDirection.VUELTA || []);
                if (!idaStops.length && !Object.keys(stopsByDirection).length) idaStops = legacyStops;
                var ruta = {
                    id: r.id, nombre: r.nombre, hora: r.horaAproximada,
                    descripcion: r.descripcion || null,
                    accesibleMovilidadReducida: r.accesibleMovilidadReducida === true,
                    observacionesAccesibilidad: r.observacionesAccesibilidad || null,
                    barrios: barrios, barriosN: barriosN, paradas: legacyStops,
                    buses: r.buses || [], coordenadas: r.coordenadasBarrios || {},
                    coordenadasEstimadas: new Set((r.coordenadasEstimadas || []).map(normalizar))
                };
                var sentidos = [Object.assign({}, ruta, {
                    sentido: 'IDA',
                    barrios: barrios,
                    barriosN: barriosN,
                    paradas: indexarParadas(idaStops, barriosN)
                })];
                if (vueltaStops.length) {
                    var barriosVuelta = barrios.slice().reverse();
                    var barriosN_vuelta = barriosN.slice().reverse();
                    sentidos.push(Object.assign({}, ruta, {
                        sentido: 'VUELTA',
                        barrios: barriosVuelta,
                        barriosN: barriosN_vuelta,
                        paradas: indexarParadas(vueltaStops, barriosN_vuelta)
                    }));
                }
                ruta.sentidosDisponibles = sentidos.map(function (sentido) { return sentido.sentido; });
                sentidos.forEach(function (sentido) {
                    sentido.sentidosDisponibles = ruta.sentidosDisponibles;
                });
                ruta.sentidos = sentidos;
                return ruta;
            });
        }

        function normalizarParadas(paradas) {
            return (paradas || [])
                .filter(function (parada) {
                    return parada && parada.nombre && parada.estado !== 'INACTIVA';
                })
                .map(function (parada, indice) {
                    var tieneCoordenadas = parada.latitud != null && parada.longitud != null
                        && Number.isFinite(Number(parada.latitud)) && Number.isFinite(Number(parada.longitud));
                    var barrioN = normalizar(parada.barrio || '');
                    return {
                        id: parada.id, nombre: parada.nombre, barrio: parada.barrio, barrioN: barrioN,
                        referencia: parada.referencia, ubicacion: parada.ubicacion,
                        orden: parada.orden == null ? indice + 1 : Number(parada.orden),
                        lat: tieneCoordenadas ? Number(parada.latitud) : null,
                        lng: tieneCoordenadas ? Number(parada.longitud) : null,
                        accesibleMovilidadReducida: parada.accesibleMovilidadReducida === true,
                        observacionesAccesibilidad: parada.observacionesAccesibilidad || null,
                        indiceBarrio: null
                    };
                })
                .sort(function (a, b) { return a.orden - b.orden; });
        }

        function indexarParadas(paradas, barriosN) {
            var cursor = 0;
            return paradas.map(function (parada) {
                if (!parada.barrioN) return parada;
                for (var indice = cursor; indice < barriosN.length; indice++) {
                    if (barriosN[indice] === parada.barrioN) {
                        parada.indiceBarrio = indice;
                        cursor = indice;
                        break;
                    }
                }
                return parada;
            });
        }

        function nombreRutaEnSentido(ruta) {
            return ruta.nombre + ' · ' + (ruta.sentido === 'VUELTA' ? 'Vuelta' : 'Ida');
        }

        async function cargarFavoritos() {
            try {
                var favoritos = await M.fetchJSON(M.url('/api/favoritos'), 15000);
                if (!Array.isArray(favoritos)) {
                    throw new Error('La respuesta de favoritos no tiene el formato esperado.');
                }
                estado.favoritos = favoritos;
                actualizarBarriosFavoritos();
            } catch (error) {
                console.error('Error cargando favoritos:', error);
                estado.favoritos = [];
                actualizarBarriosFavoritos();
                M.mostrarAviso('No se pudieron cargar tus favoritos. El planificador seguirá funcionando.', 'warn', 7000);
            }
            try {
                var trayectos = await M.fetchJSON(M.url('/api/favoritos/trayectos'), 15000);
                if (!Array.isArray(trayectos)) {
                    throw new Error('La respuesta de trayectos favoritos no tiene el formato esperado.');
                }
                estado.trayectosFavoritos = trayectos;
                actualizarBarriosFavoritos();
            } catch (error) {
                console.error('Error cargando trayectos favoritos:', error);
                estado.trayectosFavoritos = [];
                actualizarBarriosFavoritos();
                M.mostrarAviso('No se pudieron cargar los trayectos guardados. Las demás funciones siguen disponibles.', 'warn', 7000);
            }
        }

        function actualizarBarriosFavoritos() {
            estado.barriosFavoritos = new Set();
            estado.favoritos.forEach(function (favorito) {
                (Array.isArray(favorito.barrios) ? favorito.barrios : []).forEach(function (barrio) {
                    var nombre = normalizar(barrio);
                    if (nombre) estado.barriosFavoritos.add(nombre);
                });
            });
            estado.trayectosFavoritos.forEach(function (trayecto) {
                (Array.isArray(trayecto.barrios) ? trayecto.barrios : []).forEach(function (barrio) {
                    var nombre = normalizar(barrio);
                    if (nombre) estado.barriosFavoritos.add(nombre);
                });
            });
        }

        function actualizarTelemetriaPanel() {
            var totalRutas = String(estado.rutas.length);
            var totalBarrios = String(mapaBarriosDisponibles().size);
            var totalFavoritos = String(estado.favoritos.length + estado.trayectosFavoritos.length);
            if (el.pubTelemetryRutas) el.pubTelemetryRutas.textContent = totalRutas;
            if (el.pubTelemetryBarrios) el.pubTelemetryBarrios.textContent = totalBarrios;
            if (el.privTelemetryRutas) el.privTelemetryRutas.textContent = totalRutas;
            if (el.privTelemetryBarrios) el.privTelemetryBarrios.textContent = totalBarrios;
            if (el.privTelemetryFavoritos) el.privTelemetryFavoritos.textContent = totalFavoritos;
        }

        function renderizarAccesosRapidos() {
            var cont = el.panelFavoritosRapidos;
            if (!privado || !cont) return;
            vaciar(cont);
            cont.hidden = false;

            var cabecera = h('div', 'quick-favs-dock__head');
            var titulo = h('span', 'quick-favs-dock__title');
            titulo.appendChild(icono('fas fa-bolt'));
            titulo.appendChild(document.createTextNode(' Accesos rápidos'));
            cabecera.appendChild(titulo);
            var contador = h('span', 'quick-favs-dock__count',
                (estado.trayectosFavoritos.length + estado.favoritos.length) + ' guardados');
            cabecera.appendChild(contador);
            cont.appendChild(cabecera);

            if (!estado.trayectosFavoritos.length && !estado.favoritos.length) {
                var pista = h('p', 'quick-favs-dock__empty');
                pista.appendChild(icono('far fa-star'));
                pista.appendChild(document.createTextNode(' Guarda un trayecto o una parada favorita para relanzarlo en un clic desde aquí.'));
                cont.appendChild(pista);
                return;
            }

            var lista = h('div', 'quick-favs-dock__chips');
            estado.trayectosFavoritos.slice(0, 4).forEach(function (trayecto) {
                if (!trayecto.origen || !trayecto.destino) return;
                var btn = h('button', 'quick-fav-chip quick-fav-chip--trip');
                btn.type = 'button';
                btn.title = 'Cargar y planificar: ' + trayecto.origen + ' → ' + trayecto.destino;
                btn.appendChild(icono('fas fa-route'));
                btn.appendChild(document.createTextNode(' ' + trayecto.origen + ' → ' + trayecto.destino));
                btn.addEventListener('click', function () {
                    el.origen.value = trayecto.origen;
                    alCambiarOrigen();
                    el.destino.disabled = false;
                    el.destino.value = trayecto.destino;
                    alCambiarDestino();
                    planificar();
                    M.mostrarAviso('Trayecto rápido cargado: ' + trayecto.origen + ' → ' + trayecto.destino, 'ok', 3500);
                });
                lista.appendChild(btn);
            });

            estado.favoritos.slice(0, 4).forEach(function (fav) {
                var chip = h('button', 'quick-fav-chip');
                chip.type = 'button';
                chip.appendChild(icono(fav.tipo === 'RUTA' ? 'fas fa-star' : 'fas fa-map-pin'));
                chip.appendChild(document.createTextNode(' ' + (fav.nombre || 'Favorito')));
                chip.addEventListener('click', function () {
                    var barrios = Array.isArray(fav.barrios) ? fav.barrios.filter(Boolean) : [];
                    if (barrios.length) {
                        el.origen.value = barrios[0];
                        alCambiarOrigen();
                        if (barrios.length >= 2) {
                            el.destino.disabled = false;
                            el.destino.value = barrios[barrios.length - 1];
                            alCambiarDestino();
                            planificar();
                        } else {
                            M.mostrarAviso('Origen fijado desde favorito: ' + barrios[0], 'ok', 3500);
                        }
                    }
                });
                lista.appendChild(chip);
            });
            cont.appendChild(lista);
        }

        /* ===================== ORIGEN / DESTINO ===================== */
        function nombreVisible(n) {
            if (estado.servidos.has(n)) return estado.servidos.get(n);
            var b = estado.barrios.find(function (x) { return x.nombreN === n; });
            return b ? b.nombre : n;
        }

        function llenarLista(datalist, nombres) {
            var fragmento = document.createDocumentFragment();
            nombres.forEach(function (nombre) {
                var o = document.createElement('option');
                o.value = mayuscula(nombre);
                fragmento.appendChild(o);
            });
            vaciar(datalist);
            datalist.appendChild(fragmento);
        }

        function ordenarNombres(nombres) {
            return nombres.slice().sort(function (a, b) {
                var favoritoA = estado.barriosFavoritos.has(normalizar(a));
                var favoritoB = estado.barriosFavoritos.has(normalizar(b));
                if (favoritoA !== favoritoB) return favoritoA ? -1 : 1;
                return a.localeCompare(b, 'es');
            });
        }

        function favoritoDe(tipo, objetivoId) {
            return estado.favoritos.find(function (favorito) {
                var id = tipo === 'RUTA' ? favorito.rutaId : favorito.paradaId;
                return favorito.tipo === tipo && String(id) === String(objetivoId);
            });
        }

        function sincronizarBotonesFavoritos() {
            document.querySelectorAll('[data-favorito-tipo][data-favorito-objetivo]').forEach(function (boton) {
                pintarBotonFavorito(
                    boton,
                    boton.getAttribute('data-favorito-tipo'),
                    boton.getAttribute('data-favorito-objetivo'),
                    boton.getAttribute('data-favorito-nombre'));
            });
        }

        function pintarBotonFavorito(boton, tipo, objetivoId, nombre) {
            var guardado = favoritoDe(tipo, objetivoId);
            vaciar(boton);
            boton.className = 'favorite-button' + (guardado ? ' favorite-button--active' : '');
            boton.type = 'button';
            boton.disabled = !estado.favoritosHabilitados;
            boton.setAttribute('data-favorito-tipo', tipo);
            boton.setAttribute('data-favorito-objetivo', String(objetivoId));
            boton.setAttribute('data-favorito-nombre', nombre);
            boton.setAttribute('aria-pressed', String(Boolean(guardado)));
            boton.setAttribute('aria-label', (guardado ? 'Quitar ' + nombre + ' de' : 'Guardar ' + nombre + ' en') +
                ' favoritos');
            boton.title = guardado ? 'Quitar de favoritos' : 'Guardar en favoritos';
            boton.appendChild(icono(guardado ? 'fas fa-star' : 'far fa-star'));
            boton.appendChild(document.createTextNode(guardado ? ' Guardada' : ' Guardar'));
        }

        function crearBotonFavorito(tipo, objetivoId, nombre) {
            var boton = h('button', 'favorite-button');
            pintarBotonFavorito(boton, tipo, objetivoId, nombre);
            boton.addEventListener('click', function () {
                alternarFavorito(tipo, objetivoId, boton);
            });
            return boton;
        }

        async function alternarFavorito(tipo, objetivoId, boton) {
            if (!estado.favoritosHabilitados || boton.disabled) return;
            var existente = favoritoDe(tipo, objetivoId);
            var nombre = nombreObjetivo(tipo, objetivoId);
            boton.disabled = true;
            try {
                var csrfToken = document.querySelector('meta[name="_csrf"]');
                var csrfHeader = document.querySelector('meta[name="_csrf_header"]');
                if (!csrfToken || !csrfHeader || !csrfToken.content || !csrfHeader.content) {
                    throw new Error('No se pudo validar la sesión. Recarga la página e inténtalo de nuevo.');
                }

                var headers = { Accept: 'application/json' };
                headers[csrfHeader.content] = csrfToken.content;
                var opciones = { method: existente ? 'DELETE' : 'POST', credentials: 'same-origin', headers: headers };
                var endpoint = '/api/favoritos';
                if (existente) {
                    endpoint += '/' + encodeURIComponent(existente.id);
                } else {
                    headers['Content-Type'] = 'application/json';
                    opciones.body = JSON.stringify({
                        tipo: tipo,
                        rutaId: tipo === 'RUTA' ? Number(objetivoId) : null,
                        paradaId: tipo === 'PARADA' ? Number(objetivoId) : null
                    });
                }

                var respuesta = await fetch(M.url(endpoint), opciones);
                if (!respuesta.ok) {
                    var error = await respuesta.json().catch(function () { return {}; });
                    throw new Error(error.message || 'No se pudo actualizar el favorito.');
                }
                if (existente) {
                    estado.favoritos = estado.favoritos.filter(function (favorito) {
                        return String(favorito.id) !== String(existente.id);
                    });
                    M.mostrarAviso('Se quitó ' + nombreObjetivo(tipo, objetivoId) + ' de tus favoritos.', 'ok');
                } else {
                    var agregado = await respuesta.json();
                    if (!agregado || !agregado.id) {
                        throw new Error('El servidor no confirmó el favorito guardado.');
                    }
                    if (!favoritoDe(tipo, objetivoId)) estado.favoritos.push(agregado);
                    M.mostrarAviso('Se guardó ' + agregado.nombre + ' en tus favoritos.', 'ok');
                }
                actualizarBarriosFavoritos();
                poblarOrigen();
                poblarDestino();
                sincronizarBotonesFavoritos();
                actualizarTelemetriaPanel();
                renderizarAccesosRapidos();
            } catch (error) {
                console.error('Error actualizando favorito:', error);
                M.mostrarAviso(error.message || 'No se pudo actualizar el favorito. Inténtalo nuevamente.', 'error', 8000);
            } finally {
                boton.disabled = false;
                sincronizarBotonesFavoritos();
            }
        }

        function nombreObjetivo(tipo, objetivoId) {
            var favorito = favoritoDe(tipo, objetivoId);
            if (favorito) return favorito.nombre;
            var ruta = estado.rutas.find(function (item) { return String(item.id) === String(objetivoId); });
            if (ruta && tipo === 'RUTA') return ruta.nombre;
            var parada = estado.rutas.reduce(function (resultado, item) {
                return resultado || item.paradas.find(function (punto) {
                    return String(punto.id) === String(objetivoId);
                });
            }, null);
            return parada ? parada.nombre : 'el elemento';
        }

        function cargarBarriosCartograficos() {
            return M.obtenerCartografiaBarrios().then(function (cartografia) {
                if (!estado.barriosCartograficos.size) {
                    cartografia.features.forEach(function (feature) {
                        var nombre = String(feature && feature.properties && feature.properties.nombre || '').trim();
                        var nombreN = normalizar(nombre);
                        if (nombreN && !estado.barriosCartograficos.has(nombreN)) {
                            estado.barriosCartograficos.set(nombreN, nombre);
                        }
                    });
                    if (estado.barriosCartograficos.size) {
                        poblarOrigen();
                        poblarDestino();
                        if (el.listaExplorarBarrios) {
                            llenarLista(el.listaExplorarBarrios, ordenarNombres(Array.from(estado.barriosCartograficos.values())));
                        }
                    }
                }
                return cartografia;
            });
        }

        function puntoSobreSegmento(lng, lat, a, b) {
            if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) return false;
            var productoCruzado = (lng - a[0]) * (b[1] - a[1]) - (lat - a[1]) * (b[0] - a[0]);
            var tolerancia = 1e-10;
            return Math.abs(productoCruzado) <= tolerancia
                && lng >= Math.min(a[0], b[0]) - tolerancia && lng <= Math.max(a[0], b[0]) + tolerancia
                && lat >= Math.min(a[1], b[1]) - tolerancia && lat <= Math.max(a[1], b[1]) + tolerancia;
        }

        function puntoEnAnillo(lng, lat, anillo) {
            if (!Array.isArray(anillo) || anillo.length < 3) return false;
            var dentro = false;
            for (var i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
                var actual = anillo[i], anterior = anillo[j];
                if (!Array.isArray(actual) || !Array.isArray(anterior)) continue;
                if (puntoSobreSegmento(lng, lat, anterior, actual)) return true;
                if ((actual[1] > lat) !== (anterior[1] > lat)
                    && lng < (anterior[0] - actual[0]) * (lat - actual[1])
                    / (anterior[1] - actual[1]) + actual[0]) {
                    dentro = !dentro;
                }
            }
            return dentro;
        }

        function geometriaContienePunto(geometria, lng, lat) {
            if (!geometria || !Array.isArray(geometria.coordinates)) return false;
            var poligonos = geometria.type === 'Polygon'
                ? [geometria.coordinates]
                : (geometria.type === 'MultiPolygon' ? geometria.coordinates : []);
            return poligonos.some(function (anillos) {
                if (!Array.isArray(anillos) || !anillos.length || !puntoEnAnillo(lng, lat, anillos[0])) {
                    return false;
                }
                return !anillos.slice(1).some(function (hueco) {
                    return puntoEnAnillo(lng, lat, hueco);
                });
            });
        }

        function distanciaPuntoSegmentoMetros(lng, lat, a, b) {
            if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) return Infinity;
            var metrosPorGradoLongitud = 111320 * Math.cos(lat * Math.PI / 180);
            var ax = (a[0] - lng) * metrosPorGradoLongitud;
            var ay = (a[1] - lat) * 110540;
            var bx = (b[0] - lng) * metrosPorGradoLongitud;
            var by = (b[1] - lat) * 110540;
            var dx = bx - ax, dy = by - ay;
            var longitudCuadrada = dx * dx + dy * dy;
            var fraccion = longitudCuadrada > 0
                ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / longitudCuadrada))
                : 0;
            return Math.hypot(ax + fraccion * dx, ay + fraccion * dy);
        }

        function distanciaAContornoMetros(geometrias, lng, lat) {
            var minima = Infinity;
            geometrias.forEach(function (geometria) {
                var poligonos = geometria && geometria.type === 'Polygon'
                    ? [geometria.coordinates]
                    : (geometria && geometria.type === 'MultiPolygon' ? geometria.coordinates : []);
                poligonos.forEach(function (anillos) {
                    if (!Array.isArray(anillos)) return;
                    anillos.forEach(function (anillo) {
                        if (!Array.isArray(anillo) || anillo.length < 2) return;
                        for (var i = 0; i < anillo.length; i++) {
                            minima = Math.min(minima, distanciaPuntoSegmentoMetros(
                                lng, lat, anillo[i], anillo[(i + 1) % anillo.length]));
                        }
                    });
                });
            });
            return minima;
        }

        function barrioCatastralEnCoordenadas(lat, lng, precision) {
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return Promise.resolve(null);
            return cargarBarriosCartograficos().then(function (cartografia) {
                var coincidencias = new Map();
                for (var i = 0; i < cartografia.features.length; i++) {
                    var feature = cartografia.features[i];
                    var nombre = String(feature && feature.properties && feature.properties.nombre || '').trim();
                    if (!nombre || !geometriaContienePunto(feature.geometry, lng, lat)) continue;
                    var clave = normalizar(nombre);
                    if (!coincidencias.has(clave)) {
                        coincidencias.set(clave, { nombre: nombre, geometrias: [] });
                    }
                    coincidencias.get(clave).geometrias.push(feature.geometry);
                }
                if (coincidencias.size !== 1) return null;

                var candidato = Array.from(coincidencias.values())[0];
                if (Number.isFinite(precision) && precision >= 0
                        && distanciaAContornoMetros(candidato.geometrias, lng, lat) <= precision) {
                    return null;
                }
                return candidato.nombre;
            });
        }

        /* ===================== EXPLORADOR DE BARRIOS CATASTRALES ===================== */
        function alternarLimitesBarrios(activar) {
            if (activar) {
                cargarBarriosCartograficos().then(function (cartografia) {
                    if (capas.limitesBarrios.getLayers().length === 0) {
                        L.geoJSON(cartografia, {
                            style: {
                                color: '#0ea5e9',
                                weight: 1.5,
                                opacity: 0.85,
                                fillColor: '#14b8a6',
                                fillOpacity: 0.045
                            },
                            onEachFeature: function (feature, layer) {
                                var nom = String(feature && feature.properties && feature.properties.nombre || '').trim();
                                if (nom) {
                                    layer.bindTooltip(
                                        '<span class="mu-tooltip__kicker">Barrio</span> <strong>' + M.escapeHtml(nom) + '</strong>',
                                        { sticky: true, className: 'mu-tooltip mu-tooltip--barrio' }
                                    );
                                    layer.on('mouseover', function () {
                                        if (typeof layer.setStyle === 'function') {
                                            layer.setStyle({ weight: 2.6, fillOpacity: 0.16, color: '#38bdf8' });
                                        }
                                    });
                                    layer.on('mouseout', function () {
                                        if (typeof layer.setStyle === 'function') {
                                            layer.setStyle({ weight: 1.5, fillOpacity: 0.045, color: '#0ea5e9' });
                                        }
                                    });
                                    layer.on('click', function (e) {
                                        L.DomEvent.stopPropagation(e);
                                        if (el.inputExplorarBarrio) el.inputExplorarBarrio.value = nom;
                                        resaltarBarrioCatastral(nom);
                                    });
                                }
                            }
                        }).addTo(capas.limitesBarrios);
                    }
                    capas.limitesBarrios.addTo(mapa);
                    M.mostrarAviso('Límites catastrales de barrios activados en el mapa.', 'info', 3500);
                });
            } else {
                mapa.removeLayer(capas.limitesBarrios);
            }
        }

        function limpiarResaltadoBarrio() {
            if (capas.barrioResaltado) {
                mapa.removeLayer(capas.barrioResaltado);
                capas.barrioResaltado = null;
            }
            if (capas.barrioCentroide) {
                mapa.removeLayer(capas.barrioCentroide);
                capas.barrioCentroide = null;
            }
            if (el.fichaBarrioCatastral) el.fichaBarrioCatastral.hidden = true;
            if (el.btnLimpiarResaltadoBarrio) el.btnLimpiarResaltadoBarrio.hidden = true;
        }

        function resaltarBarrioCatastral(nombre) {
            if (!nombre || !nombre.trim()) {
                M.mostrarAviso('Escribe o selecciona un barrio para enfocarlo en el mapa.', 'info', 3500);
                return;
            }
            var nombreN = normalizar(nombre.trim());
            cargarBarriosCartograficos().then(function (cartografia) {
                var features = cartografia.features.filter(function (feature) {
                    var nombreFeature = String(feature && feature.properties && feature.properties.nombre || '').trim();
                    return normalizar(nombreFeature) === nombreN;
                });
                if (!features.length) {
                    M.mostrarAviso('No se encontró el límite catastral para: ' + nombre, 'warn', 5000);
                    return;
                }

                if (capas.barrioResaltado) {
                    mapa.removeLayer(capas.barrioResaltado);
                    capas.barrioResaltado = null;
                }
                if (capas.barrioCentroide) {
                    mapa.removeLayer(capas.barrioCentroide);
                    capas.barrioCentroide = null;
                }

                var nombreOficial = String(features[0].properties.nombre || nombre).toUpperCase();
                var capaPoligono = L.geoJSON({ type: 'FeatureCollection', features: features }, {
                    style: {
                        color: privado ? '#38bdf8' : '#2563eb',
                        weight: 3,
                        opacity: 1,
                        fillColor: '#3b82f6',
                        fillOpacity: 0.22,
                        dashArray: '5, 4'
                    }
                }).addTo(mapa);
                capas.barrioResaltado = capaPoligono;

                var limitesBarrio = capaPoligono.getBounds();
                mapa.fitBounds(limitesBarrio, {
                    padding: [50, 50],
                    maxZoom: 16,
                    animate: true
                });

                var rutasPasan = estado.rutas.filter(function (r) {
                    return r.barriosN && r.barriosN.includes(nombreN);
                });

                if (limitesBarrio && limitesBarrio.isValid()) {
                    var centroideHtml =
                        '<div class="bp-barrio-centroid">' +
                        '  <i class="fas fa-draw-polygon" aria-hidden="true"></i>' +
                        '  <span>' + M.escapeHtml(nombreOficial) + '</span>' +
                        '  <span class="bp-barrio-centroid__count">' + rutasPasan.length +
                        (rutasPasan.length === 1 ? ' ruta' : ' rutas') + '</span>' +
                        '</div>';
                    capas.barrioCentroide = L.marker(limitesBarrio.getCenter(), {
                        icon: L.divIcon({
                            className: 'bp-barrio-centroid-wrap',
                            html: centroideHtml,
                            iconSize: [180, 28],
                            iconAnchor: [90, 14]
                        }),
                        interactive: false
                    }).addTo(mapa);
                }

                var infoTerritorial = '';
                var zonaDatos = estado.barrios.find(function (b) { return b.nombreN === nombreN; });
                if (zonaDatos && zonaDatos.contexto) {
                    var ctx = zonaDatos.contexto;
                    var partesCtx = [];
                    if (ctx.localidadOficial) partesCtx.push('Localidad: ' + M.escapeHtml(ctx.localidadOficial));
                    if (ctx.poblacion != null && Number.isFinite(Number(ctx.poblacion))) {
                        partesCtx.push(new Intl.NumberFormat('es-CO').format(Number(ctx.poblacion)) + ' hab. reg.');
                    }
                    if (partesCtx.length) {
                        infoTerritorial = '<p class="ficha-barrio__ctx"><i class="fas fa-chart-pie" aria-hidden="true"></i> ' +
                            partesCtx.join(' · ') + '</p>';
                    }
                }

                var htmlRutas = rutasPasan.length
                    ? '<div class="ficha-barrio__rutas">' +
                      '  <strong><i class="fas fa-bus"></i> ' + rutasPasan.length + ' ruta(s) verificadas cruzan este barrio:</strong>' +
                      '  <ul>' + rutasPasan.slice(0, 5).map(function (r, idx) {
                          var pmrBadge = r.accesibleMovilidadReducida ? ' <i class="fas fa-wheelchair" title="Accesible PMR"></i>' : '';
                          return '<li><button type="button" class="badge-ruta badge-ruta--tramo-' + ((idx % 3) + 1) +
                              '" data-barrio-ruta="' + M.escapeHtml(nombreOficial) + '">' +
                              M.escapeHtml(r.nombre) + pmrBadge + '</button></li>';
                      }).join('') + (rutasPasan.length > 5 ? '<li><em>+' + (rutasPasan.length - 5) + ' más</em></li>' : '') +
                      '  </ul>' +
                      '</div>'
                    : '<p class="ficha-barrio__sin-rutas"><i class="fas fa-info-circle"></i> Sin rutas verificadas directas en el catálogo actual.</p>';

                var contenidoFicha =
                    '<div class="ficha-barrio__card">' +
                    '  <div class="ficha-barrio__head">' +
                    '    <div class="ficha-barrio__badge"><i class="fas fa-shield-halved"></i> Catastro Oficial</div>' +
                    '    <h4 class="ficha-barrio__nombre">' + M.escapeHtml(nombreOficial) + '</h4>' +
                    '    <span class="ficha-barrio__sub">Límites y cobertura según la cartografía catastral</span>' +
                    '  </div>' +
                    '  <div class="ficha-barrio__body">' +
                         infoTerritorial +
                         htmlRutas +
                    '  </div>' +
                    '  <div class="ficha-barrio__actions">' +
                    '    <button type="button" class="btn btn--principal btn--sm" data-set-origin="' + M.escapeHtml(nombreOficial) + '"><i class="fas fa-play"></i> Fijar como Origen (A)</button>' +
                    '    <button type="button" class="btn btn--secundario btn--sm" data-set-dest="' + M.escapeHtml(nombreOficial) + '"><i class="fas fa-flag"></i> Fijar como Destino (B)</button>' +
                    (global.BustrakerNotificaciones ? '    <button type="button" class="btn btn--texto btn--sm" data-speak="Barrio catastral ' + M.escapeHtml(nombreOficial) + ' con ' + rutasPasan.length + ' rutas disponibles"><i class="fas fa-volume-high"></i> Escuchar</button>' : '') +
                    '  </div>' +
                    '</div>';

                if (el.fichaBarrioCatastral) {
                    var detallesBarrio = el.fichaBarrioCatastral.closest('details');
                    if (detallesBarrio && !detallesBarrio.open) {
                        detallesBarrio.open = true;
                    }
                    el.fichaBarrioCatastral.innerHTML = contenidoFicha;
                    el.fichaBarrioCatastral.hidden = false;
                    el.fichaBarrioCatastral.querySelectorAll('[data-set-origin]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            global.dispatchEvent(new CustomEvent('bustraker:fijar-origen', {
                                detail: { barrio: btn.getAttribute('data-set-origin') }
                            }));
                        });
                    });
                    el.fichaBarrioCatastral.querySelectorAll('[data-set-dest]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            global.dispatchEvent(new CustomEvent('bustraker:fijar-destino', {
                                detail: { barrio: btn.getAttribute('data-set-dest') }
                            }));
                        });
                    });
                    el.fichaBarrioCatastral.querySelectorAll('[data-barrio-ruta]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            global.dispatchEvent(new CustomEvent('bustraker:fijar-origen', {
                                detail: { barrio: btn.getAttribute('data-barrio-ruta') }
                            }));
                        });
                    });
                    el.fichaBarrioCatastral.querySelectorAll('[data-speak]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                                global.BustrakerNotificaciones.hablar(btn.getAttribute('data-speak'), true);
                            }
                        });
                    });
                }
                if (el.btnLimpiarResaltadoBarrio) {
                    el.btnLimpiarResaltadoBarrio.hidden = false;
                }

                M.mostrarAviso('Barrio enfocado según la cartografía catastral: ' + nombreOficial + '.', 'ok', 4000);
                if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                    global.BustrakerNotificaciones.hablar('Barrio ' + nombreOficial + ' enfocado en el mapa', false);
                }
            });
        }

        function mapaBarriosDisponibles() {
            var disponibles = new Map();
            estado.barriosCartograficos.forEach(function (nombre, nombreN) {
                if (nombreN && !disponibles.has(nombreN)) {
                    disponibles.set(nombreN, nombre);
                }
            });
            estado.barrios.forEach(function (barrio) {
                if (barrio.nombreN && !disponibles.has(barrio.nombreN)) {
                    disponibles.set(barrio.nombreN, barrio.nombre);
                }
            });
            estado.servidos.forEach(function (nombre, nombreN) {
                if (nombreN && !disponibles.has(nombreN)) {
                    disponibles.set(nombreN, nombre);
                }
            });
            return disponibles;
        }

        function poblarOrigen() {
            llenarLista(el.listaOrigen, ordenarNombres(Array.from(mapaBarriosDisponibles().values())));
        }

        function destinosPermitidos(origenN) {
            var destinos = mapaBarriosDisponibles();
            destinos.delete(origenN);
            return destinos;
        }

        function poblarDestino() {
            if (!estado.origen) {
                el.destino.disabled = true;
                el.destino.placeholder = 'Primero elige el origen';
                llenarLista(el.listaDestino, []);
                return;
            }
            var destinos = Array.from(destinosPermitidos(estado.origen).values());
            el.destino.disabled = false;
            el.destino.placeholder = 'Escribe o elige el barrio de destino';
            llenarLista(el.listaDestino, ordenarNombres(destinos));
        }

        /** Devuelve el nombre normalizado si el texto coincide exactamente con un barrio válido, o ''. */
        function resolver(valor, permitidos) {
            var n = normalizar(valor);
            return n && permitidos.has(n) ? n : '';
        }

        function alCambiarOrigen() {
            var permitidos = mapaBarriosDisponibles();
            var n = resolver(el.origen.value, permitidos);
            if (n) el.origen.value = permitidos.get(n);
            if (n === estado.origen) return;
            estado.origen = n;
            estado.destino = '';
            el.destino.value = '';
            poblarDestino();
            limpiarMensajePlanificador();
            limpiarRuta();
            estado.tramos = [];
            estado.activo = null;
            estado.llegadaCandidata = 0;
            estado.llegadaInicioTimestamp = null;
            estado.llegadaAvisada = false;
            estado.resumenEstimado = null;
            estado.resumenConfirmado = false;
            actualizarPanelSeguimiento();
            ocultarDetalle();
            pintarResultados();
            actualizarURL();
        }

        function alCambiarDestino() {
            if (!estado.origen) return;
            var permitidos = destinosPermitidos(estado.origen);
            var n = resolver(el.destino.value, permitidos);
            if (n) el.destino.value = permitidos.get(n);
            if (n === estado.destino) return;
            estado.destino = n;
            limpiarMensajePlanificador();
            limpiarRuta();
            estado.tramos = [];
            estado.activo = null;
            estado.llegadaCandidata = 0;
            estado.llegadaInicioTimestamp = null;
            estado.llegadaAvisada = false;
            estado.resumenEstimado = null;
            estado.resumenConfirmado = false;
            actualizarPanelSeguimiento();
            ocultarDetalle();
            pintarResultados();
            actualizarURL();
        }

        function limpiarMensajePlanificador() {
            el.plannerStatus.textContent = 'Elige origen y destino.';
            el.plannerStatus.classList.remove('estado--error', 'estado--warning', 'estado--ok');
            el.plannerStatus.classList.add('estado--info');
            el.origen.removeAttribute('aria-invalid');
            el.destino.removeAttribute('aria-invalid');
        }

        function mostrarEstadoPlanificador(mensaje, tipo) {
            el.plannerStatus.textContent = mensaje;
            el.plannerStatus.classList.remove('estado--error', 'estado--warning', 'estado--ok', 'estado--info');
            if (tipo) el.plannerStatus.classList.add('estado--' + tipo);
        }

        function mostrarErrorPlanificador(mensaje, campo) {
            mostrarEstadoPlanificador(mensaje, 'error');
            if (campo) {
                campo.setAttribute('aria-invalid', 'true');
                campo.focus();
            }
        }

        function planificar() {
            limpiarMensajePlanificador();
            var barrios = mapaBarriosDisponibles();
            var origen = resolver(el.origen.value, barrios);
            if (!el.origen.value.trim()) {
                mostrarErrorPlanificador('Completa el barrio de origen para planificar el viaje.', el.origen);
                return;
            }
            if (!origen) {
                mostrarErrorPlanificador('Elige un barrio de origen de la lista.', el.origen);
                return;
            }
            var destinos = destinosPermitidos(origen);
            var destino = resolver(el.destino.value, destinos);
            if (!el.destino.value.trim()) {
                mostrarErrorPlanificador('Completa el barrio de destino para planificar el viaje.', el.destino);
                return;
            }
            if (!destino) {
                mostrarErrorPlanificador('Elige un barrio de destino distinto del origen.', el.destino);
                return;
            }
            estado.origen = origen;
            estado.destino = destino;
            el.origen.value = barrios.get(origen);
            el.destino.value = destinos.get(destino);
            buscar();
        }

        function invertir() {
            var o = el.origen.value, d = el.destino.value;
            if (!o && !d) return;
            el.origen.value = d;
            estado.origen = '';
            alCambiarOrigen();
            if (o) {
                el.destino.value = o;
                alCambiarDestino();
                if (estado.origen && estado.destino) {
                    planificar();
                } else if (!estado.destino && estado.origen) {
                    M.mostrarAviso('No hay rutas verificadas en el sentido contrario. Las rutas tienen un solo sentido de recorrido.', 'warn', 6500);
                }
            }
        }

        function reiniciarConsulta() {
            el.origen.value = '';
            alCambiarOrigen();
            limpiarRuta();
            mapa.flyTo(M.CENTRO, 13, { duration: 0.8 });
        }

        /* ===================== BÚSQUEDA DE TRAMOS ===================== */
        function paradasDelTramo(ruta, inicio, fin) {
            var ps = ruta.paradas;
            var primeraParada = ps.findIndex(function (parada) { return parada.indiceBarrio === inicio; });
            var ultimaParada = -1;
            for (var indice = ps.length - 1; indice >= 0; indice--) {
                if (ps[indice].indiceBarrio === fin) {
                    ultimaParada = indice;
                    break;
                }
            }
            return ps.filter(function (parada, indice) {
                if (parada.indiceBarrio != null) {
                    return parada.indiceBarrio >= inicio && parada.indiceBarrio <= fin;
                }
                if (parada.barrioN) return false;
                return primeraParada >= 0 && ultimaParada >= primeraParada
                    && indice >= primeraParada && indice <= ultimaParada;
            });
        }

        function crearTramo(ruta, inicio, fin) {
            return {
                ruta: ruta,
                sentido: ruta.sentido,
                indiceInicio: inicio,
                indiceFin: fin,
                barrios: ruta.barrios.slice(inicio, fin + 1),
                barriosN: ruta.barriosN.slice(inicio, fin + 1),
                paradas: paradasDelTramo(ruta, inicio, fin)
            };
        }

        function crearItinerario(tramos) {
            var barrios = [], barriosN = [];
            tramos.forEach(function (tramo) {
                tramo.barrios.forEach(function (barrio, indice) {
                    if (barriosN.length && indice === 0 && barriosN[barriosN.length - 1] === tramo.barriosN[indice]) return;
                    barrios.push(barrio);
                    barriosN.push(tramo.barriosN[indice]);
                });
            });
            var puntosTransbordo = tramos.slice(0, -1).map(function (tramo, indice) {
                var siguiente = tramos[indice + 1];
                var barrioN = tramo.barriosN[tramo.barriosN.length - 1];
                var indiceBajada = tramo.indiceFin;
                var indiceSubida = siguiente.indiceInicio;
                var bajar = tramo.paradas.filter(function (parada) {
                    return parada.indiceBarrio === indiceBajada;
                }).pop();
                var subir = siguiente.paradas.find(function (parada) {
                    return parada.indiceBarrio === indiceSubida;
                });
                var barrio = tramo.barrios[tramo.barrios.length - 1];
                var ubicacionesConocidas = bajar && subir
                    && Number.isFinite(bajar.lat) && Number.isFinite(bajar.lng)
                    && Number.isFinite(subir.lat) && Number.isFinite(subir.lng);
                var distanciaKm = ubicacionesConocidas
                    ? haversineKm(bajar.lat, bajar.lng, subir.lat, subir.lng)
                    : null;
                var mismoPunto = ubicacionesConocidas && distanciaKm <= 0.02;
                var mismaParada = ubicacionesConocidas
                    && normalizar(bajar.nombre) === normalizar(subir.nombre)
                    && mismoPunto;
                var detalle;
                if (mismaParada) {
                    detalle = 'Baja en ' + bajar.nombre + ' y aborda ' + nombreRutaEnSentido(siguiente.ruta) +
                        ' en esa misma parada (' + mayuscula(barrio) + ').';
                } else if (mismoPunto) {
                    detalle = 'Las paradas registradas para bajar (' + bajar.nombre + ') y abordar (' +
                        subir.nombre + ') están a menos de 20 m según sus coordenadas. Confirma en el lugar ' +
                        'que sea el punto correcto para tomar ' + nombreRutaEnSentido(siguiente.ruta) + '.';
                } else if (ubicacionesConocidas) {
                    detalle = 'Baja en ' + bajar.nombre + ' y camina hasta ' + subir.nombre +
                        ' para abordar ' + nombreRutaEnSentido(siguiente.ruta) + ' (' + mayuscula(barrio) +
                        '). Distancia directa estimada: ' + formatearDistancia(distanciaKm * 1000) +
                        '; no es una ruta peatonal.';
                } else if (bajar || subir) {
                    detalle = 'Transbordo en ' + mayuscula(barrio) + ': ' +
                        (bajar ? 'baja en ' + bajar.nombre : 'no hay parada de bajada registrada') + '; ' +
                        (subir ? 'la parada de abordaje es ' + subir.nombre : 'no hay parada de abordaje registrada') +
                        '. No se puede confirmar la caminata porque faltan coordenadas de paradas.';
                } else {
                    detalle = 'No hay paradas registradas para confirmar el transbordo en ' +
                        mayuscula(barrio) + ' hacia ' + nombreRutaEnSentido(siguiente.ruta) + '.';
                }
                return {
                    barrio: barrio, barrioN: barrioN, bajar: bajar, subir: subir,
                    distanciaKm: distanciaKm, mismaParada: mismaParada, mismoPunto: mismoPunto,
                    ubicacionesConocidas: !!ubicacionesConocidas,
                    caminataLarga: ubicacionesConocidas && distanciaKm >= 0.5,
                    detalle: detalle
                };
            });
            var transbordosSinCoordenadas = puntosTransbordo.filter(function (punto) {
                return !punto.ubicacionesConocidas;
            }).length;
            var distanciaTransbordosKm = puntosTransbordo.reduce(function (total, punto) {
                return total + (punto.ubicacionesConocidas ? punto.distanciaKm : 0);
            }, 0);
            var distanciaRecorridoKm = 0;
            var distanciaDisponible = true;
            tramos.forEach(function (tramo) {
                for (var indice = 1; indice < tramo.barrios.length; indice++) {
                    var anterior = coordenadasBarrioRuta(tramo.ruta, tramo.barrios[indice - 1], tramo.barriosN[indice - 1]);
                    var actual = coordenadasBarrioRuta(tramo.ruta, tramo.barrios[indice], tramo.barriosN[indice]);
                    if (!anterior || !actual) {
                        distanciaDisponible = false;
                        continue;
                    }
                    distanciaRecorridoKm += haversineKm(anterior.lat, anterior.lng, actual.lat, actual.lng);
                }
            });
            return {
                ruta: tramos[0].ruta,
                tramos: tramos,
                barrios: barrios,
                barriosN: barriosN,
                transbordos: Math.max(0, tramos.length - 1),
                puntosTransbordo: puntosTransbordo,
                transbordosSinCoordenadas: transbordosSinCoordenadas,
                distanciaTransbordosKm: distanciaTransbordosKm,
                distanciaRecorridoKm: distanciaDisponible ? distanciaRecorridoKm : null,
                puntajeRapidez: distanciaDisponible
                    ? distanciaRecorridoKm + distanciaTransbordosKm * 1.25
                        + puntosTransbordo.length * 0.8
                        + tramos.reduce(function (total, tramo) { return total + tramo.paradas.length; }, 0) * 0.04
                    : Infinity,
                paradas: tramos.reduce(function (total, tramo) { return total + tramo.paradas.length; }, 0)
            };
        }

        function coordenadasBarrioRuta(ruta, barrio, barrioN) {
            var coordenadas = ruta.coordenadas[barrio];
            if (Array.isArray(coordenadas) && coordenadas.length === 2) {
                var lat = Number(coordenadas[0]), lng = Number(coordenadas[1]);
                if (!ruta.coordenadasEstimadas.has(barrioN)
                    && Number.isFinite(lat) && Number.isFinite(lng)) return { lat: lat, lng: lng };
            }
            var respaldo = estado.barrios.find(function (item) { return item.nombreN === barrioN; });
            if (!respaldo || respaldo.coordenadaEstimada
                || !Number.isFinite(respaldo.lat) || !Number.isFinite(respaldo.lng)) return null;
            return { lat: respaldo.lat, lng: respaldo.lng };
        }

        function buscarTramos(origenN, destinoN) {
            var MAX_TRAMOS = estado.rutas.length, MAX_ESTADOS = 10000;
            var continuacionesPorBarrio = new Map();
            estado.rutas.forEach(function (ruta) {
                var rutaId = String(ruta.id);
                ruta.sentidos.forEach(function (sentido) {
                    for (var i = 0; i < sentido.barriosN.length - 1; i++) {
                        var barrioN = sentido.barriosN[i];
                        var set = continuacionesPorBarrio.get(barrioN);
                        if (!set) {
                            set = new Set();
                            continuacionesPorBarrio.set(barrioN, set);
                        }
                        set.add(rutaId);
                    }
                });
            });

            var pendientes = [{ ubicacion: origenN, tramos: [], rutasUsadas: [], visitados: [origenN] }];
            var cursor = 0;
            var resultados = [], itinerariosVistos = new Set(), estadosVistos = new Set(), procesados = 0;

            while (cursor < pendientes.length && procesados < MAX_ESTADOS) {
                var estadoBusqueda = pendientes[cursor++];
                procesados++;
                if (estadoBusqueda.tramos.length >= MAX_TRAMOS) continue;

                estado.rutas.forEach(function (ruta) {
                    var rutaId = String(ruta.id);
                    if (estadoBusqueda.rutasUsadas.indexOf(rutaId) >= 0) return;
                    ruta.sentidos.forEach(function (sentido) {
                        var indicesInicio = [];
                        sentido.barriosN.forEach(function (barrioN, indice) {
                            if (barrioN === estadoBusqueda.ubicacion) indicesInicio.push(indice);
                        });
                        indicesInicio.forEach(function (inicio) {
                            for (var fin = inicio + 1; fin < sentido.barriosN.length; fin++) {
                                var siguiente = sentido.barriosN[fin];
                                if (estadoBusqueda.visitados.indexOf(siguiente) >= 0 && siguiente !== destinoN) continue;
                                var tramos = estadoBusqueda.tramos.concat(crearTramo(sentido, inicio, fin));
                                if (siguiente === destinoN) {
                                    var clave = tramos.map(function (tramo) {
                                        return [tramo.ruta.id, tramo.sentido, tramo.indiceInicio, tramo.indiceFin].join(':');
                                    }).join(',');
                                    if (!itinerariosVistos.has(clave)) {
                                        itinerariosVistos.add(clave);
                                        resultados.push(crearItinerario(tramos));
                                    }
                                    continue;
                                }
                                if (tramos.length >= MAX_TRAMOS) continue;
                                var candidatos = continuacionesPorBarrio.get(siguiente);
                                if (!candidatos) continue;
                                var hayContinuacion = false;
                                candidatos.forEach(function (candId) {
                                    if (!hayContinuacion && candId !== rutaId && estadoBusqueda.rutasUsadas.indexOf(candId) < 0) {
                                        hayContinuacion = true;
                                    }
                                });
                                if (!hayContinuacion) continue;
                                var nuevosUsados = estadoBusqueda.rutasUsadas.concat(rutaId);
                                var claveEstado = nuevosUsados.join(',') + ':' + siguiente + ':'
                                    + tramos.map(function (tramo) {
                                        return [tramo.ruta.id, tramo.sentido, tramo.indiceInicio, tramo.indiceFin].join(':');
                                    }).join(',');
                                if (estadosVistos.has(claveEstado)) continue;
                                estadosVistos.add(claveEstado);
                                pendientes.push({
                                    ubicacion: siguiente,
                                    tramos: tramos,
                                    rutasUsadas: nuevosUsados,
                                    visitados: estadoBusqueda.visitados.concat(siguiente)
                                });
                            }
                        });
                    });
                });
            }

            resultados.sort(function (a, b) {
                var rutasA = a.tramos.map(function (tramo) { return nombreRutaEnSentido(tramo.ruta); }).join(' → ');
                var rutasB = b.tramos.map(function (tramo) { return nombreRutaEnSentido(tramo.ruta); }).join(' → ');
                return a.transbordos - b.transbordos
                    || a.puntajeRapidez - b.puntajeRapidez
                    || a.transbordosSinCoordenadas - b.transbordosSinCoordenadas
                    || a.paradas - b.paradas
                    || a.barrios.length - b.barrios.length
                    || rutasA.localeCompare(rutasB, 'es');
            });
            return resultados.slice(0, 3);
        }

        function buscar() {
            limpiarRuta();
            ocultarDetalle();
            estado.activo = null;
            estado.llegadaCandidata = 0;
            estado.llegadaInicioTimestamp = null;
            estado.llegadaAvisada = false;
            estado.resumenEstimado = null;
            estado.resumenConfirmado = false;
            actualizarPanelSeguimiento();
            estado.tramos = estado.origen && estado.destino ? buscarTramos(estado.origen, estado.destino) : [];
            pintarResultados();
            actualizarURL();
            if (estado.tramos.length) seleccionarTramo(estado.tramos[0]);
        }

        /* ===================== RESULTADOS ===================== */
        function mostrarEsqueleto() {
            vaciar(el.resultados);
            var fragmento = document.createDocumentFragment();

            var encabezado = h('div', 'esqueleto-estado');
            encabezado.setAttribute('role', 'status');
            encabezado.setAttribute('aria-live', 'polite');
            var aro = h('span', 'bt-inline-spinner');
            aro.setAttribute('aria-hidden', 'true');
            var texto = h('div', 'esqueleto-estado__texto');
            texto.appendChild(h('strong', null, 'Cargando rutas y barrios de Cartagena…'));
            texto.appendChild(h('span', null, 'Preparamos el mapa y el catálogo para comparar recorridos.'));
            encabezado.append(aro, texto);
            fragmento.appendChild(encabezado);

            for (var i = 0; i < 2; i++) {
                var card = h('div', 'esqueleto');
                card.setAttribute('aria-hidden', 'true');
                var cab = h('div', 'esqueleto__cabecera');
                cab.append(h('span', 'esqueleto__pill'), h('span', 'esqueleto__pill esqueleto__pill--corta'));
                var tit = h('span', 'esqueleto__linea esqueleto__linea--titulo');
                var sub = h('span', 'esqueleto__linea esqueleto__linea--sub');
                card.append(cab, tit, sub);
                fragmento.appendChild(card);
            }
            el.resultados.appendChild(fragmento);
        }

        function estadoVacio(iconoClase, titulo, texto) {
            var caja = h('div', 'vacio');
            caja.appendChild(icono(iconoClase));
            caja.appendChild(h('strong', null, titulo));
            if (texto) caja.appendChild(h('p', null, texto));
            return caja;
        }

        function pintarErrorCarga() {
            vaciar(el.resultados);
            var caja = estadoVacio('fas fa-plug-circle-exclamation', 'No se pudo cargar la información',
                'Verifica tu conexión e inténtalo nuevamente.');
            var boton = h('button', 'btn btn--secundario', 'Reintentar');
            boton.type = 'button';
            boton.addEventListener('click', cargarDatos);
            caja.appendChild(boton);
            el.resultados.appendChild(caja);
        }

        function pintarResultados() {
            vaciar(el.resultados);
            el.resumenBusqueda.textContent = '';

            if (!estado.origen) {
                mostrarEstadoPlanificador('Elige origen y destino.', 'info');
                el.resultados.appendChild(estado.rutas.length
                    ? estadoVacio('fas fa-map-location-dot', 'Planifica tu viaje',
                        'Indica dos barrios para comparar rutas.')
                    : estadoVacio('fas fa-route', 'Aún no hay rutas disponibles',
                        'Vuelve a intentarlo más tarde.'));
                return;
            }
            if (!estado.destino) {
                mostrarEstadoPlanificador('Ahora elige destino.', 'info');
                el.resultados.appendChild(estadoVacio('fas fa-location-dot', 'Ahora elige el destino',
                    'Verás las rutas disponibles y su recorrido en el mapa.'));
                return;
            }
            if (!estado.tramos.length) {
                var mensaje = 'No hay una ruta verificada entre estos barrios.';
                mostrarEstadoPlanificador(mensaje, 'warning');
                var vacio = estadoVacio('fas fa-circle-xmark', 'No hay combinación de rutas',
                    'Prueba otros barrios o revisa el sentido del recorrido.');
                if (buscarTramos(estado.destino, estado.origen).length) {
                    var inverso = h('button', 'btn btn--secundario', 'Ver el sentido contrario');
                    inverso.type = 'button';
                    inverso.addEventListener('click', invertir);
                    vacio.appendChild(inverso);
                }
                el.resultados.appendChild(vacio);
                return;
            }

            var recomendada = estado.tramos[0];
            var nombreRutas = recomendada.tramos.map(function (parte) {
                return nombreRutaEnSentido(parte.ruta);
            }).join(' → ');
            var resumen = estado.tramos.length + (estado.tramos.length === 1
                ? ' opción mostrada' : ' opciones mostradas') + ' · Recomendada: ' + nombreRutas;
            el.resumenBusqueda.textContent = resumen;
            mostrarEstadoPlanificador(estado.tramos.length + (estado.tramos.length === 1
                ? ' opción de viaje.' : ' opciones de viaje.'), 'ok');
            var fragmentoResultados = document.createDocumentFragment();
            fragmentoResultados.appendChild(h('p', 'resultados__resumen',
                estado.tramos.length + (estado.tramos.length === 1
                    ? ' opción de viaje' : ' opciones de viaje')));
            var metodologia = h('details', 'resultados__metodologia');
            metodologia.appendChild(h('summary', null, 'Criterios, fórmula y límites de la estimación'));
            var bloqueMet = h('div', 'resultados__formula-box');
            bloqueMet.appendChild(h(
                'p',
                'resultados__riesgo-nota',
                'Hasta 3 opciones: primero las directas; se ordenan con la distancia disponible y las paradas. El tiempo no incluye espera ni tráfico.'
            ));
            var formulaCode = h('code', 'resultados__formula-code',
                'Puntaje = Km base + (Km caminata × 1.25) + (Transbordos × 0.80) + (Paradas × 0.04)');
            bloqueMet.appendChild(formulaCode);
            metodologia.appendChild(bloqueMet);
            fragmentoResultados.appendChild(metodologia);
            estado.tramos.forEach(function (tramo, indice) {
                fragmentoResultados.appendChild(crearTarjetaTramo(tramo, indice));
            });
            el.resultados.appendChild(fragmentoResultados);
        }
        function crearTarjetaTramo(tramo, indice) {
            var activa = estado.activo === tramo;
            var tarjeta = h('button', 'tramo' + (activa ? ' tramo--activo' : ''));
            tarjeta.type = 'button';
            tarjeta.setAttribute('aria-pressed', String(activa));
            tarjeta.addEventListener('click', function () { seleccionarTramo(tramo); });

            var cabecera = h('div', 'tramo__cabecera');
            cabecera.appendChild(h('span', 'tramo__nombre',
                tramo.transbordos ? tramo.transbordos + (tramo.transbordos === 1 ? ' transbordo' : ' transbordos') : 'Directa'));
            cabecera.appendChild(h('span', 'chip chip--ok',
                indice === 0 ? 'Más rápida estimada' : 'Opción ' + (indice + 1)));
            tarjeta.appendChild(cabecera);

            tarjeta.appendChild(h('span', 'tramo__rutas', tramo.tramos.map(function (parte) {
                return nombreRutaEnSentido(parte.ruta);
            }).join(' → ')));
            var cadena = h('div', 'tramo__cadena');
            var conexiones = [];
            cadena.appendChild(h('span', null, mayuscula(tramo.barrios[0])));
            tramo.tramos.forEach(function (parte, indiceParte) {
                cadena.appendChild(icono('fas fa-arrow-right'));
                cadena.appendChild(h('span', null, mayuscula(parte.barrios[parte.barrios.length - 1])));
                if (indiceParte < tramo.tramos.length - 1) {
                    var punto = tramo.puntosTransbordo[indiceParte];
                    var conexion = h('div', 'tramo__conexion');
                    conexion.appendChild(icono('fas fa-person-walking'));
                    conexion.appendChild(h('span', null, textoConexionTransbordo(punto, tramo.tramos[indiceParte + 1])));
                    conexiones.push(conexion);
                }
            });
            tarjeta.appendChild(cadena);
            conexiones.forEach(function (conexion) { tarjeta.appendChild(conexion); });

            var meta = h('div', 'tramo__meta');
            if (tramo.paradas) {
                var itemParadas = h('span', 'tramo__dato');
                itemParadas.appendChild(icono('fas fa-location-dot'));
                itemParadas.appendChild(document.createTextNode(' ' + tramo.paradas + ' paradas'));
                meta.appendChild(itemParadas);
            }
            if (tramo.distanciaRecorridoKm != null && Number.isFinite(tramo.distanciaRecorridoKm)) {
                var itemDist = h('span', 'tramo__dato');
                itemDist.appendChild(icono('fas fa-route'));
                itemDist.appendChild(document.createTextNode(' ' + tramo.distanciaRecorridoKm.toFixed(1) + ' km base'));
                meta.appendChild(itemDist);
            }
            if (privado && Number.isFinite(tramo.puntajeRapidez)) {
                var itemScore = h('span', 'tramo__dato tramo__dato--score');
                itemScore.appendChild(icono('fas fa-gauge-high'));
                itemScore.appendChild(document.createTextNode(' Índice ' + tramo.puntajeRapidez.toFixed(1)));
                meta.appendChild(itemScore);
            }
            var todaAccesible = tramo.tramos.length > 0 && tramo.tramos.every(function (parte) {
                return parte.ruta && parte.ruta.accesibleMovilidadReducida === true;
            });
            if (todaAccesible) {
                var itemPmr = h('span', 'tramo__dato tramo__dato--pmr');
                itemPmr.appendChild(icono('fas fa-wheelchair'));
                itemPmr.appendChild(document.createTextNode(' PMR'));
                meta.appendChild(itemPmr);
            }
            if (meta.children.length) tarjeta.appendChild(meta);

            if (privado) {
                var indicadorRiesgo = h('output', 'tramo__riesgo');
                indicadorRiesgo.setAttribute('aria-live', 'polite');
                indicadorRiesgo.setAttribute('aria-label', 'Estimación generada por un modelo predictivo del riesgo de retraso mayor a diez minutos');
                tarjeta.appendChild(indicadorRiesgo);
                mostrarRiesgoRetraso(tramo, indicadorRiesgo);
                solicitarRiesgoRetraso(tramo);
            }
            return tarjeta;
        }

        function textoConexionTransbordo(punto, siguienteTramo) {
            var rutaSiguiente = nombreRutaEnSentido(siguienteTramo.ruta);
            if (punto.ubicacionesConocidas && punto.mismoPunto) {
                return 'Bájate en ' + punto.bajar.nombre + ' y aborda ' + rutaSiguiente + ' en el mismo punto.';
            }
            if (punto.ubicacionesConocidas) {
                return 'Bájate en ' + punto.bajar.nombre + '. Camina hasta ' + punto.subir.nombre +
                    ' (' + formatearDistancia(punto.distanciaKm * 1000) +
                    ' en línea recta; no es una ruta peatonal) y aborda ' + rutaSiguiente + '.';
            }
            return 'Bájate en ' + mayuscula(punto.barrio) + '. La parada para abordar ' + rutaSiguiente +
                ' no tiene ubicación confirmada; consulta las paradas antes de caminar.';
        }

        function mostrarRiesgoRetraso(tramo, indicador) {
            if (tramo.riesgoRetraso) {
                var porcentaje = Math.round(tramo.riesgoRetraso.probabilidadRetraso * 100);
                var niveles = { ALTO: 'Alto', MEDIO: 'Medio', MODERADO: 'Moderado', BAJO: 'Bajo' };
                var nivel = String(tramo.riesgoRetraso.riesgo || '').toLocaleUpperCase();
                var nivelValido = Object.prototype.hasOwnProperty.call(niveles, nivel);
                var etiqueta = nivelValido ? niveles[nivel] : 'Estimado';
                var claseNivel = nivelValido ? nivel.toLowerCase() : 'desconocido';
                var origenDatos = String(tramo.riesgoRetraso.origenDatos || '');
                var textoOrigen = origenDatos === 'HISTORICO_REAL'
                    ? 'Entrenado con historial real'
                    : origenDatos === 'SINTETICOS_DEMOSTRACION'
                        ? 'Demostración con datos sintéticos'
                        : 'Origen de datos no informado';
                indicador.className = 'tramo__riesgo tramo__riesgo--' + claseNivel;
                indicador.setAttribute('aria-label',
                    'Riesgo ' + etiqueta.toLowerCase() + ' de retraso mayor a diez minutos: ' + porcentaje + '%');
                var fila = h('span', 'tramo__riesgo-resumen');
                fila.appendChild(h('span', 'tramo__riesgo-titulo', 'Riesgo de retraso >10 min'));
                fila.appendChild(h('strong', 'tramo__riesgo-valor', etiqueta + ' · ' + porcentaje + '%'));
                fila.appendChild(h('span', 'tramo__riesgo-origen', textoOrigen));
                fila.appendChild(h(
                    'span',
                    'tramo__riesgo-origen',
                    'Umbral de alerta: ' + Math.round(tramo.riesgoRetraso.umbral * 100) + '%'
                ));
                var barra = h('span', 'tramo__riesgo-barra');
                barra.setAttribute('role', 'meter');
                barra.setAttribute('aria-label', 'Probabilidad estimada');
                barra.setAttribute('aria-valuemin', '0');
                barra.setAttribute('aria-valuemax', '100');
                barra.setAttribute('aria-valuenow', String(porcentaje));
                var progreso = h('span', 'tramo__riesgo-progreso');
                progreso.style.width = porcentaje + '%';
                barra.appendChild(progreso);
                indicador.replaceChildren(fila, barra);
            } else if (tramo.errorRiesgoRetraso) {
                indicador.className = 'tramo__riesgo tramo__riesgo--error';
                indicador.textContent = 'Predicción no disponible';
                indicador.title = 'El servicio de predicciones no respondió. No se muestra un valor de reemplazo.';
            } else {
                indicador.className = 'tramo__riesgo tramo__riesgo--cargando';
                var spinnerRiesgo = h('span', 'bt-inline-spinner bt-inline-spinner--sm');
                spinnerRiesgo.setAttribute('aria-hidden', 'true');
                indicador.replaceChildren(spinnerRiesgo, document.createTextNode(' Calculando estimación de retraso…'));
            }
            tramo.indicadorRiesgo = indicador;
        }

        function solicitarRiesgoRetraso(tramo) {
            if (tramo.riesgoRetraso || tramo.errorRiesgoRetraso || tramo.riesgoEnCola) return;
            tramo.riesgoEnCola = true;
            estado.colaRiesgo.push(tramo);
            procesarColaRiesgo();
        }

        function procesarColaRiesgo() {
            while (estado.solicitudesRiesgoActivas < 3 && estado.colaRiesgo.length) {
                ejecutarPrediccionRiesgo(estado.colaRiesgo.shift());
            }
        }

        function ejecutarPrediccionRiesgo(tramo) {
            estado.solicitudesRiesgoActivas++;
            predecirRiesgoDemostrativo(tramo).then(function (respuesta) {
                tramo.riesgoRetraso = respuesta;
                if (tramo.indicadorRiesgo) mostrarRiesgoRetraso(tramo, tramo.indicadorRiesgo);
            }).catch(function (error) {
                console.error('No se pudo calcular el riesgo demostrativo de retraso:', error);
                tramo.errorRiesgoRetraso = true;
                if (tramo.indicadorRiesgo) mostrarRiesgoRetraso(tramo, tramo.indicadorRiesgo);
            }).finally(function () {
                estado.solicitudesRiesgoActivas--;
                procesarColaRiesgo();
            });
        }

        function construirSolicitudRiesgo(tramo) {
            var ahora = new Date();
            var hora = ahora.getHours();
            var dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
            var esDiaLaboral = ahora.getDay() >= 1 && ahora.getDay() <= 5;
            var horaPicoManana = hora >= 6 && hora <= 9;
            var horaPicoTarde = hora >= 16 && hora <= 19;
            var demanda = 25 + (horaPicoManana ? 18 : 0) +
                (horaPicoTarde ? 22 : 0) + (esDiaLaboral ? 9 : 0);
            var barriosRecorridos = Math.max(1, tramo.barrios.length - 1);
            var duracionReferencia = Math.max(20, Math.min(90, Math.round(
                barriosRecorridos * 5 + tramo.paradas * 0.5
            )));

            return {
                ruta: tramo.tramos.map(function (parte) { return String(parte.ruta.id); }).join('-').slice(0, 100),
                diaSemana: dias[ahora.getDay()],
                horaSalida: hora,
                duracionPlanificadaMin: duracionReferencia,
                indiceDemandaPronosticada: Math.min(100, demanda)
            };
        }

        async function predecirRiesgoDemostrativo(tramo) {
            var csrf = encabezadosCSRF();
            if (!csrf) throw new Error('No se pudo validar la sesión para consultar el modelo.');

            var controlador = new AbortController();
            var temporizador = setTimeout(function () { controlador.abort(); }, 10000);
            try {
                var respuesta = await fetch(M.url('/api/modelos/retrasos/riesgo'), {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: Object.assign({ 'Content-Type': 'application/json' }, csrf),
                    body: JSON.stringify(construirSolicitudRiesgo(tramo)),
                    signal: controlador.signal
                });
                if (!respuesta.ok) throw new Error('El servicio de modelos respondió HTTP ' + respuesta.status + '.');

                var datos = await respuesta.json();
                if (!datos || !Number.isFinite(datos.probabilidadRetraso)
                    || datos.probabilidadRetraso < 0 || datos.probabilidadRetraso > 1
                    || !Number.isFinite(datos.umbral) || datos.umbral < 0 || datos.umbral > 1) {
                    throw new Error('El servicio de modelos devolvió una probabilidad o umbral inválido.');
                }
                return datos;
            } finally {
                clearTimeout(temporizador);
            }
        }

        /* ===================== SELECCIÓN Y DIBUJO ===================== */
        function construirItemsDeTramo(tramo) {
            var items = [];
            var paradasConCoordenadas = tramo.paradas.filter(function (parada) {
                return Number.isFinite(parada.lat) && Number.isFinite(parada.lng);
            });
            if (paradasConCoordenadas.length >= 2) {
                paradasConCoordenadas.forEach(function (parada) {
                    items.push({
                        paradaId: parada.id, nombre: parada.nombre, barrio: parada.barrio, referencia: parada.referencia,
                        ubicacion: parada.ubicacion, lat: parada.lat, lng: parada.lng,
                        accesibleMovilidadReducida: parada.accesibleMovilidadReducida === true,
                        observacionesAccesibilidad: parada.observacionesAccesibilidad || null,
                        tipo: 'parada'
                    });
                });
                return items;
            }
            tramo.barrios.forEach(function (barrio, indice) {
                var coordenadas = tramo.ruta.coordenadas[barrio];
                var latitud, longitud;
                if (Array.isArray(coordenadas) && coordenadas.length === 2) {
                    latitud = Number(coordenadas[0]);
                    longitud = Number(coordenadas[1]);
                } else {
                    var respaldo = estado.coordenadas[tramo.barriosN[indice]];
                    if (respaldo) { latitud = respaldo.lat; longitud = respaldo.lng; }
                }
                if (Number.isFinite(latitud) && Number.isFinite(longitud)) {
                    items.push({
                        nombre: mayuscula(barrio), barrio: barrio, lat: latitud, lng: longitud, tipo: 'barrio',
                        coordenadaEstimada: tramo.ruta.coordenadasEstimadas.has(tramo.barriosN[indice])
                    });
                }
            });
            return items;
        }

        function construirItems(itinerario) {
            var items = [];
            itinerario.tramos.forEach(function (tramo, indiceTramo) {
                var puntos = construirItemsDeTramo(tramo);
                if (!puntos.length) return;
                puntos.forEach(function (punto) { punto.rutaNombre = nombreRutaEnSentido(tramo.ruta); });
                if (indiceTramo > 0 && items.length) {
                    var anterior = items[items.length - 1];
                    var primero = puntos[0];
                    if (anterior.tipo === 'parada') {
                        anterior.transbordo = true;
                        anterior.rutaSiguiente = nombreRutaEnSentido(tramo.ruta);
                    }
                    if (primero.tipo === 'parada') {
                        primero.transbordo = true;
                        primero.rutaSiguiente = nombreRutaEnSentido(tramo.ruta);
                    }
                    if (anterior.barrio && primero.barrio
                        && normalizar(anterior.barrio) === normalizar(primero.barrio)) {
                        primero.nombre = anterior.nombre;
                    }
                    if (anterior.tipo === 'parada' && primero.tipo === 'parada'
                        && anterior.lat === primero.lat && anterior.lng === primero.lng
                        && normalizar(anterior.nombre) === normalizar(primero.nombre)) {
                        items[items.length - 1] = Object.assign(anterior, primero);
                        puntos.shift();
                    }
                }
                Array.prototype.push.apply(items, puntos);
            });
            items.forEach(function (item, indice) { item.numero = indice + 1; });
            return items;
        }

        function seleccionarTramo(tramo) {
            detenerSimulacion();
            detenerCompartirLlegadas();
            limpiarTemporizadorLlegadas();
            limpiarRuta();
            estado.activo = tramo;
            estado.movimientoRuta = { ultimaMuestra: null, avances: 0, detectado: false };
            estado.llegadaCandidata = 0;
            estado.llegadaAvisada = false;
            estado.resumenEstimado = null;
            estado.resumenConfirmado = false;
            estado.pestana = 'paradas';
            pintarResultados();
            actualizarURL();
            actualizarPanelSeguimiento();
            dibujarTramo(tramo);
        }

        async function dibujarTramo(tramo) {
            var items = construirItems(tramo);
            var segmentos = tramo.tramos.map(function (parte, indice) {
                var puntos = construirItemsDeTramo(parte);
                puntos.forEach(function (punto) {
                    punto.rutaNombre = nombreRutaEnSentido(parte.ruta);
                });
                return { indice: indice, puntos: puntos, tramo: parte };
            });
            estado.items = items;
            estado.geometriasTramos = [];
            pintarDetalle(tramo);
            if (items.some(function (item) { return item.coordenadaEstimada; })) {
                M.mostrarAviso(
                    'Algunos puntos usan ubicaciones aproximadas de barrio. Verifica el recorrido antes de viajar.',
                    'warn',
                    8000
                );
            }

            if (items.length < 2) {
                actualizarDisponibilidadSimulador(false, 'Simulación no disponible: faltan puntos del recorrido.');
                pintarStats({ sinCoordenadas: true });
                estado.resumenEstimado = null;
                M.mostrarAviso('Esta ruta no tiene coordenadas suficientes para trazar el recorrido.', 'warn');
                return;
            }
            if (segmentos.some(function (segmento) { return segmento.puntos.length < 2; })) {
                actualizarDisponibilidadSimulador(false, 'Simulación no disponible: faltan coordenadas de un tramo.');
                pintarStats({ sinCoordenadas: true });
                estado.resumenEstimado = null;
                M.mostrarAviso(
                    'Faltan coordenadas para dibujar por separado todos los tramos de bus. Las paradas siguen disponibles en la lista.',
                    'warn',
                    7000
                );
                return;
            }

            var ultimo = items.length - 1;
            items.forEach(function (it, i) {
                if (i === 0 || i === ultimo) {
                    var tipo = i === 0 ? 'origen' : 'destino';
                    var nota = it.coordenadaEstimada ? 'Ubicación aproximada; verifica el recorrido antes de viajar.' : null;
                    var pin = M.crearPin(it.lat, it.lng, tipo, it.nombre, nota).addTo(mapa);
                    it.marcador = pin;
                    if (i === 0) capas.pinOrigen = pin; else capas.pinDestino = pin;
                } else {
                    it.marcador = M.crearMarcadorParada(it.lat, it.lng, it.numero, it);
                    capas.paradas.addLayer(it.marcador);
                }
            });
            tramo.puntosTransbordo.forEach(function (punto) {
                punto.rutaPeatonalPendiente = punto.ubicacionesConocidas && !punto.mismoPunto;
            });
            dibujarCaminatasTransbordo(tramo);
            if (!el.mostrarParadas.checked) mapa.removeLayer(capas.paradas);

            var limites = L.latLngBounds(items.map(function (p) { return [p.lat, p.lng]; }));
            incluirCaminatasEnLimites(limites, tramo);
            if (capas.usuario) limites.extend(capas.usuario.getLatLng());
            M.ajustarVista(mapa, limites);
            pintarStats({ cargando: true, paradas: items.length });

            var solicitud = ++estado.solicitud;
            if (estado.controlador) estado.controlador.abort();
            var controlador = new AbortController();
            estado.controlador = controlador;
            M.mostrarCargando('Calculando ruta por calles…');
            try {
                var rutasBusPromise = Promise.all(segmentos.map(function (segmento) {
                    return M.obtenerRutaOSRM(
                        muestrear(segmento.puntos, MAX_PUNTOS_OSRM),
                        controlador.signal
                    );
                }));
                var rutasPeatonalesPromise = Promise.all(tramo.puntosTransbordo.map(function (punto) {
                    if (!punto.ubicacionesConocidas || punto.mismoPunto) return Promise.resolve(null);
                    return M.obtenerRutaPeatonalOSRM(punto.bajar, punto.subir, controlador.signal)
                        .catch(function (error) {
                            if (controlador.signal.aborted) throw error;
                            punto.rutaPeatonalError = true;
                            punto.rutaPeatonalPendiente = false;
                            console.warn('No se pudo calcular la ruta peatonal del transbordo:', error);
                            return null;
                        });
                }));
                var resultados = await Promise.all([rutasBusPromise, rutasPeatonalesPromise]);
                if (solicitud !== estado.solicitud) return;
                var rutasBus = resultados[0];
                var rutasPeatonales = resultados[1];
                estado.geometriasTramos = rutasBus.map(function (resultado) { return resultado.geometry; });
                tramo.puntosTransbordo.forEach(function (punto, indice) {
                    var rutaPeatonal = rutasPeatonales[indice];
                    punto.rutaPeatonal = rutaPeatonal || null;
                    punto.rutaPeatonalPendiente = false;
                    if (rutaPeatonal) {
                        punto.rutaPeatonalError = false;
                        punto.caminataLarga = rutaPeatonal.distanciaKm >= 0.5;
                    }
                });

                capas.base = L.layerGroup();
                capas.linea = L.featureGroup();
                rutasBus.forEach(function (resultado, indice) {
                    var color = COLORES_TRAMOS[indice % COLORES_TRAMOS.length];
                    var capasRuta = M.crearCapasRuta(resultado.geometry, color);
                    capas.base.addLayer(capasRuta.base);
                    capas.linea.addLayer(capasRuta.linea);
                });
                capas.base.addTo(mapa);
                capas.linea.addTo(mapa);
                dibujarFlujo(rutasBus);
                dibujarCaminatasTransbordo(tramo);
                establecerTrayecto({
                    type: 'MultiLineString',
                    coordinates: rutasBus.map(function (resultado) { return resultado.geometry.coordinates; })
                        .reduce(function (todos, lineas) {
                            return todos.concat(resultadoLineas(lineas));
                        }, [])
                });
                actualizarDetallesCaminata(tramo);
                var b = capas.linea.getBounds();
                incluirCaminatasEnLimites(b, tramo);
                if (capas.usuario) b.extend(capas.usuario.getLatLng());
                M.ajustarVista(mapa, b);
                var distanciaBusKm = rutasBus.reduce(function (total, ruta) { return total + ruta.distanciaKm; }, 0);
                var tiempoBusMin = rutasBus.reduce(function (total, ruta) { return total + ruta.tiempoMin; }, 0);
                var distanciaPieKm = tramo.puntosTransbordo.reduce(function (total, punto) {
                    if (!punto.ubicacionesConocidas || punto.mismoPunto) return total;
                    return total + (punto.rutaPeatonal
                        ? punto.rutaPeatonal.distanciaKm
                        : punto.distanciaKm);
                }, 0);
                var tiempoPieMin = tramo.puntosTransbordo.reduce(function (total, punto) {
                    if (!punto.ubicacionesConocidas || punto.mismoPunto) return total;
                    return total + (punto.rutaPeatonal
                        ? punto.rutaPeatonal.tiempoMin
                        : Math.max(1, Math.ceil(punto.distanciaKm * 1000 / METROS_POR_MINUTO_A_PIE)));
                }, 0);
                var distanciaTotalKm = distanciaBusKm + distanciaPieKm;
                var tiempoTotalMin = tiempoBusMin + tiempoPieMin;
                estado.resumenEstimado = {
                    distanciaKm: distanciaTotalKm,
                    tiempoMin: tiempoTotalMin,
                    distanciaBusKm: distanciaBusKm,
                    tiempoBusMin: tiempoBusMin,
                    distanciaPieKm: distanciaPieKm,
                    tiempoPieMin: tiempoPieMin
                };
                pintarStats({
                    distanciaKm: distanciaTotalKm,
                    tiempoMin: tiempoTotalMin,
                    distanciaBusKm: distanciaBusKm,
                    tiempoBusMin: tiempoBusMin,
                    distanciaPieKm: distanciaPieKm,
                    tiempoPieMin: tiempoPieMin,
                    paradas: items.length,
                    tramo: tramo
                });
                var segmentosSimulables = segmentosDelTrayecto();
                if (tramo.puntosTransbordo.some(function (punto) { return !punto.ubicacionesConocidas; })) {
                    actualizarDisponibilidadSimulador(
                        false,
                        'Simulación no disponible: faltan coordenadas verificadas de las paradas del transbordo.'
                    );
                } else if (!segmentosSimulables || !segmentosSimulables.length) {
                    actualizarDisponibilidadSimulador(
                        false,
                        'Simulación no disponible: verifica los trazados y las coordenadas del recorrido.'
                    );
                } else {
                    actualizarDisponibilidadSimulador(true);
                }
                if (tramo.puntosTransbordo.some(function (punto) { return punto.rutaPeatonalError; })) {
                    M.mostrarAviso(
                        'No se pudo calcular una ruta peatonal en calles para uno de los transbordos. El mapa muestra un conector recto esquemático, no una ruta para seguir.',
                        'warn',
                        9000
                    );
                }
            } catch (err) {
                if (solicitud !== estado.solicitud) return;
                console.error('Error OSRM:', err);
                estado.resumenEstimado = null;
                pintarStats({ error: true, paradas: items.length });
                actualizarDisponibilidadSimulador(
                    false,
                    'Simulación no disponible: no se pudieron calcular todos los trazados por calles.'
                );
                M.mostrarAviso(err.name === 'AbortError'
                    ? 'El servicio de rutas tardó demasiado. Las paradas siguen disponibles en la lista.'
                    : 'No se pudo calcular el trazado por calles. Las paradas siguen disponibles en la lista.', 'error');
            } finally {
                if (estado.controlador === controlador) estado.controlador = null;
                M.ocultarCargando();
            }
        }

        function resultadoLineas(coordenadas) {
            if (!Array.isArray(coordenadas)) return [];
            if (coordenadas.length && Array.isArray(coordenadas[0][0])) return coordenadas;
            return [coordenadas];
        }

        function calcularRumboGrados(lat1, lng1, lat2, lng2) {
            var rad = Math.PI / 180;
            var phi1 = lat1 * rad;
            var phi2 = lat2 * rad;
            var dLng = (lng2 - lng1) * rad;
            var y = Math.sin(dLng) * Math.cos(phi2);
            var x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLng);
            var rumbo = Math.atan2(y, x) * 180 / Math.PI;
            return (rumbo + 360) % 360;
        }

        function agregarChevronsFlujo(coords, color) {
            if (!Array.isArray(coords) || coords.length < 2) return;
            var total = coords.length;
            var marcas = Math.min(8, Math.max(2, Math.floor(total / 7)));
            for (var m = 1; m <= marcas; m++) {
                var idx = Math.min(total - 2, Math.max(0, Math.floor((m / (marcas + 1)) * (total - 1))));
                var p1 = coords[idx];
                var p2 = coords[idx + 1];
                if (!Array.isArray(p1) || !Array.isArray(p2)) continue;
                if (haversineKm(p1[1], p1[0], p2[1], p2[0]) < 0.005) continue;
                var rumbo = calcularRumboGrados(p1[1], p1[0], p2[1], p2[0]);
                var midLat = (p1[1] + p2[1]) / 2;
                var midLng = (p1[0] + p2[0]) / 2;
                var svg = '<svg viewBox="0 0 16 16" aria-hidden="true">' +
                    '<path d="M8 2 L13 13 L8 10.2 L3 13 Z" fill="' + color + '"/></svg>';
                var chevron = L.marker([midLat, midLng], {
                    icon: L.divIcon({
                        className: 'bp-route-chevron-wrap',
                        html: '<div class="bp-route-chevron" style="transform:rotate(' + Math.round(rumbo) + 'deg)">' + svg + '</div>',
                        iconSize: [20, 20],
                        iconAnchor: [10, 10]
                    }),
                    interactive: false,
                    keyboard: false
                });
                capas.flujo.addLayer(chevron);
            }
        }

        function dibujarFlujo(rutas) {
            if (capas.flujo) mapa.removeLayer(capas.flujo);
            capas.flujo = L.layerGroup();
            rutas.forEach(function (ruta, indice) {
                var color = COLORES_TRAMOS[indice % COLORES_TRAMOS.length];
                capas.flujo.addLayer(L.geoJSON(ruta.geometry, {
                    style: {
                        color: '#eaffff',
                        weight: 3,
                        opacity: 0.9,
                        dashArray: '8 18',
                        className: 'route-flow route-flow--tramo-' + (indice + 1),
                        lineCap: 'round'
                    },
                    interactive: false
                }));
                resultadoLineas(ruta.geometry && ruta.geometry.coordinates).forEach(function (linea) {
                    agregarChevronsFlujo(linea, color);
                });
            });
            capas.flujo.addTo(mapa);
        }

        function dibujarCaminatasTransbordo(itinerario) {
            if (capas.caminatas) mapa.removeLayer(capas.caminatas);
            capas.caminatas = L.layerGroup();
            itinerario.puntosTransbordo.forEach(function (punto) {
                if (!punto.ubicacionesConocidas || punto.mismoPunto) return;
                var puntos = [
                    [punto.bajar.lat, punto.bajar.lng],
                    [punto.subir.lat, punto.subir.lng]
                ];
                var geometria = punto.rutaPeatonal && punto.rutaPeatonal.geometry;
                var coordenadas = geometria ? resultadoLineas(geometria.coordinates) : [puntos.map(function (latLng) {
                    return [latLng[1], latLng[0]];
                })];
                var lineas = [];
                coordenadas.forEach(function (lineaCoords) {
                    var latLngs = lineaCoords.map(function (coordenada) {
                        return [coordenada[1], coordenada[0]];
                    });
                    var halo = L.polyline(latLngs, {
                        color: '#061014', weight: 9, opacity: 0.9, lineCap: 'round', interactive: false
                    });
                    var linea = L.polyline(latLngs, {
                        color: '#ffd166',
                        weight: 6,
                        opacity: 1,
                        dashArray: geometria ? '2 7' : '8 7',
                        lineCap: 'round',
                        interactive: false
                    });
                    lineas.push(halo, linea);
                    capas.caminatas.addLayer(halo);
                    capas.caminatas.addLayer(linea);
                });
                var textoConexion = punto.rutaPeatonalPendiente
                    ? 'Consultando la ruta peatonal. El conector recto visible es provisional.'
                    : (punto.rutaPeatonal
                    ? 'Ruta peatonal estimada por calles de OpenStreetMap: ' + formatearDistancia(punto.rutaPeatonal.distanciaKm * 1000) +
                        ', aproximadamente ' + punto.rutaPeatonal.tiempoMin + ' min. Verifica las condiciones del trayecto.'
                    : 'Conector esquemático: ' + formatearDistancia(punto.distanciaKm * 1000) +
                        ' en línea recta. No es una ruta peatonal.');
                lineas.forEach(function (linea) { linea.bindTooltip(textoConexion); });
                var marcadorBajada = L.marker(puntos[0], {
                    icon: L.divIcon({
                        className: 'bp-transfer-node-wrap',
                        html: '<div class="bp-transfer-node bp-transfer-node--drop"><i class="fas fa-arrow-down" aria-hidden="true"></i></div>',
                        iconSize: [26, 26],
                        iconAnchor: [13, 13]
                    }),
                    keyboard: false
                }).bindTooltip('Bájate · ' + punto.bajar.nombre, {
                    permanent: true, direction: 'top', offset: [0, -10], className: 'transbordo-mapa-tooltip'
                });
                var marcadorAbordaje = L.marker(puntos[1], {
                    icon: L.divIcon({
                        className: 'bp-transfer-node-wrap',
                        html: '<div class="bp-transfer-node bp-transfer-node--board"><i class="fas fa-person-walking" aria-hidden="true"></i></div>',
                        iconSize: [26, 26],
                        iconAnchor: [13, 13]
                    }),
                    keyboard: false
                }).bindTooltip('Aborda · ' + punto.subir.nombre, {
                    permanent: true, direction: 'bottom', offset: [0, 10], className: 'transbordo-mapa-tooltip'
                });
                capas.caminatas.addLayer(marcadorBajada);
                capas.caminatas.addLayer(marcadorAbordaje);
            });
            if (capas.caminatas.getLayers().length) capas.caminatas.addTo(mapa);
            else capas.caminatas = null;
        }

        function actualizarDetallesCaminata(itinerario) {
            itinerario.puntosTransbordo.forEach(function (punto, indice) {
                var fila = el.panelInfo && el.panelInfo.querySelector('[data-caminata-index="' + indice + '"]');
                if (!fila) return;
                var paso = fila && fila.querySelector('.itinerario-paso__detalle');
                if (paso) paso.textContent = textoDetalleCaminata(punto);
                var alerta = fila && fila.querySelector('.chip--transbordo-larga');
                if (punto.caminataLarga && !alerta) {
                    fila.appendChild(h('span', 'chip chip--transbordo-larga',
                        'Caminata larga: revisa el mapa antes de continuar.'));
                } else if (!punto.caminataLarga && alerta) {
                    alerta.remove();
                }
            });
            if (estado.pestana === 'paradas') pintarParadas();
        }

        function textoDetalleCaminata(punto) {
            if (punto.rutaPeatonalPendiente) {
                return 'Consultando una ruta peatonal por calles entre ambas paradas…';
            }
            if (!punto.ubicacionesConocidas) {
                return 'No se puede confirmar la caminata: faltan coordenadas verificadas de las paradas.';
            }
            if (punto.mismoPunto) {
                return 'Las paradas están a menos de 20 m según sus coordenadas; confirma el punto exacto en el lugar.';
            }
            if (punto.rutaPeatonal) {
                return 'Bájate en ' + punto.bajar.nombre + ' y camina hasta ' + punto.subir.nombre +
                    ' por la ruta peatonal estimada de OpenStreetMap (' +
                    formatearDistancia(punto.rutaPeatonal.distanciaKm * 1000) + ', ~' +
                    punto.rutaPeatonal.tiempoMin + ' min). Verifica las condiciones locales.';
            }
            return 'Bájate en ' + punto.bajar.nombre + ' y camina hasta ' + punto.subir.nombre +
                ' (' + formatearDistancia(punto.distanciaKm * 1000) +
                ' en línea recta; conexión esquemática, no ruta peatonal).';
        }

        function actualizarDisponibilidadSimulador(disponible, mensaje) {
            var boton = $('simuladorTrigger');
            if (!boton) return;
            boton.disabled = !disponible;
            var texto = disponible ? 'Simular recorrido en vivo' : (mensaje || 'Preparando el trazado…');
            var etiqueta = boton.querySelector('span');
            if (etiqueta) etiqueta.textContent = texto;
            boton.setAttribute('aria-label', disponible
                ? 'Iniciar simulación del recorrido en el mapa'
                : texto);
        }

        function incluirCaminatasEnLimites(limites, itinerario) {
            itinerario.puntosTransbordo.forEach(function (punto) {
                if (!punto.ubicacionesConocidas) return;
                limites.extend([punto.bajar.lat, punto.bajar.lng]);
                limites.extend([punto.subir.lat, punto.subir.lng]);
                if (punto.rutaPeatonal && punto.rutaPeatonal.geometry) {
                    resultadoLineas(punto.rutaPeatonal.geometry.coordinates).forEach(function (linea) {
                        linea.forEach(function (coordenada) {
                            limites.extend([coordenada[1], coordenada[0]]);
                        });
                    });
                }
            });
        }

        function limpiarRuta() {
            estado.solicitud++;
            if (estado.controlador) { estado.controlador.abort(); estado.controlador = null; }
            [capas.pinOrigen, capas.pinDestino, capas.base, capas.linea, capas.flujo, capas.caminatas, capas.marcadorClick, capas.estelaSimulacion].forEach(function (capa) {
                if (capa) mapa.removeLayer(capa);
            });
            capas.pinOrigen = capas.pinDestino = capas.base = capas.linea = capas.flujo = capas.caminatas = capas.marcadorClick = capas.estelaSimulacion = null;
            capas.paradas.clearLayers();
            estado.items = [];
            estado.geometriasTramos = [];
            establecerTrayecto(null);
        }

        /* ===================== DETALLE ===================== */
        // Estado de simulación (solo modo privado)
        var simulacion = {
            activa: false, pausada: false, indice: 0,
            segmentos: [], segmentoIndice: 0, progresoSegmentoKm: 0,
            progresoRealizadoKm: 0, distanciaTotalKm: 0,
            estelaCoords: [], ultimoPanMs: 0, autoSeguir: false,
            timer: null, rafId: null, finTimer: null, lastFrameTs: 0,
            speedFactor: 1, modo: null, ultimoRumbo: 0,
            busMarker: null, nombreRutaModo: null, ultimaParadaAnunciada: -1
        };

        function ocultarDetalle() {
            estado.solicitudIncidentesRuta++;
            detenerCompartirLlegadas();
            limpiarTemporizadorLlegadas();
            estado.tarjetasLlegadas = [];
            detenerSimulacion();
            if (el.llegadasRutaPanel) {
                el.llegadasRutaPanel.hidden = true;
                vaciar(el.llegadasRutaPanel);
            }
            el.rutaDetalle.hidden = true;
        }

        /**
         * pintarDetalle — redibuja la sección #rutaDetalle con Hero Card + Stats + Tabs
         * Hero Card reemplaza el antiguo cabecera plano; Stats reemplaza mu-stats básico.
         */
        function pintarDetalle(tramo) {
            var rutas = tramo.tramos.map(function (parte) { return parte.ruta; });
            el.rutaDetalle.hidden = false;
            el.rutaDetalle.open = false;
            var resumenRuta = el.rutaDetalle.querySelector('.detalle__resumen');
            var encabezadoAnterior = el.rutaDetalle.querySelector('.detalle__cab');
            if (resumenRuta) {
                el.rutaDetalle.querySelector('#detalleResumenRuta').textContent =
                    mayuscula(tramo.barrios[0]) + ' → ' + mayuscula(tramo.barrios[tramo.barrios.length - 1]);
                var transbordos = Number(tramo.transbordos) || 0;
                el.rutaDetalle.querySelector('#detalleResumenMeta').textContent =
                    (transbordos
                        ? transbordos + (transbordos === 1 ? ' transbordo · ' : ' transbordos · ')
                        : 'Viaje directo · ') +
                    (Number(tramo.paradas) || 0) + ' paradas · Ver llegadas, buses y recorrido';
            }
            if (encabezadoAnterior) encabezadoAnterior.hidden = true;

            /* ── 1) Hero Card ──────────────────────────────── */
            var heroExistente = el.rutaDetalle.querySelector('.det-hero');
            if (heroExistente) heroExistente.remove();

            var hero = h('div', 'det-hero');

            // Badges de rutas
            var badgesRow = h('div', 'det-hero__rutas');
            rutas.forEach(function (ruta) {
                var badge = h('span', 'det-hero__badge');
                badge.appendChild(icono('fas fa-bus'));
                badge.appendChild(document.createTextNode(' ' + ruta.nombre));
                badgesRow.appendChild(badge);
            });
            hero.appendChild(badgesRow);

            // Fila origen → destino
            var od = h('div', 'det-hero__od');

            var pillA = h('div', 'det-hero__pill det-hero__pill--a');
            var etiqA = h('span', 'etiq', 'A'); pillA.appendChild(etiqA);
            pillA.appendChild(document.createTextNode(mayuscula(tramo.barrios[0])));

            var flecha = h('div', 'det-hero__flecha');
            flecha.appendChild(icono('fas fa-long-arrow-alt-right'));
            if (tramo.puntosTransbordo.length) {
                flecha.appendChild(h('small', null, tramo.puntosTransbordo.length + ' T'));
            }

            var pillB = h('div', 'det-hero__pill det-hero__pill--b');
            var etiqB = h('span', 'etiq', 'B'); pillB.appendChild(etiqB);
            pillB.appendChild(document.createTextNode(mayuscula(tramo.barrios[tramo.barrios.length - 1])));

            od.appendChild(pillA);
            od.appendChild(flecha);
            od.appendChild(pillB);
            hero.appendChild(od);

            // Meta: hora, tipo viaje, transbordo
            var meta = h('div', 'det-hero__meta');
            var horas = rutas.map(function (ruta) { return formatearHora(ruta.hora); }).filter(Boolean);
            if (horas.length) {
                var tagHora = h('span', 'det-hero__tag');
                tagHora.appendChild(icono('fas fa-clock'));
                tagHora.appendChild(document.createTextNode(' ' + horas.join(' · ')));
                meta.appendChild(tagHora);
            }
            var tagTipo = h('span', tramo.puntosTransbordo.length
                ? 'det-hero__tag det-hero__tag--transbordo'
                : 'det-hero__tag det-hero__tag--directo');
            tagTipo.appendChild(icono(tramo.puntosTransbordo.length ? 'fas fa-shuffle' : 'fas fa-arrow-trend-up'));
            tagTipo.appendChild(document.createTextNode(tramo.puntosTransbordo.length
                ? ' ' + tramo.puntosTransbordo.length + ' transbordo'
                : ' Viaje directo'));
            meta.appendChild(tagTipo);

            // Acciones (compartir + favoritos)
            var acciones = h('div', 'det-hero__acciones');
            var btnCompartirHero = h('button', 'icon-btn');
            btnCompartirHero.type = 'button';
            btnCompartirHero.title = 'Copiar enlace';
            btnCompartirHero.setAttribute('aria-label', 'Copiar enlace de esta consulta');
            btnCompartirHero.appendChild(icono('fas fa-share-nodes'));
            btnCompartirHero.addEventListener('click', compartirEnlace);
            acciones.appendChild(btnCompartirHero);

            if (estado.favoritosHabilitados) {
                var btnGuardarHero = h('button', 'btn-save-trip-hero');
                btnGuardarHero.id = 'btnGuardarTrayectoHero';
                btnGuardarHero.type = 'button';
                btnGuardarHero.title = 'Guardar trayecto A → B en favoritos';
                btnGuardarHero.appendChild(icono('fas fa-bookmark'));
                btnGuardarHero.appendChild(document.createTextNode(' Guardar viaje'));
                var heroFeedback = h('span', 'sr-only');
                btnGuardarHero.addEventListener('click', function () {
                    guardarTrayectoFavorito(btnGuardarHero, heroFeedback);
                });
                acciones.appendChild(btnGuardarHero);
                acciones.appendChild(heroFeedback);
                rutas.forEach(function (ruta) {
                    acciones.appendChild(crearBotonFavorito('RUTA', ruta.id, ruta.nombre));
                });
            }
            meta.appendChild(acciones);
            hero.appendChild(meta);

            // Insertar Hero antes del rutaStats
            el.rutaStats.parentNode.insertBefore(hero, el.rutaStats);
            pintarIncidentesRuta(tramo, hero);

            /* ── Ocultar los campos viejos del header ──── */
            if (el.detalleTitulo) el.detalleTitulo.textContent = '';
            if (el.detalleTramo) el.detalleTramo.textContent = '';
            if (el.detalleHora) el.detalleHora.textContent = '';

            /* Ocultar favoriteActions viejo (ya están en hero) */
            if (el.favoriteActions) el.favoriteActions.style.display = 'none';

            /* ── 2) Contadores de pestañas ─────────────── */
            el.contadorParadas.textContent = String(estado.items.length);
            el.contadorBuses.textContent = String(rutas.reduce(function (t, r) { return t + r.buses.length; }, 0));

            /* ── 3) Botón voz itinerario ───────────────── */
            var btnVoz = $('btnAudioItinerario');
            if (!btnVoz) {
                btnVoz = h('button', 'btn--asistente-voz');
                btnVoz.id = 'btnAudioItinerario';
                btnVoz.type = 'button';
                btnVoz.setAttribute('aria-label', 'Escuchar recorrido guiado por voz');
                btnVoz.innerHTML = '<i class="fas fa-volume-high" aria-hidden="true"></i> Escuchar recorrido por voz';
                btnVoz.addEventListener('click', hablarItinerarioGuiado);
                el.rutaStats.parentNode.insertBefore(btnVoz, el.rutaStats);
            }

            /* ── 4) Simulador (solo privado) ───────────── */
            if (privado) {
                var simExistente = $('simuladorTrigger');
                if (simExistente) simExistente.remove();
                var simHUDEx = $('simuladorHUD');
                if (simHUDEx) simHUDEx.remove();

                var simBtn = h('button', 'simulador-trigger');
                simBtn.id = 'simuladorTrigger';
                simBtn.type = 'button';
                simBtn.disabled = true;
                simBtn.setAttribute('aria-label', 'Preparando el trazado para la simulación.');
                simBtn.innerHTML =
                    '<i class="fas fa-play-circle" aria-hidden="true"></i>' +
                    '<span>Preparando el trazado…</span>';
                simBtn.addEventListener('click', function () {
                    if (simulacion.activa) {
                        detenerSimulacion();
                    } else {
                        iniciarSimulacion();
                    }
                });
                el.rutaStats.parentNode.insertBefore(simBtn, el.rutaStats);
            }

            /* ── 5) Paneles ──────────────────────────────── */
            prepararLlegadas(tramo);
            pintarParadas();
            pintarBuses(tramo);
            pintarInfo(tramo);
            cambiarPestana(estado.pestana);
        }

        function prepararLlegadas(tramo) {
            var panel = el.llegadasRutaPanel;
            vaciar(panel);
            panel.hidden = !tramo.tramos.length;
            estado.tarjetasLlegadas = [];
            estado.alertasBusCercano.clear();
            capas.ubicacionesEstimadas.clearLayers();
            if (panel.hidden) return;

            panel.appendChild(h('h3', 'arrival-panel__title', 'Llegadas estimadas'));
            panel.appendChild(h('p', 'arrival-panel__note',
                'Rangos orientativos calculados con ubicaciones recientes de pasajeros que aceptaron compartir. ' +
                'El tráfico, los desvíos y las paradas pueden cambiar el resultado; no es una hora garantizada.'));

            tramo.tramos.forEach(function (parte) {
                var tarjeta = h('article', 'arrival-card');
                var cabecera = h('div', 'arrival-card__header');
                var tituloRuta = h('h4', 'arrival-card__title', nombreRutaEnSentido(parte.ruta));
                cabecera.appendChild(tituloRuta);
                var selector = document.createElement('select');
                selector.className = 'arrival-card__direction';
                selector.setAttribute('aria-label', 'Sentido para ' + parte.ruta.nombre);
                var sentidosDisponibles = parte.ruta.sentidosDisponibles || [parte.sentido || 'IDA'];
                sentidosDisponibles.forEach(function (sentido) {
                    var elemento = document.createElement('option');
                    elemento.value = sentido;
                    elemento.textContent = sentido === 'VUELTA' ? 'Vuelta' : 'Ida';
                    selector.appendChild(elemento);
                });
                selector.value = parte.sentido || 'IDA';
                selector.hidden = sentidosDisponibles.length < 2;
                cabecera.appendChild(selector);
                tarjeta.appendChild(cabecera);

                var estadoLlegada = h('p', 'arrival-card__status');
                estadoLlegada.setAttribute('role', 'status');
                estadoLlegada.setAttribute('aria-live', 'polite');
                var spinnerLlegada = h('span', 'bt-inline-spinner bt-inline-spinner--sm');
                spinnerLlegada.setAttribute('aria-hidden', 'true');
                estadoLlegada.append(spinnerLlegada, document.createTextNode(' Consultando reportes recientes…'));
                tarjeta.appendChild(estadoLlegada);
                var lista = h('ol', 'arrival-card__list');
                tarjeta.appendChild(lista);

                var control = {
                    rutaId: parte.ruta.id,
                    ruta: parte.ruta,
                    rutaNombre: nombreRutaEnSentido(parte.ruta),
                    titulo: tituloRuta,
                    sentido: parte.sentido || 'IDA',
                    selector: selector,
                    estado: estadoLlegada,
                    lista: lista,
                    marcadorUbicacion: null,
                    boton: null,
                    estadoCompartir: null,
                    cargando: false,
                    solicitud: 0
                };
                selector.addEventListener('change', function () {
                    if (selector.value !== control.sentido) {
                        var prefijoAlerta = String(control.rutaId) + ':';
                        estado.alertasBusCercano.delete(prefijoAlerta + 'IDA');
                        estado.alertasBusCercano.delete(prefijoAlerta + 'VUELTA');
                        control.sentido = selector.value;
                        control.rutaNombre = control.ruta.nombre + ' · ' +
                            (control.sentido === 'VUELTA' ? 'Vuelta' : 'Ida');
                        control.titulo.textContent = control.rutaNombre;
                        actualizarEtiquetaMarcador(control);
                    }
                    control.solicitud++;
                    control.cargando = false;
                    actualizarBotonesCompartir();
                    cargarLlegadasTarjeta(control);
                });

                if (privado) {
                    var acciones = h('div', 'arrival-card__actions');
                    var boton = h('button', 'btn btn--secundario arrival-card__share');
                    boton.type = 'button';
                    boton.addEventListener('click', function () { alternarCompartirLlegadas(control); });
                    control.boton = boton;
                    acciones.appendChild(boton);
                    var estadoCompartir = h('p', 'arrival-card__sharing');
                    estadoCompartir.setAttribute('role', 'status');
                    estadoCompartir.setAttribute('aria-live', 'polite');
                    acciones.appendChild(estadoCompartir);
                    tarjeta.appendChild(acciones);
                    control.estadoCompartir = estadoCompartir;
                }

                panel.appendChild(tarjeta);
                estado.tarjetasLlegadas.push(control);
                cargarLlegadasTarjeta(control);
            });

            if (privado) {
                panel.appendChild(h('p', 'arrival-panel__consent',
                    'Compartir es opcional: solo se envía tu GPS después de pulsar el botón, con precisión suficiente. ' +
                    'Tu identidad y coordenadas exactas no se muestran; puedes detenerlo cuando quieras. ' +
                    'Los reportes caducan automáticamente tras 90 segundos.'));
            } else {
                panel.appendChild(h('p', 'arrival-panel__consent',
                    'Los reportes solo pueden enviarlos usuarios con sesión iniciada que confirmen voluntariamente que van a bordo.'));
            }

            limpiarTemporizadorLlegadas();
            estado.temporizadorLlegadas = window.setInterval(actualizarLlegadasSeleccionadas, 20000);
        }

        function limpiarTemporizadorLlegadas() {
            if (estado.temporizadorLlegadas !== null) {
                window.clearInterval(estado.temporizadorLlegadas);
                estado.temporizadorLlegadas = null;
            }
        }

        function actualizarLlegadasSeleccionadas() {
            if (document.hidden) return;
            estado.tarjetasLlegadas.forEach(cargarLlegadasTarjeta);
        }

        async function cargarLlegadasTarjeta(tarjeta) {
            if (!tarjeta || tarjeta.cargando || !estado.tarjetasLlegadas.includes(tarjeta)) return;
            tarjeta.cargando = true;
            var solicitud = ++tarjeta.solicitud;
            tarjeta.estado.setAttribute('aria-busy', 'true');
            try {
                var respuesta = await fetch(M.url('/api/llegadas/' + encodeURIComponent(tarjeta.rutaId) +
                    '?sentido=' + encodeURIComponent(tarjeta.sentido)), {
                    headers: { Accept: 'application/json' },
                    credentials: 'same-origin',
                    cache: 'no-store'
                });
                if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
                var datos = await respuesta.json();
                if (solicitud !== tarjeta.solicitud || !estado.tarjetasLlegadas.includes(tarjeta)) return;
                actualizarMarcadorUbicacionEstimada(tarjeta, datos.ubicacionEstimada);
                tarjeta.estado.textContent = datos.mensaje || 'No hay información de llegada disponible.';
                tarjeta.estado.className = 'arrival-card__status' +
                    (datos.estado === 'ESTIMADO' ? ' arrival-card__status--ready' : '');
                var detalles = [];
                detalles.push(datos.ubicacionEstimada
                    ? 'ubicación aproximada marcada en el mapa'
                    : 'sin ubicación estimada; el recorrido seleccionado sigue visible');
                if (Number.isFinite(datos.reportantesActivos)) {
                    detalles.push(datos.reportantesActivos + (datos.reportantesActivos === 1
                        ? ' pasajero compartiendo' : ' pasajeros compartiendo'));
                }
                if (datos.ubicacionEstimada) {
                    detalles.push('confianza ' +
                        String(datos.ubicacionEstimada.confianza || 'BAJA').toLowerCase());
                }
                if (datos.actualizadoEn) {
                    var actualizado = Date.parse(datos.actualizadoEn);
                    if (Number.isFinite(actualizado)) {
                        var segundos = Math.max(0, Math.floor((Date.now() - actualizado) / 1000));
                        detalles.push('última actualización hace ' +
                            (segundos < 60 ? segundos + ' s' : Math.floor(segundos / 60) + ' min'));
                    }
                }
                if (detalles.length) tarjeta.estado.appendChild(document.createTextNode(' ' + detalles.join(' · ') + '.'));

                vaciar(tarjeta.lista);
                (Array.isArray(datos.llegadas) ? datos.llegadas : []).forEach(function (llegada) {
                    var fila = h('li', 'arrival-card__item');
                    var lugar = h('span', 'arrival-card__stop');
                    lugar.appendChild(h('strong', null, llegada.parada || 'Parada'));
                    if (llegada.barrio) lugar.appendChild(h('small', null, llegada.barrio));
                    fila.appendChild(lugar);
                    var tiempo = h('span', 'arrival-card__time',
                        llegada.minutosMinimos + '–' + llegada.minutosMaximos + ' min');
                    tiempo.appendChild(h('small', null, 'confianza ' + String(llegada.confianza || 'baja').toLowerCase()));
                    fila.appendChild(tiempo);
                    tarjeta.lista.appendChild(fila);
                });
            } catch (error) {
                if (solicitud !== tarjeta.solicitud || !estado.tarjetasLlegadas.includes(tarjeta)) return;
                console.error('Error consultando llegadas estimadas:', error);
                tarjeta.estado.className = 'arrival-card__status arrival-card__status--error';
                tarjeta.estado.textContent =
                    'No se pudieron consultar las llegadas ni la ubicación estimada. Revisa tu conexión e inténtalo de nuevo.';
                quitarMarcadorUbicacionEstimada(tarjeta);
                vaciar(tarjeta.lista);
            } finally {
                if (solicitud === tarjeta.solicitud) {
                    tarjeta.cargando = false;
                    tarjeta.estado.removeAttribute('aria-busy');
                }
            }
        }

        function quitarMarcadorUbicacionEstimada(tarjeta) {
            if (tarjeta.marcadorUbicacion) {
                capas.ubicacionesEstimadas.removeLayer(tarjeta.marcadorUbicacion);
            }
            tarjeta.marcadorUbicacion = null;
            estado.alertasBusCercano.delete(String(tarjeta.rutaId) + ':' + tarjeta.sentido);
        }

        function actualizarEtiquetaMarcador(tarjeta) {
            if (!tarjeta.marcadorUbicacion) return;
            var titulo = 'Ubicación aproximada del bus de ' + tarjeta.rutaNombre;
            tarjeta.marcadorUbicacion.options.title = titulo;
            var nodo = tarjeta.marcadorUbicacion.getElement();
            if (nodo) nodo.setAttribute('title', titulo);
            tarjeta.marcadorUbicacion.unbindTooltip();
            tarjeta.marcadorUbicacion.bindTooltip(
                'Ubicación aproximada · ' + tarjeta.rutaNombre,
                { direction: 'top', offset: [0, -18] });
        }

        function actualizarMarcadorUbicacionEstimada(tarjeta, ubicacion) {
            var latitud = ubicacion && Number(ubicacion.latitud);
            var longitud = ubicacion && Number(ubicacion.longitud);
            var actualizado = ubicacion && Date.parse(ubicacion.actualizadoEn);
            if (!Number.isFinite(latitud) || latitud < -90 || latitud > 90
                    || !Number.isFinite(longitud) || longitud < -180 || longitud > 180
                    || !Number.isFinite(actualizado) || Date.now() - actualizado > 90000) {
                quitarMarcadorUbicacionEstimada(tarjeta);
                return;
            }

            if (!tarjeta.marcadorUbicacion) {
                var icono = L.divIcon({
                    className: 'arrival-bus-marker',
                    html: '<span class="arrival-bus-marker__wrap" aria-hidden="true">' +
                        '  <span class="arrival-bus-marker__radar"></span>' +
                        '  <span class="arrival-bus-marker__glyph">' +
                        '    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
                        '      <rect x="4" y="4" width="16" height="13" rx="3.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.8"/>' +
                        '      <path d="M6.5 9.5H17.5M8.5 14H8.52M15.5 14H15.52M7 17V19M17 17V19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
                        '    </svg>' +
                        '  </span>' +
                        '  <span class="arrival-bus-marker__live-dot"></span>' +
                        '</span>',
                    iconSize: [44, 44],
                    iconAnchor: [22, 22]
                });
                tarjeta.marcadorUbicacion = L.marker([latitud, longitud], {
                    icon: icono,
                    title: 'Ubicación aproximada del bus de ' + tarjeta.rutaNombre,
                    keyboard: true
                }).addTo(capas.ubicacionesEstimadas);
                actualizarEtiquetaMarcador(tarjeta);
            } else {
                tarjeta.marcadorUbicacion.setLatLng([latitud, longitud]);
            }
            evaluarAlertaBusCercano(tarjeta, latitud, longitud);
        }

        function evaluarAlertaBusCercano(tarjeta, latitudBus, longitudBus) {
            var ubicacion = estado.ubicacion;
            var tramos = estado.activo && estado.activo.tramos;
            var estaEnRutaSeleccionada = Array.isArray(tramos) && tramos.some(function (tramo) {
                return String(tramo.ruta.id) === String(tarjeta.rutaId)
                    && (tramo.sentido || 'IDA') === tarjeta.sentido;
            });
            if (!ubicacion || estado.seguimiento === null || estado.gpsError || !estaEnRutaSeleccionada
                    || !Number.isFinite(ubicacion.precision) || ubicacion.precision > 65
                    || Date.now() - ubicacion.timestamp > 30000) return;

            var distancia = haversineKm(ubicacion.lat, ubicacion.lng, latitudBus, longitudBus) * 1000;
            var clave = String(tarjeta.rutaId) + ':' + tarjeta.sentido;
            if (distancia <= 500 + ubicacion.precision) {
                if (!estado.alertasBusCercano.has(clave)) {
                    estado.alertasBusCercano.add(clave);
                    M.mostrarAviso('El bus estimado de ' + tarjeta.rutaNombre + ' está a unos ' +
                        Math.round(distancia) + ' m de tu ubicación.', 'ok', 8000);
                }
            } else if (distancia > 700 + ubicacion.precision) {
                estado.alertasBusCercano.delete(clave);
            }
        }

        function actualizarBotonesCompartir() {
            estado.tarjetasLlegadas.forEach(function (tarjeta) {
                if (!tarjeta.boton) return;
                var actual = estado.reportandoLlegadas;
                var activo = actual && actual.rutaId === tarjeta.rutaId && actual.sentido === tarjeta.sentido;
                tarjeta.boton.replaceChildren(
                    icono(activo ? 'fas fa-stop' : 'fas fa-location-dot'),
                    document.createTextNode(activo ? ' Detener ubicación compartida' : ' Estoy a bordo · compartir GPS'));
                tarjeta.boton.setAttribute('aria-pressed', String(Boolean(activo)));
                tarjeta.selector.disabled = Boolean(actual);
                if (activo) {
                    tarjeta.estadoCompartir.textContent =
                        'Compartir activo por solicitud tuya. La última ubicación recibida caduca en 90 segundos.';
                } else if (actual) {
                    tarjeta.estadoCompartir.textContent = 'Hay otro tramo compartiéndose en esta sesión.';
                } else {
                    tarjeta.estadoCompartir.textContent = '';
                }
            });
        }

        async function alternarCompartirLlegadas(tarjeta) {
            var actual = estado.reportandoLlegadas;
            if (actual && actual.rutaId === tarjeta.rutaId && actual.sentido === tarjeta.sentido) {
                await detenerCompartirLlegadas();
                return;
            }
            if (!privado || !navigator.geolocation) {
                tarjeta.estadoCompartir.textContent = 'Este navegador no permite compartir ubicación GPS.';
                return;
            }
            if (actual) await detenerCompartirLlegadas();

            var csrf = encabezadosCSRF();
            if (!csrf) {
                tarjeta.estadoCompartir.textContent =
                    'No se pudo validar la sesión. Recarga la página e inténtalo de nuevo.';
                return;
            }
            estado.reportandoLlegadas = {
                rutaId: tarjeta.rutaId,
                sentido: tarjeta.sentido,
                tarjeta: tarjeta,
                ultimaSolicitud: 0,
                peticion: null,
                publicado: false
            };
            actualizarBotonesCompartir();
            actualizarEstadoUbicacion();
            tarjeta.estadoCompartir.textContent =
                'Esperando una ubicación GPS reciente y precisa. Puedes detener el envío en cualquier momento.';
            if (estado.seguimiento === null) iniciarSeguimiento();
            if (estado.ubicacion && Date.now() - estado.ubicacion.timestamp <= 30000) {
                enviarUbicacionCompartida();
            }
        }

        function encabezadosCSRF() {
            var token = document.querySelector('meta[name="_csrf"]');
            var nombre = document.querySelector('meta[name="_csrf_header"]');
            if (!token || !nombre || !token.content || !nombre.content) return null;
            var headers = { Accept: 'application/json' };
            headers[nombre.content] = token.content;
            return headers;
        }

        function enviarUbicacionCompartida() {
            var actual = estado.reportandoLlegadas;
            var ubicacion = estado.ubicacion;
            if (!actual || actual.peticion || !ubicacion) return;
            if (Date.now() - ubicacion.timestamp > 30000) {
                actual.tarjeta.estadoCompartir.textContent = 'Esperando una ubicación GPS actualizada…';
                return;
            }
            if (!Number.isFinite(ubicacion.precision) || ubicacion.precision > 65) {
                actual.tarjeta.estadoCompartir.textContent =
                    'No se comparte todavía: el GPS necesita una precisión de 65 m o mejor.';
                return;
            }
            if (Date.now() - actual.ultimaSolicitud < 8000) return;

            actual.ultimaSolicitud = Date.now();
            var csrf = encabezadosCSRF();
            if (!csrf) {
                actual.tarjeta.estadoCompartir.textContent =
                    'No se pudo validar la sesión. Recarga la página e inténtalo de nuevo.';
                return;
            }
            var opciones = {
                method: 'POST',
                credentials: 'same-origin',
                headers: Object.assign({ 'Content-Type': 'application/json' }, csrf),
                body: JSON.stringify({
                    latitud: ubicacion.lat,
                    longitud: ubicacion.lng,
                    precisionMetros: ubicacion.precision
                })
            };
            var ruta = M.url('/api/llegadas/' + encodeURIComponent(actual.rutaId) +
                '/reportes?sentido=' + encodeURIComponent(actual.sentido));
            actual.peticion = fetch(ruta, opciones).then(async function (respuesta) {
                if (!respuesta.ok) {
                    var cuerpo = {};
                    try { cuerpo = await respuesta.json(); } catch (ignorado) { /* respuesta sin JSON */ }
                    var error = new Error(cuerpo.detail || cuerpo.message || 'No se pudo compartir la ubicación.');
                    error.status = respuesta.status;
                    throw error;
                }
                actual.publicado = true;
                if (estado.reportandoLlegadas === actual) {
                    actual.tarjeta.estadoCompartir.textContent =
                        'Ubicación compartida de forma temporal; se renovará mientras continúes a bordo y con GPS activo.';
                    estado.tarjetasLlegadas.forEach(cargarLlegadasTarjeta);
                }
            }).catch(function (error) {
                console.error('Error compartiendo ubicación de pasajero:', error);
                if (estado.reportandoLlegadas !== actual) return;
                actual.tarjeta.estadoCompartir.textContent = error.status === 403
                    ? 'Para compartir GPS, confirma primero que tienes 18 años y acepta los documentos legales desde /legal/consentir.'
                    : error.message || 'No se pudo compartir la ubicación. Inténtalo de nuevo.';
                if (error.status !== 429) {
                    estado.reportandoLlegadas = null;
                    actualizarBotonesCompartir();
                    actualizarEstadoUbicacion();
                    if (actual.publicado) {
                        eliminarReportesCompartidos(actual.tarjeta, document.hidden).then(function (eliminado) {
                            actual.tarjeta.estadoCompartir.textContent = eliminado
                                ? 'El envío se detuvo y los reportes anteriores se eliminaron.'
                                : 'El envío se detuvo; el último reporte caducará automáticamente en 90 segundos.';
                        });
                    }
                }
            }).finally(function () {
                actual.peticion = null;
            });
        }

        async function detenerCompartirLlegadas() {
            var actual = estado.reportandoLlegadas;
            if (!actual) return;
            estado.reportandoLlegadas = null;
            actualizarBotonesCompartir();
            actualizarEstadoUbicacion();
            actual.tarjeta.estadoCompartir.textContent = 'Deteniendo el envío de ubicación…';
            if (actual.peticion) await actual.peticion;
            if (!actual.publicado) {
                actual.tarjeta.estadoCompartir.textContent = 'El envío de ubicación está detenido.';
                return;
            }

            var eliminado = await eliminarReportesCompartidos(
                actual.tarjeta, document.visibilityState === 'hidden');
            actual.tarjeta.estadoCompartir.textContent = eliminado
                ? 'Ubicación compartida detenida y reporte eliminado.'
                : 'El envío del dispositivo se detuvo; el reporte caducará automáticamente en 90 segundos.';
        }

        async function eliminarReportesCompartidos(tarjeta, keepalive) {
            var csrf = encabezadosCSRF();
            if (!csrf) return false;
            try {
                var respuesta = await fetch(M.url('/api/llegadas/reportes/actual'), {
                    method: 'DELETE',
                    credentials: 'same-origin',
                    headers: csrf,
                    keepalive: keepalive
                });
                if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
                return true;
            } catch (error) {
                console.error('Error eliminando reportes anteriores de ubicación:', error);
                if (tarjeta && tarjeta.estadoCompartir) {
                    tarjeta.estadoCompartir.textContent =
                        'El envío del dispositivo se detuvo; el reporte caducará automáticamente en 90 segundos.';
                }
                return false;
            }
        }

        function pintarIncidentesRuta(tramo, hero) {
            var rutas = tramo.tramos.map(function (parte) { return parte.ruta; });
            var panelAnterior = el.rutaDetalle.querySelector('.incidentes-ruta');
            if (panelAnterior) panelAnterior.remove();
            var panelAnteriorExterno = el.rutaDetalle.parentNode
                ? el.rutaDetalle.parentNode.querySelector('.incidentes-ruta')
                : null;
            if (panelAnteriorExterno) panelAnteriorExterno.remove();
            var panel = h('section', 'incidentes-ruta');
            panel.setAttribute('aria-labelledby', 'incidentesRutaTitulo');
            panel.setAttribute('aria-busy', 'true');

            var encabezado = h('div', 'incidentes-ruta__encabezado');
            encabezado.appendChild(icono('fas fa-triangle-exclamation'));
            encabezado.appendChild(h('h3', null, 'Incidentes en esta ruta'));
            if (privado) {
                var enlaceReportar = h('a', 'incidentes-ruta__reportar');
                enlaceReportar.href = M.url('/incidentes/nuevo');
                enlaceReportar.appendChild(icono('fas fa-plus'));
                enlaceReportar.appendChild(document.createTextNode(' Reportar'));
                encabezado.appendChild(enlaceReportar);
            }
            panel.appendChild(encabezado);
            panel.appendChild(h('p', 'incidentes-ruta__nota',
                'Reportes ciudadanos no verificados; podrían ocasionar demoras.'));

            var contenido = h('div', 'incidentes-ruta__contenido');
            contenido.setAttribute('aria-live', 'polite');
            panel.appendChild(contenido);
            if (el.rutaDetalle.parentNode) {
                el.rutaDetalle.parentNode.insertBefore(panel, el.rutaDetalle.nextSibling);
            } else {
                hero.parentNode.insertBefore(panel, hero.nextSibling);
            }

            var titulo = panel.querySelector('h3');
            titulo.id = 'incidentesRutaTitulo';

            function cargarReportes() {
                var solicitud = ++estado.solicitudIncidentesRuta;
                panel.setAttribute('aria-busy', 'true');
                vaciar(contenido);
                var cargandoMsg = h('p', 'incidentes-ruta__cargando');
                var spinnerInc = h('span', 'bt-inline-spinner bt-inline-spinner--sm');
                spinnerInc.setAttribute('aria-hidden', 'true');
                cargandoMsg.append(spinnerInc, document.createTextNode(' Consultando reportes ciudadanos recientes…'));
                contenido.appendChild(cargandoMsg);

                Promise.all(rutas.map(function (ruta) {
                    if (ruta.id == null || String(ruta.id).trim() === '') {
                        return Promise.reject(new Error('La ruta seleccionada no tiene identificador.'));
                    }
                    var url = M.url('/api/incidentes/ruta/' + encodeURIComponent(String(ruta.id)));
                    return M.fetchJSON(url, 15000).then(function (incidentes) {
                        if (!Array.isArray(incidentes)) {
                            throw new Error('La respuesta de reportes de ruta no es válida.');
                        }
                        return incidentes.map(function (incidente) {
                            return { incidente: incidente, ruta: ruta.nombre };
                        });
                    });
                })).then(function (resultados) {
                    if (solicitud !== estado.solicitudIncidentesRuta || !panel.isConnected) return;
                    panel.setAttribute('aria-busy', 'false');
                    vaciar(contenido);
                    var incidentes = resultados.reduce(function (todos, grupo) {
                        return todos.concat(grupo);
                    }, []);

                    if (!incidentes.length) {
                        contenido.appendChild(h('p', null,
                            'No hay reportes ciudadanos activos asociados a esta ruta.'));
                        return;
                    }

                    var lista = h('ul', 'incidentes-ruta__lista');
                    incidentes.forEach(function (reporte) {
                        var item = h('li', 'incidentes-ruta__item');
                        var detalle = h('div', 'incidentes-ruta__detalle');
                        var tipo = reporte.incidente.tipo;
                        var etiquetaTipo = {
                            ACCIDENTE: 'Accidente reportado',
                            RETRASO: 'Retraso reportado',
                            FALLA_SERVICIO: 'Falla del bus o del servicio',
                            RUTA_DESVIADA: 'Desvío de ruta reportado',
                            OTRO: 'Incidente reportado'
                        }[tipo] || 'Incidente reportado';
                        detalle.appendChild(h('strong', null, etiquetaTipo));
                        detalle.appendChild(h('span', null, reporte.ruta));
                        item.appendChild(detalle);

                        var estadoReporte = reporte.incidente.estado === 'EN_ATENCION'
                            ? 'En atención'
                            : 'En revisión';
                        var fecha = reporte.incidente.fechaReporte
                            ? new Date(reporte.incidente.fechaReporte)
                            : null;
                        var etiquetaFecha = fecha && Number.isFinite(fecha.getTime())
                            ? new Intl.DateTimeFormat('es-CO', {
                                day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
                            }).format(fecha)
                            : null;
                        var meta = h('span', 'incidentes-ruta__meta',
                            estadoReporte + (etiquetaFecha ? ' · ' + etiquetaFecha : ''));
                        item.appendChild(meta);
                        lista.appendChild(item);
                    });
                    contenido.appendChild(lista);
                }).catch(function () {
                    if (solicitud !== estado.solicitudIncidentesRuta || !panel.isConnected) return;
                    panel.setAttribute('aria-busy', 'false');
                    vaciar(contenido);
                    contenido.appendChild(h('p', null,
                        'No pudimos consultar los reportes de esta ruta.'));
                    var reintentar = h('button', 'incidentes-ruta__reintentar', 'Reintentar');
                    reintentar.type = 'button';
                    reintentar.addEventListener('click', cargarReportes);
                    contenido.appendChild(reintentar);
                });
            }

            cargarReportes();
        }

        function cambiarPestana(nombre) {
            estado.pestana = nombre;
            document.querySelectorAll('[role="tab"][data-pestana]').forEach(function (boton) {
                var activa = boton.getAttribute('data-pestana') === nombre;
                boton.setAttribute('aria-selected', String(activa));
                boton.tabIndex = activa ? 0 : -1;
                boton.classList.toggle('pestana--activa', activa);
            });
            el.panelParadas.hidden = nombre !== 'paradas';
            el.panelBuses.hidden = nombre !== 'buses';
            el.panelInfo.hidden = nombre !== 'info';
        }

        function navegarPestanas(evento) {
            var botones = Array.from(document.querySelectorAll('[role="tab"][data-pestana]'));
            var i = botones.indexOf(evento.currentTarget), d = 0;
            if (evento.key === 'ArrowRight') d = 1; else if (evento.key === 'ArrowLeft') d = -1; else return;
            evento.preventDefault();
            var destino = botones[(i + d + botones.length) % botones.length];
            destino.focus();
            cambiarPestana(destino.getAttribute('data-pestana'));
        }

        function pintarStats(datos) {
            var cont = el.rutaStats;
            vaciar(cont);
            cont.className = 'det-stats';

            if (datos.error || datos.sinCoordenadas) {
                cont.className = '';
                var aviso = h('div', 'nota');
                aviso.textContent = datos.sinCoordenadas
                    ? 'Esta ruta no tiene coordenadas suficientes para dibujarse en el mapa.'
                    : 'No se pudo calcular el trazado. No se dibuja una línea aproximada para no confundirla con el recorrido real del bus.';
                cont.appendChild(aviso);
                return;
            }

            var cargando = datos.cargando;

            function crearStat(claseIcono, iconoCls, valor, etiqueta, enCarga) {
                var card = h('div', 'det-stat' + (enCarga ? ' det-stat--cargando' : ''));
                var ico = h('div', 'det-stat__icono ' + claseIcono);
                ico.appendChild(icono(iconoCls));
                card.appendChild(ico);
                var val = h('div', 'det-stat__valor');
                if (enCarga) {
                    val.setAttribute('aria-label', 'Calculando ' + etiqueta.toLowerCase());
                } else {
                    val.textContent = valor;
                }
                card.appendChild(val);
                card.appendChild(h('div', 'det-stat__etiq', etiqueta));
                return card;
            }

            cont.appendChild(crearStat(
                'det-stat__icono--dist', 'fas fa-ruler-combined',
                (datos.distanciaKm || 0).toFixed(1) + ' km', 'Distancia', cargando));
            cont.appendChild(crearStat(
                'det-stat__icono--time', 'fas fa-stopwatch',
                '~' + (datos.tiempoMin || 0) + ' min', 'Tiempo estimado', cargando));
            cont.appendChild(crearStat(
                'det-stat__icono--stops', 'fas fa-map-pin',
                String(datos.paradas || 0), 'Paradas', false));
            cont.appendChild(crearStat(
                'det-stat__icono--fare', 'fas fa-ticket',
                '$3.000', 'Tarifa ref.', false));

            if (!cargando && datos.distanciaKm > 0 && datos.tiempoMin > 0) {
                var desglose = h('div', 'det-formula-bar');
                var busDesc = 'Bus: ' + (datos.distanciaBusKm || datos.distanciaKm).toFixed(1) + ' km · ~' + (datos.tiempoBusMin || datos.tiempoMin) + ' min';
                desglose.appendChild(h('span', 'det-formula-pill', busDesc));
                if (datos.distanciaPieKm > 0.01) {
                    desglose.appendChild(h('span', 'det-formula-pill det-formula-pill--walk',
                        'A pie: ' + formatearDistancia(datos.distanciaPieKm * 1000) + ' · ~' + (datos.tiempoPieMin || 1) + ' min'));
                }
                var velRef = Math.round((datos.distanciaKm / (datos.tiempoMin / 60)) || 0);
                if (velRef > 0) {
                    desglose.appendChild(h('span', 'det-formula-pill', 'Ref. auto: ~' + velRef + ' km/h'));
                }
                if (datos.tramo && datos.tramo.tramos.every(function (p) { return p.ruta && p.ruta.accesibleMovilidadReducida; })) {
                    desglose.appendChild(h('span', 'det-formula-pill det-formula-pill--pmr', 'Ruta accesible PMR'));
                }
                cont.appendChild(desglose);
            }
        }

        function pintarParadas() {
            var panel = el.panelParadas;
            vaciar(panel);
            var items = estado.items;
            if (!items.length) {
                panel.appendChild(estadoVacio('fas fa-location-dot', 'Sin paradas para mostrar',
                    'Esta ruta aún no tiene paradas con coordenadas registradas.'));
                pintarParadasSinCoordenadas(panel, items);
                return;
            }
            if (items[0].tipo === 'barrio') {
                panel.appendChild(h('p', 'nota', 'Esta ruta no tiene paradas físicas registradas. Los puntos corresponden al centro de cada barrio del tramo.'));
            }
            var lista = h('ol', 'linea-tiempo');
            items.forEach(function (it, i) {
                var rol = i === 0 ? 'origen' : (i === items.length - 1 ? 'destino' : 'medio');
                var li = h('li', 'parada parada--' + rol);
                var boton = h('button', 'parada__boton');
                boton.type = 'button';
                boton.setAttribute('aria-label', 'Ver ' + it.nombre + ' en el mapa');
                var punto = h('span', 'parada__punto', rol === 'origen' ? 'A' : rol === 'destino' ? 'B' : String(it.numero));
                var texto = h('span', 'parada__texto');
                texto.appendChild(h('strong', null, it.nombre));
                var detalle = [it.barrio, it.referencia, it.ubicacion].filter(Boolean).filter(function (v, k, a) { return a.indexOf(v) === k && v !== it.nombre; });
                if (detalle.length) texto.appendChild(h('small', null, detalle.join(' · ')));
                if (rol === 'origen') texto.appendChild(h('span', 'chip chip--origen', 'Origen'));
                if (rol === 'destino') texto.appendChild(h('span', 'chip chip--destino', 'Destino'));
                if (it.transbordo) {
                    texto.appendChild(h('span', 'chip chip--transbordo',
                        'Transbordo · cambiar a ' + it.rutaSiguiente));
                    var paso = estado.activo && estado.activo.puntosTransbordo.find(function (punto) {
                        return punto.barrioN === it.barrioN;
                    });
                    if (paso && paso.ubicacionesConocidas && paso.mismoPunto && !paso.mismaParada) {
                        texto.appendChild(h('small', 'paso-caminata',
                            'Las coordenadas ubican ambas paradas a menos de 20 m; confirma en el lugar cuál punto corresponde al bus.'));
                    } else if (paso && paso.ubicacionesConocidas && !paso.mismoPunto) {
                        texto.appendChild(h('small', 'paso-caminata', textoDetalleCaminata(paso)));
                        if (paso.caminataLarga) {
                            texto.appendChild(h('span', 'chip chip--transbordo-larga',
                                'Caminata larga: revisa el mapa antes de continuar.'));
                        }
                    } else if (paso && !paso.ubicacionesConocidas) {
                        texto.appendChild(h('span', 'chip chip--transbordo-incompleto',
                            'No se puede confirmar la caminata: faltan coordenadas verificadas de las paradas.'));
                    }
                }
                boton.appendChild(punto);
                boton.appendChild(texto);
                boton.addEventListener('click', function () { enfocarPunto(it); });
                li.appendChild(boton);
                if (estado.favoritosHabilitados && it.tipo === 'parada' && it.paradaId) {
                    li.appendChild(crearBotonFavorito('PARADA', it.paradaId, it.nombre));
                }
                lista.appendChild(li);
            });
            panel.appendChild(lista);
            pintarParadasSinCoordenadas(panel, items);
        }

        function pintarParadasSinCoordenadas(panel, items) {
            if (!estado.favoritosHabilitados || !estado.activo || !estado.activo.tramos) return;
            var visibles = new Set(items.map(function (item) { return String(item.paradaId || ''); }));
            var faltantes = [];
            var ids = new Set();
            estado.activo.tramos.forEach(function (tramo) {
                (tramo.paradas || []).forEach(function (parada) {
                    if (!parada.id || visibles.has(String(parada.id)) || ids.has(String(parada.id))) return;
                    ids.add(String(parada.id));
                    faltantes.push(parada);
                });
            });
            if (!faltantes.length) return;

            var contenedor = h('section', 'paradas-sin-mapa');
            contenedor.appendChild(h('h3', null, 'Paradas sin ubicación en el mapa'));
            contenedor.appendChild(h('p', 'nota',
                'Estas paradas están registradas para la ruta, pero no tienen coordenadas suficientes para mostrarse en el mapa.'));
            var lista = h('ul', 'paradas-sin-mapa__lista');
            faltantes.forEach(function (parada) {
                var fila = h('li', 'paradas-sin-mapa__item');
                var datos = h('span', 'paradas-sin-mapa__datos');
                datos.appendChild(h('strong', null, parada.nombre));
                var detalle = [parada.barrio, parada.referencia, parada.ubicacion].filter(Boolean);
                if (detalle.length) datos.appendChild(h('small', null, detalle.join(' · ')));
                fila.appendChild(datos);
                fila.appendChild(crearBotonFavorito('PARADA', parada.id, parada.nombre));
                lista.appendChild(fila);
            });
            contenedor.appendChild(lista);
            panel.appendChild(contenedor);
        }

        function enfocarPunto(it) {
            if (global.innerWidth <= 700) minimizarPanel(true);
            mapa.flyTo([it.lat, it.lng], Math.max(mapa.getZoom(), 16), { duration: 0.6 });
            if (it.marcador) setTimeout(function () { it.marcador.openPopup(); }, 650);

            if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                var tipoPunto = it.numero ? 'Parada número ' + it.numero : (it.tipo === 'barrio' ? 'Punto de barrio' : 'Parada');
                var locucion = tipoPunto + ': ' + (it.nombre || '') + (it.barrio ? ', barrio ' + it.barrio : '') + (it.transbordo ? '. Transbordo necesario aquí.' : '');
                global.BustrakerNotificaciones.hablar(locucion, false);
            }
        }

        function pintarBuses(itinerario) {
            var panel = el.panelBuses;
            vaciar(panel);
            var rutas = itinerario.tramos.map(function (tramo) { return tramo.ruta; });
            var buses = [];
            rutas.forEach(function (ruta) {
                ruta.buses.forEach(function (bus) { buses.push({ ruta: ruta, bus: bus }); });
            });

            if (!buses.length) {
                panel.appendChild(estadoVacio('fas fa-bus-simple', 'Sin buses asignados',
                    'Las rutas de este viaje todavía no tienen buses registrados.'));
                if (!privado) pintarLoginCTA(panel);
            } else {
                var lista = h('ul', 'buses');
                var delay = 0;
                buses.forEach(function (asignacion) {
                    var bus = asignacion.bus;
                    var color = COLORES_BUS[normalizar(bus.color)] || '#37c8ba';
                    var card = h('li', 'bus-card');
                    card.style.animationDelay = delay + 'ms';
                    card.style.setProperty('--bus-color', color);
                    delay += 60;

                    // Avatar con icono bus
                    var avatar = h('div', 'bus-card__avatar');
                    avatar.appendChild(icono('fas fa-bus'));
                    card.appendChild(avatar);

                    // Cuerpo
                    var cuerpo = h('div', 'bus-card__cuerpo');
                    cuerpo.appendChild(h('div', 'bus-card__ruta', nombreRutaEnSentido(asignacion.ruta)));
                    cuerpo.appendChild(h('div', 'bus-card__placa', String(bus.placa || 'SIN PLACA').toUpperCase()));

                    // Modelo
                    if (bus.modelo) {
                        cuerpo.appendChild(h('div', 'bus-card__modelo', bus.modelo));
                    }

                    // Chip de color
                    if (bus.color) {
                        var colorChip = h('div', 'bus-card__color-chip');
                        var dot = h('span', 'bus-card__color-dot');
                        colorChip.appendChild(dot);
                        colorChip.appendChild(document.createTextNode(mayuscula(bus.color)));
                        cuerpo.appendChild(colorChip);
                    }

                    // Tarjeta conductor (solo privado)
                    if (privado && bus.conductor) {
                        var condCard = h('div', 'bus-card__conductor');
                        var condAvatar = h('div', 'bus-card__conductor-avatar');
                        condAvatar.appendChild(icono('fas fa-user-tie'));
                        condCard.appendChild(condAvatar);
                        var condInfo = h('div', 'bus-card__conductor-info');
                        condInfo.appendChild(h('div', 'bus-card__conductor-nombre', bus.conductor));
                        condInfo.appendChild(h('div', 'bus-card__conductor-cargo', 'Conductor asignado'));
                        condCard.appendChild(condInfo);
                        cuerpo.appendChild(condCard);
                    }

                    // Estado técnico / accesibilidad real del vehículo
                    var amenWrap = h('div', 'bus-card__amenidades');
                    var badgePmr = h('span', 'bus-card__amen' + (bus.accesibleMovilidadReducida === true ? ' bus-card__amen--ok' : ''));
                    badgePmr.appendChild(icono(bus.accesibleMovilidadReducida === true ? 'fas fa-wheelchair' : 'fas fa-circle-info'));
                    badgePmr.appendChild(document.createTextNode(
                        bus.accesibleMovilidadReducida === true
                            ? ' Accesible PMR'
                            : (bus.accesibleMovilidadReducida === false ? ' Sin rampa PMR reportada' : ' Accesibilidad sin confirmar')
                    ));
                    amenWrap.appendChild(badgePmr);
                    if (privado) {
                        var badgeCat = h('span', 'bus-card__amen bus-card__amen--tele');
                        badgeCat.appendChild(icono('fas fa-shield-check'));
                        badgeCat.appendChild(document.createTextNode(' Unidad en ruta'));
                        amenWrap.appendChild(badgeCat);
                    }
                    cuerpo.appendChild(amenWrap);

                    card.appendChild(cuerpo);
                    lista.appendChild(card);
                });
                panel.appendChild(lista);
                if (!privado) pintarLoginCTA(panel);
            }
            var notaEl = h('p', 'nota');
            notaEl.innerHTML = '<i class="fas fa-circle-info" aria-hidden="true"></i> Se muestran los buses asignados a cada ruta. Bustraker no rastrea su posición en tiempo real.';
            panel.appendChild(notaEl);
        }

        /** CTA de login para modo público */
        function pintarLoginCTA(panel) {
            var cta = h('div', 'bus-login-cta');
            cta.appendChild(icono('fas fa-lock'));
            cta.appendChild(h('strong', null, 'Funciones exclusivas para usuarios'));
            cta.appendChild(h('p', null, 'Inicia sesión para consultar más detalles de las unidades y simular el recorrido en vivo.'));
            var link = h('a', null, null);
            link.href = '/login';
            link.innerHTML = '<i class="fas fa-right-to-bracket" aria-hidden="true"></i> Iniciar sesión';
            cta.appendChild(link);
            panel.appendChild(cta);
        }

        function pintarInfo(tramo) {
            var panel = el.panelInfo;
            vaciar(panel);

            var secContexto = h('div', 'info-seccion');
            var titContexto = h('div', 'info-seccion__titulo');
            titContexto.appendChild(icono('fas fa-map-location-dot'));
            titContexto.appendChild(document.createTextNode(' Contexto territorial del viaje'));
            secContexto.appendChild(titContexto);

            function infoCard(cls, label, valor, sub) {
                var c = h('div', 'info-card ' + cls);
                c.appendChild(h('span', 'info-card__label', label));
                c.appendChild(h('div', 'info-card__valor', valor));
                if (sub) c.appendChild(h('div', 'info-card__sub', sub));
                return c;
            }

            var primerTramo = tramo.tramos[0];
            var ultimoTramo = tramo.tramos[tramo.tramos.length - 1];
            var zonas = [
                { tipo: 'Origen', nombre: primerTramo.barrios[0] },
                { tipo: 'Destino', nombre: ultimoTramo.barrios[ultimoTramo.barrios.length - 1] }
            ];
            var formatoEntero = new Intl.NumberFormat('es-CO');
            var formatoDecimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
            zonas.forEach(function (zona) {
                var zonaDatos = estado.barrios.find(function (barrio) {
                    return barrio.nombreN === normalizar(zona.nombre);
                });
                var encabezado = h('div', 'info-seccion__titulo', zona.tipo + ' · ' + mayuscula(zona.nombre));
                secContexto.appendChild(encabezado);

                if (!zonaDatos || !zonaDatos.contexto) {
                    var sinDatos = !zonaDatos
                        ? 'No hay una ficha de barrio cargada para este extremo del viaje.'
                        : zonaDatos.contextoDisponible
                            ? 'Este barrio no aparece en la tabla oficial aportada.'
                            : 'No se pudieron cargar los datos territoriales en este momento.';
                    secContexto.appendChild(h('p', 'nota', sinDatos));
                    return;
                }

                var contexto = zonaDatos.contexto;
                var tarjetas = h('div', 'info-cards');
                function mostrarNumero(valor, formato, unidad) {
                    return valor == null || !Number.isFinite(Number(valor))
                        ? 'Sin dato'
                        : formato.format(Number(valor)) + (unidad ? ' ' + unidad : '');
                }
                tarjetas.appendChild(infoCard(
                    'info-card--territorio',
                    'Población registrada',
                    mostrarNumero(contexto.poblacion, formatoEntero, 'personas')));
                tarjetas.appendChild(infoCard(
                    'info-card--territorio',
                    'Área reportada',
                    mostrarNumero(contexto.areaHectareas, formatoDecimal, 'ha')));
                tarjetas.appendChild(infoCard(
                    'info-card--territorio',
                    'Densidad derivada',
                    mostrarNumero(contexto.densidadHabitantesHa, formatoDecimal, 'hab./ha')));
                tarjetas.appendChild(infoCard(
                    'info-card--territorio',
                    'Hogares / viviendas',
                    mostrarNumero(contexto.hogares, formatoEntero, '') + ' / ' +
                        mostrarNumero(contexto.viviendas, formatoEntero, ''),
                    'Hogares y viviendas registradas'));
                secContexto.appendChild(tarjetas);
                if (contexto.localidadOficial) {
                    secContexto.appendChild(h('p', 'info-card__sub', 'Localidad: ' + contexto.localidadOficial));
                }
            });

            var notaContexto = h(
                'p',
                'nota',
                'Cifras territoriales del archivo oficial aportado. El archivo no identifica el año de medición; ' +
                    'estos datos no son conteos en tiempo real ni se utilizan para calcular llegadas o retrasos.');
            secContexto.appendChild(notaContexto);
            var fuenteContexto = h('a', 'enlace', 'Consultar fuente de datos abiertos (ID 7ukm-gc2c)');
            fuenteContexto.href = 'https://www.datos.gov.co/d/7ukm-gc2c';
            fuenteContexto.target = '_blank';
            fuenteContexto.rel = 'noopener noreferrer';
            secContexto.appendChild(fuenteContexto);
            panel.appendChild(secContexto);

            // ── Pasos del itinerario ──────────────────────────
            var secPasos = h('div', 'info-seccion');
            var titPasos = h('div', 'info-seccion__titulo');
            titPasos.appendChild(icono('fas fa-route'));
            titPasos.appendChild(document.createTextNode(' Itinerario paso a paso'));
            secPasos.appendChild(titPasos);

            var pasos = h('ol', 'itinerario-pasos');
            tramo.tramos.forEach(function (parte, indice) {
                if (indice > 0) {
                    var tb = tramo.puntosTransbordo[indice - 1];
                    var pasoCaminata = h('li', 'itinerario-paso itinerario-paso--caminar');
                    pasoCaminata.setAttribute('data-caminata-index', String(indice - 1));
                    var encabezadoCaminata = h('div', 'itinerario-paso__ruta');
                    encabezadoCaminata.appendChild(icono('fas fa-person-walking'));
                    encabezadoCaminata.appendChild(document.createTextNode(' Transbordo · caminar en ' + mayuscula(tb.barrio)));
                    pasoCaminata.appendChild(encabezadoCaminata);
                    pasoCaminata.appendChild(h('div', 'itinerario-paso__detalle', textoDetalleCaminata(tb)));
                    if (tb.caminataLarga) {
                        pasoCaminata.appendChild(h('span', 'chip chip--transbordo-larga',
                            'Caminata larga: revisa el mapa antes de continuar.'));
                    }
                    pasos.appendChild(pasoCaminata);
                }

                var paso = h('li', 'itinerario-paso itinerario-paso--bus');
                var colorTramo = COLORES_TRAMOS[indice % COLORES_TRAMOS.length];
                paso.style.setProperty('--color-tramo', colorTramo);
                // Cabecera de paso
                var cabPaso = h('div', 'itinerario-paso__ruta');
                var num = h('span', 'itinerario-paso__numero', String(indice + 1));
                cabPaso.appendChild(num);
                cabPaso.appendChild(document.createTextNode(nombreRutaEnSentido(parte.ruta)));
                paso.appendChild(cabPaso);

                paso.appendChild(h('div', 'itinerario-paso__tramo',
                    'Tramo ' + (indice + 1) + ' de ' + tramo.tramos.length +
                    ': ' + mayuscula(parte.barrios[0]) + ' → ' +
                    mayuscula(parte.barrios[parte.barrios.length - 1])));

                // Paradas de abordaje / bajada
                var paradaInicial = parte.paradas.find(function (p) { return p.indiceBarrio === parte.indiceInicio; });
                var paradaFinal   = parte.paradas.slice().reverse().find(function (p) { return p.indiceBarrio === parte.indiceFin; });

                var det = h('div', 'itinerario-paso__detalle');
                var hitoSubida = h('div', 'itinerario-hito ' + (paradaInicial ? 'itinerario-hito--sube' : 'itinerario-hito--neutro'));
                hitoSubida.appendChild(icono(paradaInicial ? 'fas fa-circle-play' : 'fas fa-circle-dot'));
                hitoSubida.appendChild(document.createTextNode(paradaInicial
                    ? ' Aborda en ' + paradaInicial.nombre
                    : ' Sin parada de abordaje registrada en ' + mayuscula(parte.barrios[0])));
                det.appendChild(hitoSubida);

                var hitoBajada = h('div', 'itinerario-hito ' + (paradaFinal ? 'itinerario-hito--baja' : 'itinerario-hito--neutro'));
                hitoBajada.appendChild(icono(paradaFinal ? 'fas fa-flag-checkered' : 'fas fa-circle-dot'));
                hitoBajada.appendChild(document.createTextNode(paradaFinal
                    ? ' Baja en ' + paradaFinal.nombre
                    : ' Sin parada de bajada registrada en ' + mayuscula(parte.barrios[parte.barrios.length - 1])));
                det.appendChild(hitoBajada);

                if (parte.paradas.length) {
                    var subLista = h('ol', 'itinerario-paradas');
                    parte.paradas.forEach(function (parada) {
                        var liParada = h('li', parada === paradaInicial
                            ? 'itinerario-parada--sube'
                            : (parada === paradaFinal ? 'itinerario-parada--baja' : null));
                        if (parada === paradaInicial) {
                            var tagSube = h('span', 'itinerario-parada__tag itinerario-parada__tag--sube');
                            tagSube.appendChild(icono('fas fa-arrow-up'));
                            tagSube.appendChild(document.createTextNode(' Abordaje:'));
                            liParada.appendChild(tagSube);
                            liParada.appendChild(document.createTextNode(' '));
                        } else if (parada === paradaFinal) {
                            var tagBaja = h('span', 'itinerario-parada__tag itinerario-parada__tag--baja');
                            tagBaja.appendChild(icono('fas fa-arrow-down'));
                            tagBaja.appendChild(document.createTextNode(' Bajada:'));
                            liParada.appendChild(tagBaja);
                            liParada.appendChild(document.createTextNode(' '));
                        }
                        var desc = parada.barrio
                            ? parada.nombre + ' (' + mayuscula(parada.barrio) + ')'
                            : parada.nombre;
                        if (parada.ubicacion && parada.ubicacion !== parada.nombre) desc += ' · ' + parada.ubicacion;
                        if (parada.referencia && parada.referencia !== parada.nombre) desc += ' · ' + parada.referencia;
                        if (!Number.isFinite(parada.lat) || !Number.isFinite(parada.lng)) desc += ' · sin coordenadas';
                        liParada.appendChild(document.createTextNode(desc));
                        subLista.appendChild(liParada);
                    });
                    det.appendChild(subLista);
                } else {
                    det.appendChild(h('small', 'paso-caminata',
                        'Sin paradas registradas en este tramo; confirma el recorrido antes de viajar.'));
                }
                paso.appendChild(det);
                pasos.appendChild(paso);
            });
            secPasos.appendChild(pasos);
            panel.appendChild(secPasos);

            // ── Fórmula y parámetros del itinerario ───────────
            var secFormula = h('div', 'info-seccion');
            var titFormula = h('div', 'info-seccion__titulo');
            titFormula.appendChild(icono('fas fa-calculator'));
            titFormula.appendChild(document.createTextNode(' Desglose de fórmula y cobertura'));
            secFormula.appendChild(titFormula);
            var formulaCards = h('div', 'info-cards');
            formulaCards.appendChild(infoCard(
                'info-card--frec',
                'Recorrido base',
                tramo.distanciaRecorridoKm != null ? tramo.distanciaRecorridoKm.toFixed(1) + ' km' : 'N/D',
                'Distancia geométrica entre barrios'
            ));
            formulaCards.appendChild(infoCard(
                'info-card--hora',
                'Índice de rapidez',
                Number.isFinite(tramo.puntajeRapidez) ? tramo.puntajeRapidez.toFixed(2) : 'N/D',
                'Menor puntaje indica mayor prioridad'
            ));
            var rutasConObs = tramo.tramos.map(function (p) { return p.ruta; }).filter(Boolean);
            var todasPmr = rutasConObs.length > 0 && rutasConObs.every(function (r) { return r.accesibleMovilidadReducida === true; });
            formulaCards.appendChild(infoCard(
                'info-card--acc',
                'Accesibilidad PMR',
                todasPmr ? 'Verificada' : 'Mixta / parcial',
                rutasConObs.map(function (r) { return r.observacionesAccesibilidad; }).filter(Boolean)[0] || 'Consulta las paradas registradas'
            ));
            formulaCards.appendChild(infoCard(
                'info-card--tarifa',
                'Paradas del tramo',
                String(tramo.paradas || 0) + ' puntos',
                tramo.transbordos ? tramo.transbordos + ' transbordo(s)' : 'Sin transbordos'
            ));
            secFormula.appendChild(formulaCards);
            panel.appendChild(secFormula);

            // ── Barrios del viaje ─────────────────────────────
            var secBarrios = h('div', 'info-seccion');
            var titBarrios = h('div', 'info-seccion__titulo');
            titBarrios.appendChild(icono('fas fa-map-location-dot'));
            titBarrios.appendChild(document.createTextNode(' Barrios del viaje (clic para enfocar)'));
            secBarrios.appendChild(titBarrios);
            var barriosWrap = h('div', 'info-barrios');
            tramo.barrios.forEach(function (b) {
                var chip = h('button', 'info-barrio-chip info-barrio-chip--btn', mayuscula(b));
                chip.type = 'button';
                chip.title = 'Enfocar límites de ' + mayuscula(b) + ' en el mapa';
                chip.addEventListener('click', function () { resaltarBarrioCatastral(b); });
                barriosWrap.appendChild(chip);
            });
            secBarrios.appendChild(barriosWrap);
            panel.appendChild(secBarrios);

            // ── Nota legal ───────────────────────────────────
            var notaLegal = h('p', 'nota');
            notaLegal.innerHTML =
                '<i class="fas fa-circle-exclamation" aria-hidden="true"></i> ' +
                'Los trazados de bus son estimaciones por calles en auto, no el recorrido ni el tiempo real del bus. ' +
                'Las caminatas usan datos cartográficos de OpenStreetMap; si no hay ruta peatonal verificable, ' +
                'solo se muestra un conector recto esquemático. Verifica las condiciones y accesibilidad del trayecto.';
            panel.appendChild(notaLegal);

        }

        /* ===================== SIMULADOR DE RECORRIDO (privado) ===================== */

        /**
         * Extrae la lista plana de coordenadas [lng, lat] del GeoJSON del trayecto.
         * Soporta LineString y MultiLineString.
         */
        function coordsDelTrayecto() {
            var geo = estado.trayecto;
            if (!geo || !geo.coordinates) return [];
            if (geo.type === 'LineString') return geo.coordinates.slice();
            if (geo.type === 'MultiLineString') {
                var flat = [];
                geo.coordinates.forEach(function (seg) { seg.forEach(function (c) { flat.push(c); }); });
                return flat;
            }
            return [];
        }

        function coordsDeGeometria(geometria) {
            if (!geometria || !geometria.coordinates) return [];
            if (geometria.type === 'LineString') return geometria.coordinates.slice();
            if (geometria.type === 'MultiLineString') {
                var coords = [];
                for (var indiceLinea = 0; indiceLinea < geometria.coordinates.length; indiceLinea++) {
                    var linea = geometria.coordinates[indiceLinea];
                    if (!Array.isArray(linea) || linea.length < 2) return [];
                    if (coords.length) {
                        var anterior = coords[coords.length - 1];
                        var inicio = linea[0];
                        if (!Array.isArray(anterior) || !Array.isArray(inicio)
                            || haversineKm(anterior[1], anterior[0], inicio[1], inicio[0]) > 0.02) {
                            return [];
                        }
                        coords.push.apply(coords, linea.slice(1));
                    } else {
                        coords.push.apply(coords, linea);
                    }
                }
                return coords;
            }
            return [];
        }

        function prepararSegmentoSimulacion(segmento) {
            if (!Array.isArray(segmento.coords) || segmento.coords.length < 2) return false;
            var distancias = [0], distanciaTotal = 0;
            for (var indice = 1; indice < segmento.coords.length; indice++) {
                var anterior = segmento.coords[indice - 1], actual = segmento.coords[indice];
                if (!Array.isArray(anterior) || anterior.length < 2
                    || !Array.isArray(actual) || actual.length < 2
                    || !Number.isFinite(anterior[0]) || !Number.isFinite(anterior[1])
                    || !Number.isFinite(actual[0]) || !Number.isFinite(actual[1])
                    || Math.abs(anterior[0]) > 180 || Math.abs(actual[0]) > 180
                    || Math.abs(anterior[1]) > 90 || Math.abs(actual[1]) > 90) {
                    return false;
                }
                distanciaTotal += haversineKm(anterior[1], anterior[0], actual[1], actual[0]);
                distancias.push(distanciaTotal);
            }
            if (!Number.isFinite(distanciaTotal) || distanciaTotal <= 0) return false;
            segmento.distanciasAcumuladasKm = distancias;
            segmento.distanciaKm = distanciaTotal;
            return true;
        }

        function segmentosDelTrayecto() {
            if (!estado.activo || !estado.activo.tramos) {
                var coords = coordsDelTrayecto();
                var segmentoDirecto = { modo: 'bus', nombreRuta: '', coords: coords };
                return prepararSegmentoSimulacion(segmentoDirecto) ? [segmentoDirecto] : [];
            }
            if (estado.activo.puntosTransbordo.some(function (punto) {
                return !punto.ubicacionesConocidas;
            })) return null;
            if (!Array.isArray(estado.geometriasTramos)
                || estado.geometriasTramos.length !== estado.activo.tramos.length) return null;
            var segmentos = [];
            estado.activo.tramos.forEach(function (tramo, indice) {
                var coordsBus = coordsDeGeometria(estado.geometriasTramos[indice]);
                var segmentoBus = {
                    modo: 'bus',
                    nombreRuta: nombreRutaEnSentido(tramo.ruta),
                    coords: coordsBus
                };
                if (!prepararSegmentoSimulacion(segmentoBus)) return;
                segmentos.push(segmentoBus);
                if (indice >= estado.activo.puntosTransbordo.length) return;
                var transferencia = estado.activo.puntosTransbordo[indice];
                if (!transferencia.ubicacionesConocidas || transferencia.mismoPunto) return;
                var coordsPie = transferencia.rutaPeatonal
                    ? coordsDeGeometria(transferencia.rutaPeatonal.geometry)
                    : [
                        [transferencia.bajar.lng, transferencia.bajar.lat],
                        [transferencia.subir.lng, transferencia.subir.lat]
                    ];
                if (coordsPie.length >= 2) {
                    var segmentoPie = {
                        modo: 'caminar',
                        nombreRuta: transferencia.subir.nombre,
                        origen: transferencia.bajar.nombre,
                        esEsquematica: !transferencia.rutaPeatonal,
                        coords: coordsPie
                    };
                    if (!prepararSegmentoSimulacion(segmentoPie)) return;
                    segmentos.push(segmentoPie);
                }
            });
            if (segmentos.length !== estado.activo.tramos.length
                + estado.activo.puntosTransbordo.filter(function (punto) {
                    return punto.ubicacionesConocidas && !punto.mismoPunto;
                }).length) return null;
            return segmentos;
        }

        function crearIconoSimulacion(modo) {
            var caminando = modo === 'caminar';
            var arrowColor = caminando ? '#fde68a' : '#a7f3d0';
            var arrowSvg = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                '<path d="M12 2L16.5 9.5H7.5L12 2Z" fill="' + arrowColor + '"/>' +
                '</svg>';
            return L.divIcon({
                className: 'bp-bus-simulado-wrap' + (caminando ? ' bp-bus-simulado-wrap--caminar' : ''),
                html: '<div class="bp-bus-simulado-pulse"></div>' +
                    '<div class="bp-bus-simulado__heading" id="simHeadingArrow">' + arrowSvg + '</div>' +
                    '<div class="bp-bus-simulado' + (caminando ? ' bp-bus-simulado--caminar' : '') + '">' +
                    '<i class="fas ' + (caminando ? 'fa-person-walking' : 'fa-bus') + '" aria-hidden="true"></i></div>',
                iconSize: [52, 52],
                iconAnchor: [26, 26]
            });
        }

        function actualizarModoSimulacion(segmento) {
            if (!segmento || (simulacion.modo === segmento.modo
                && simulacion.nombreRutaModo === segmento.nombreRuta)) return;
            simulacion.modo = segmento.modo;
            simulacion.nombreRutaModo = segmento.nombreRuta;
            if (simulacion.busMarker) simulacion.busMarker.setIcon(crearIconoSimulacion(segmento.modo));
            var etiqueta = segmento.modo === 'caminar'
                ? 'Caminando hacia ' + segmento.nombreRuta
                : 'Bus · ' + (segmento.nombreRuta || 'recorrido');
            var modoEl = $('simModo');
            if (modoEl) modoEl.textContent = etiqueta;
            if (capas.estelaSimulacion) {
                capas.estelaSimulacion.setStyle({
                    color: segmento.modo === 'caminar' ? '#fbbf24' : '#34d399',
                    dashArray: segmento.modo === 'caminar' ? '4 6' : null
                });
            }
            if (simulacion.busMarker) {
                var titulo = segmento.modo === 'caminar' ? 'Caminata de transbordo' : 'Bus simulado';
                var detalle = segmento.modo === 'caminar'
                    ? 'A pie desde ' + segmento.origen + ' hasta ' + segmento.nombreRuta +
                        (segmento.esEsquematica ? ' · conexión esquemática' : ' · ruta peatonal estimada')
                    : segmento.nombreRuta || 'Simulación de recorrido';
                simulacion.busMarker.setPopupContent(
                    '<div class="mu-popup mu-popup--pro"><div class="mu-popup__banner"><i class="fas ' +
                    (segmento.modo === 'caminar' ? 'fa-person-walking' : 'fa-bus') + '"></i><span>' +
                    titulo + '</span></div><div class="mu-popup__body"><strong class="mu-popup__title">' +
                    M.escapeHtml(detalle) + '</strong></div></div>'
                );
            }
        }

        function sincronizarParadaTimeline(indiceActual) {
            if (!el.panelParadas) return;
            var nodos = el.panelParadas.querySelectorAll('.linea-tiempo > .parada');
            nodos.forEach(function (li, idx) {
                li.classList.toggle('parada--sim-pasada', indiceActual >= 0 && idx < indiceActual);
                li.classList.toggle('parada--sim-actual', idx === indiceActual);
            });
        }

        function limpiarTimelineSimulacion() {
            if (!el.panelParadas) return;
            el.panelParadas.querySelectorAll('.parada--sim-pasada, .parada--sim-actual').forEach(function (li) {
                li.classList.remove('parada--sim-pasada', 'parada--sim-actual');
            });
        }

        function actualizarBotonSeguirHUD() {
            var btn = $('simBtnSeguir');
            if (!btn) return;
            btn.classList.toggle('simulador-hud__ctrl--activo', !!simulacion.autoSeguir);
            btn.setAttribute('aria-pressed', String(!!simulacion.autoSeguir));
            btn.innerHTML = '<i class="fas fa-crosshairs" aria-hidden="true"></i> ' +
                (simulacion.autoSeguir ? 'Siguiendo' : 'Seguir bus');
        }

        function alArrastrarMapaEnSimulacion() {
            if (simulacion.activa && simulacion.autoSeguir) {
                simulacion.autoSeguir = false;
                actualizarBotonSeguirHUD();
            }
        }

        /** Renderiza el HUD del simulador en el DOM. */
        function crearHUD() {
            var hud = h('div', 'simulador-hud');
            hud.id = 'simuladorHUD';

            // Header
            var header = h('div', 'simulador-hud__header');
            var dot = h('div', 'simulador-hud__dot');
            var titulo = h('div', 'simulador-hud__titulo', 'Simulación en vivo');
            var modo = h('div', 'simulador-hud__modo', 'Bus');
            modo.id = 'simModo';
            var velSpan = h('div', 'simulador-hud__velocidad', '×1');
            velSpan.id = 'simVelocidad';
            header.appendChild(dot);
            header.appendChild(titulo);
            header.appendChild(modo);
            header.appendChild(velSpan);
            hud.appendChild(header);

            // Barra de progreso
            var barraWrap = h('div', 'simulador-hud__barra-wrap');
            var track = h('div', 'simulador-hud__barra-track');
            var fill = h('div', 'simulador-hud__barra-fill');
            fill.id = 'simBarra';
            fill.style.width = '0%';
            track.appendChild(fill);
            barraWrap.appendChild(track);
            var labels = h('div', 'simulador-hud__barra-labels');
            var origenLabel = estado.activo ? mayuscula(estado.activo.barrios[0]) : 'Origen';
            var destinoLabel = estado.activo ? mayuscula(estado.activo.barrios[estado.activo.barrios.length - 1]) : 'Destino';
            labels.appendChild(h('span', null, origenLabel));
            labels.appendChild(h('span', null, destinoLabel));
            barraWrap.appendChild(labels);
            hud.appendChild(barraWrap);

            // Métricas en vivo
            var metricas = h('div', 'simulador-hud__metricas');
            function crearMetrica(id, val, lbl) {
                var m = h('div', 'simulador-hud__metrica');
                var v = h('div', 'simulador-hud__metrica-val', val);
                v.id = id;
                m.appendChild(v);
                m.appendChild(h('div', 'simulador-hud__metrica-lbl', lbl));
                return m;
            }
            metricas.appendChild(crearMetrica('simPorcentaje', '0%', 'Recorrido'));
            metricas.appendChild(crearMetrica('simParadaActual', '0/' + estado.items.length, 'Parada'));
            metricas.appendChild(crearMetrica('simDistRest', '—', 'Resta'));
            hud.appendChild(metricas);

            // Próxima parada
            var proxima = h('div', 'simulador-hud__proxima');
            var proximo_icono = h('div', 'simulador-hud__proxima-icono');
            proximo_icono.appendChild(icono('fas fa-map-pin'));
            proxima.appendChild(proximo_icono);
            var proxInfo = h('div', 'simulador-hud__proxima-info');
            proxInfo.appendChild(h('div', 'simulador-hud__proxima-label', 'Próxima parada'));
            var proxNombre = h('div', 'simulador-hud__proxima-nombre', origenLabel);
            proxNombre.id = 'simProximaNombre';
            proxInfo.appendChild(proxNombre);
            var proxDist = h('div', 'simulador-hud__proxima-dist', '—');
            proxDist.id = 'simProximaDist';
            proxInfo.appendChild(proxDist);
            proxima.appendChild(proxInfo);
            hud.appendChild(proxima);

            // Alerta de parada (oculta inicialmente)
            var alertaEl = h('div', 'simulador-alerta');
            alertaEl.id = 'simAlerta';
            alertaEl.hidden = true;
            alertaEl.appendChild(icono('fas fa-bell'));
            var alertaTxt = h('span', null, '');
            alertaTxt.id = 'simAlertaTxt';
            alertaEl.appendChild(alertaTxt);
            hud.appendChild(alertaEl);

            // Controles
            var ctrl = h('div', 'simulador-hud__controles');
            var btnPausa = h('button', 'simulador-hud__ctrl simulador-hud__ctrl--play');
            btnPausa.id = 'simBtnPausa';
            btnPausa.type = 'button';
            btnPausa.innerHTML = '<i class="fas fa-pause" aria-hidden="true"></i> Pausar';
            btnPausa.addEventListener('click', function () {
                if (simulacion.pausada) reanudarSimulacion(); else pausarSimulacion();
            });
            var btnStop = h('button', 'simulador-hud__ctrl');
            btnStop.type = 'button';
            btnStop.innerHTML = '<i class="fas fa-stop" aria-hidden="true"></i> Detener';
            btnStop.addEventListener('click', detenerSimulacion);
            var btnVolar = h('button', 'simulador-hud__ctrl');
            btnVolar.id = 'simBtnSeguir';
            btnVolar.type = 'button';
            btnVolar.setAttribute('aria-pressed', 'false');
            btnVolar.innerHTML = '<i class="fas fa-crosshairs" aria-hidden="true"></i> Seguir bus';
            btnVolar.addEventListener('click', function () {
                simulacion.autoSeguir = !simulacion.autoSeguir;
                actualizarBotonSeguirHUD();
                if (simulacion.busMarker) {
                    mapa.flyTo(simulacion.busMarker.getLatLng(), Math.max(mapa.getZoom(), 16), { duration: 0.65 });
                }
            });
            ctrl.appendChild(btnPausa);
            ctrl.appendChild(btnStop);
            ctrl.appendChild(btnVolar);
            hud.appendChild(ctrl);

            // Selector de velocidad
            var speedRow = h('div', 'simulador-hud__speed');
            [1, 2, 5, 10].forEach(function (factor) {
                var btn = h('button', 'simulador-hud__speed-btn' + (factor === 1 ? ' simulador-hud__speed-btn--activo' : ''));
                btn.type = 'button';
                btn.textContent = '×' + factor;
                btn.dataset.factor = factor;
                btn.addEventListener('click', function () {
                    document.querySelectorAll('.simulador-hud__speed-btn').forEach(function (b) {
                        b.classList.toggle('simulador-hud__speed-btn--activo', b === btn);
                    });
                    simulacion.speedFactor = factor;
                    if ($('simVelocidad')) $('simVelocidad').textContent = '×' + factor;
                });
                speedRow.appendChild(btn);
            });
            hud.appendChild(speedRow);

            return hud;
        }

        function duracionBaseSegmentoSeg(segmento) {
            if (!segmento || !Number.isFinite(segmento.distanciaKm)) return 3.2;
            if (segmento.modo === 'caminar') {
                return Math.min(8, Math.max(2.6, segmento.distanciaKm / 0.12));
            }
            return Math.min(18, Math.max(3.2, segmento.distanciaKm * 1.05));
        }

        function posicionInterpoladaSegmento(segmento, distKm) {
            var coords = segmento.coords;
            var dists = segmento.distanciasAcumuladasKm;
            var clamped = Math.max(0, Math.min(segmento.distanciaKm, distKm));
            var lo = 0;
            var hi = dists.length - 1;
            while (lo + 1 < hi) {
                var mid = (lo + hi) >> 1;
                if (dists[mid] <= clamped) lo = mid; else hi = mid;
            }
            var a = coords[lo];
            var b = coords[hi] || a;
            var segLen = dists[hi] - dists[lo];
            var t = segLen > 0 ? Math.max(0, Math.min(1, (clamped - dists[lo]) / segLen)) : 0;
            var lat = a[1] + (b[1] - a[1]) * t;
            var lng = a[0] + (b[0] - a[0]) * t;
            var rumbo = haversineKm(a[1], a[0], b[1], b[0]) > 0.001
                ? calcularRumboGrados(a[1], a[0], b[1], b[0])
                : simulacion.ultimoRumbo;
            simulacion.ultimoRumbo = rumbo;
            return { lat: lat, lng: lng, rumbo: rumbo, vertexIndex: lo };
        }

        function programarSiguienteFrameSimulacion() {
            if (!simulacion.activa || simulacion.pausada) return;
            var movimientoReducido = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (movimientoReducido || typeof global.requestAnimationFrame !== 'function') {
                simulacion.lastFrameTs = Date.now();
                simulacion.timer = global.setTimeout(function () {
                    pasoSimulacion((Date.now() - simulacion.lastFrameTs) / 1000);
                }, 220);
            } else {
                simulacion.lastFrameTs = performance.now();
                var loop = function (ahora) {
                    if (!simulacion.activa || simulacion.pausada) return;
                    var dt = Math.min(0.12, Math.max(0.008, (ahora - simulacion.lastFrameTs) / 1000));
                    simulacion.lastFrameTs = ahora;
                    pasoSimulacion(dt);
                    if (simulacion.activa && !simulacion.pausada) {
                        simulacion.rafId = global.requestAnimationFrame(loop);
                    }
                };
                simulacion.rafId = global.requestAnimationFrame(loop);
            }
        }

        function detenerBucleSimulacion() {
            if (simulacion.rafId != null && typeof global.cancelAnimationFrame === 'function') {
                global.cancelAnimationFrame(simulacion.rafId);
                simulacion.rafId = null;
            }
            if (simulacion.timer != null) {
                global.clearTimeout(simulacion.timer);
                global.clearInterval(simulacion.timer);
                simulacion.timer = null;
            }
            if (simulacion.finTimer != null) {
                global.clearTimeout(simulacion.finTimer);
                simulacion.finTimer = null;
            }
        }

        function iniciarSimulacion() {
            if (!privado || !estado.trayecto) {
                M.mostrarAviso('Primero planifica un recorrido para poder simularlo.', 'warn', 4000);
                return;
            }
            var segmentos = segmentosDelTrayecto();
            if (segmentos === null) {
                M.mostrarAviso(
                    'No se puede simular este viaje de forma continua: verifica las coordenadas del transbordo y espera a que todos los trazados estén disponibles.',
                    'warn',
                    7000
                );
                return;
            }
            if (!segmentos.length) {
                M.mostrarAviso('El trayecto no tiene suficientes puntos para simular.', 'warn', 4000);
                return;
            }

            var distanciaTotalKm = segmentos.reduce(function (total, segmento) {
                return total + segmento.distanciaKm;
            }, 0);
            if (!Number.isFinite(distanciaTotalKm) || distanciaTotalKm <= 0) {
                M.mostrarAviso('No se puede simular el trayecto porque no tiene una distancia válida.', 'warn', 4000);
                return;
            }

            detenerSimulacion();

            simulacion.segmentos = segmentos;
            simulacion.segmentoIndice = 0;
            simulacion.indice = 0;
            simulacion.progresoSegmentoKm = 0;
            simulacion.progresoRealizadoKm = 0;
            simulacion.distanciaTotalKm = distanciaTotalKm;
            simulacion.activa = true;
            simulacion.pausada = false;
            simulacion.speedFactor = 1;
            simulacion.autoSeguir = false;
            simulacion.ultimaParadaAnunciada = -1;
            simulacion.modo = null;
            simulacion.nombreRutaModo = null;
            simulacion.ultimoRumbo = 0;

            var primerSegmento = segmentos[0];
            var primerPunto = primerSegmento.coords[0];
            var puntoInicial = [primerPunto[1], primerPunto[0]];
            simulacion.estelaCoords = [puntoInicial];
            capas.estelaSimulacion = L.polyline([puntoInicial], {
                color: primerSegmento.modo === 'caminar' ? '#fbbf24' : '#34d399',
                weight: 5,
                opacity: 0.92,
                lineCap: 'round',
                interactive: false
            }).addTo(mapa);

            simulacion.busMarker = L.marker(puntoInicial, {
                icon: crearIconoSimulacion(primerSegmento.modo),
                zIndexOffset: 1000,
                riseOnHover: true
            }).addTo(mapa);
            simulacion.busMarker.bindPopup('');

            var simTrigger = $('simuladorTrigger');
            var hud = crearHUD();
            if (simTrigger && simTrigger.parentNode) {
                simTrigger.parentNode.insertBefore(hud, simTrigger.nextSibling);
            }

            if (simTrigger) {
                simTrigger.className = 'simulador-trigger simulador-trigger--activo';
                simTrigger.innerHTML = '<i class="fas fa-stop-circle" aria-hidden="true"></i><span>Detener simulación</span>';
            }
            actualizarModoSimulacion(primerSegmento);

            mapa.off('dragstart', alArrastrarMapaEnSimulacion);
            mapa.on('dragstart', alArrastrarMapaEnSimulacion);
            mapa.flyTo(puntoInicial, 15, { duration: 0.9 });

            if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                global.BustrakerNotificaciones.chime();
                global.BustrakerNotificaciones.hablar('Iniciando simulación del recorrido desde ' +
                    (estado.activo ? mayuscula(estado.activo.barrios[0]) : 'el origen'), true);
            }

            programarSiguienteFrameSimulacion();
        }

        function pasoSimulacion(dtSec) {
            if (!simulacion.activa || simulacion.pausada) return;
            var segmento = simulacion.segmentos[simulacion.segmentoIndice];
            if (!segmento) {
                finalizarSimulacion();
                return;
            }
            var dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0.2;
            var duracionSeg = duracionBaseSegmentoSeg(segmento);
            var velocidadKmPorSeg = (segmento.distanciaKm / duracionSeg) * simulacion.speedFactor;
            simulacion.progresoSegmentoKm += velocidadKmPorSeg * dt;

            if (simulacion.progresoSegmentoKm >= segmento.distanciaKm) {
                simulacion.progresoRealizadoKm += segmento.distanciaKm;
                simulacion.segmentoIndice++;
                simulacion.progresoSegmentoKm = 0;
                segmento = simulacion.segmentos[simulacion.segmentoIndice];
                if (!segmento) {
                    finalizarSimulacion();
                    return;
                }
                actualizarModoSimulacion(segmento);
                if (segmento.coords.length) {
                    simulacion.estelaCoords = [[segmento.coords[0][1], segmento.coords[0][0]]];
                }
            }

            var pos = posicionInterpoladaSegmento(segmento, simulacion.progresoSegmentoKm);
            var lat = pos.lat;
            var lng = pos.lng;
            simulacion.busMarker.setLatLng([lat, lng]);

            var headingEl = $('simHeadingArrow');
            if (headingEl) {
                headingEl.style.transform = 'rotate(' + Math.round(pos.rumbo) + 'deg)';
            }

            if (capas.estelaSimulacion) {
                var nuevaEstela = segmento.coords.slice(0, pos.vertexIndex + 1).map(function (c) {
                    return [c[1], c[0]];
                });
                nuevaEstela.push([lat, lng]);
                capas.estelaSimulacion.setLatLngs(nuevaEstela);
            }

            if (simulacion.autoSeguir) {
                var ahoraMs = Date.now();
                if (ahoraMs - simulacion.ultimoPanMs >= 160) {
                    simulacion.ultimoPanMs = ahoraMs;
                    mapa.panTo([lat, lng], { animate: false });
                }
            }

            var recorridoActualKm = simulacion.progresoRealizadoKm + simulacion.progresoSegmentoKm;
            var pct = Math.min(100, Math.max(1, Math.round((recorridoActualKm / simulacion.distanciaTotalKm) * 100)));
            var barraEl = $('simBarra');
            if (barraEl) barraEl.style.width = pct + '%';
            var pctEl = $('simPorcentaje');
            if (pctEl) pctEl.textContent = pct + '%';

            var restante = Math.max(0, simulacion.distanciaTotalKm - recorridoActualKm);
            var distEl = $('simDistRest');
            if (distEl) distEl.textContent = formatearDistancia(restante * 1000);

            var paradaMasCercana = null, menorDistParada = Infinity, indiceParada = -1;
            estado.items.forEach(function (it, idx) {
                if (!Number.isFinite(it.lat) || !Number.isFinite(it.lng)) return;
                var d = haversineKm(lat, lng, it.lat, it.lng);
                if (d < menorDistParada) { menorDistParada = d; paradaMasCercana = it; indiceParada = idx; }
            });

            var paradaEl = $('simParadaActual');
            if (paradaEl && paradaMasCercana) {
                paradaEl.textContent = (indiceParada + 1) + '/' + estado.items.length;
                sincronizarParadaTimeline(indiceParada);
            }

            var proxIt = null, proxDistancia = 0;
            for (var proxIdx = Math.max(0, indiceParada + 1); proxIdx < estado.items.length; proxIdx++) {
                var candidato = estado.items[proxIdx];
                if (!Number.isFinite(candidato.lat) || !Number.isFinite(candidato.lng)) continue;
                var distanciaCandidato = haversineKm(lat, lng, candidato.lat, candidato.lng);
                if (distanciaCandidato > 0.05) {
                    proxIt = candidato;
                    proxDistancia = distanciaCandidato;
                    break;
                }
            }
            var proxNombreEl = $('simProximaNombre');
            var proxDistEl = $('simProximaDist');
            if (proxNombreEl) proxNombreEl.textContent = proxIt ? proxIt.nombre : 'Llegando al destino';
            if (proxDistEl) {
                proxDistEl.textContent = proxIt
                    ? formatearDistancia(proxDistancia * 1000)
                    : '—';
            }

            var alertaEl = $('simAlerta');
            var alertaTxtEl = $('simAlertaTxt');
            if (paradaMasCercana && menorDistParada < 0.1 && alertaEl && alertaTxtEl) {
                alertaEl.hidden = false;
                alertaTxtEl.textContent = '¡Próxima parada: ' + paradaMasCercana.nombre + '! (' + formatearDistancia(menorDistParada * 1000) + ')';
                if (indiceParada !== simulacion.ultimaParadaAnunciada) {
                    simulacion.ultimaParadaAnunciada = indiceParada;
                    if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                        global.BustrakerNotificaciones.hablar('Próxima parada: ' + paradaMasCercana.nombre, false);
                    }
                }
            } else if (alertaEl) {
                alertaEl.hidden = true;
            }
        }

        function pausarSimulacion() {
            simulacion.pausada = true;
            detenerBucleSimulacion();
            var btnPausa = $('simBtnPausa');
            if (btnPausa) btnPausa.innerHTML = '<i class="fas fa-play" aria-hidden="true"></i> Reanudar';
        }

        function reanudarSimulacion() {
            if (!simulacion.activa) return;
            simulacion.pausada = false;
            programarSiguienteFrameSimulacion();
            var btnPausa = $('simBtnPausa');
            if (btnPausa) btnPausa.innerHTML = '<i class="fas fa-pause" aria-hidden="true"></i> Pausar';
        }

        function finalizarSimulacion() {
            detenerBucleSimulacion();
            simulacion.activa = false;
            simulacion.pausada = false;
            mapa.off('dragstart', alArrastrarMapaEnSimulacion);
            sincronizarParadaTimeline(estado.items.length);

            var hud = $('simuladorHUD');
            if (hud) {
                vaciar(hud);
                var fin = h('div', 'simulador-fin');
                var check = h('div', 'simulador-fin__check');
                check.innerHTML = '<i class="fas fa-circle-check" aria-hidden="true"></i>';
                fin.appendChild(check);
                fin.appendChild(h('div', 'simulador-fin__titulo', '¡Llegaste al destino!'));
                fin.appendChild(h('div', 'simulador-fin__sub',
                    mayuscula(estado.activo ? estado.activo.barrios[estado.activo.barrios.length - 1] : 'Destino')));
                var btnRepetir = h('button', 'simulador-hud__ctrl simulador-hud__ctrl--play');
                btnRepetir.type = 'button';
                btnRepetir.innerHTML = '<i class="fas fa-rotate-right" aria-hidden="true"></i> Repetir recorrido';
                btnRepetir.addEventListener('click', iniciarSimulacion);
                fin.appendChild(btnRepetir);
                hud.appendChild(fin);
            }

            var simTrigger = $('simuladorTrigger');
            if (simTrigger) {
                simTrigger.className = 'simulador-trigger';
                simTrigger.innerHTML = '<i class="fas fa-play-circle" aria-hidden="true"></i><span>Simular recorrido en vivo</span>';
            }

            if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                global.BustrakerNotificaciones.chime();
                global.BustrakerNotificaciones.hablar('Simulación completada. Llegaste a ' +
                    (estado.activo ? mayuscula(estado.activo.barrios[estado.activo.barrios.length - 1]) : 'el destino'), true);
            }

            var marcadorFinalizado = simulacion.busMarker;
            var estelaFinalizada = capas.estelaSimulacion;
            simulacion.finTimer = global.setTimeout(function () {
                if (marcadorFinalizado && mapa.hasLayer(marcadorFinalizado)) {
                    mapa.removeLayer(marcadorFinalizado);
                }
                if (estelaFinalizada && mapa.hasLayer(estelaFinalizada)) {
                    mapa.removeLayer(estelaFinalizada);
                }
                if (simulacion.busMarker === marcadorFinalizado) {
                    simulacion.busMarker = null;
                }
                if (capas.estelaSimulacion === estelaFinalizada) {
                    capas.estelaSimulacion = null;
                }
                limpiarTimelineSimulacion();
            }, 3000);
        }

        function detenerSimulacion() {
            detenerBucleSimulacion();
            simulacion.activa = false;
            simulacion.pausada = false;
            simulacion.autoSeguir = false;
            simulacion.indice = 0;
            simulacion.progresoSegmentoKm = 0;
            simulacion.segmentos = [];
            simulacion.segmentoIndice = 0;
            simulacion.progresoRealizadoKm = 0;
            simulacion.distanciaTotalKm = 0;
            simulacion.estelaCoords = [];
            simulacion.modo = null;
            simulacion.nombreRutaModo = null;
            simulacion.ultimaParadaAnunciada = -1;
            mapa.off('dragstart', alArrastrarMapaEnSimulacion);
            limpiarTimelineSimulacion();
            if (capas.estelaSimulacion) {
                mapa.removeLayer(capas.estelaSimulacion);
                capas.estelaSimulacion = null;
            }
            if (simulacion.busMarker) {
                mapa.removeLayer(simulacion.busMarker);
                simulacion.busMarker = null;
            }
            var hud = $('simuladorHUD');
            if (hud) hud.remove();
            var simTrigger = $('simuladorTrigger');
            if (simTrigger) {
                simTrigger.className = 'simulador-trigger';
                simTrigger.innerHTML = '<i class="fas fa-play-circle" aria-hidden="true"></i><span>Simular recorrido en vivo</span>';
            }
        }

        /* ===================== TRAYECTO Y BARRIOS CERCANOS ===================== */
        function barriosEnTrayecto(geometria, radioKm) {
            var encontrados = new Map();
            estado.barrios.forEach(function (b) {
                if (!Number.isFinite(b.lat) || !Number.isFinite(b.lng)) return;
                var p = proyectarEnTrayecto(b.lat, b.lng, geometria);
                if (p && p.distanciaAlTrayectoKm <= radioKm && !encontrados.has(b.nombreN)) {
                    encontrados.set(b.nombreN, { nombre: b.nombre, desde: p.distanciaDesdeInicioKm });
                }
            });
            return Array.from(encontrados.values()).sort(function (a, b) { return a.desde - b.desde; });
        }

        function establecerTrayecto(geometria) {
            estado.trayecto = geometria;
            estado.barriosTrayecto = geometria ? barriosEnTrayecto(geometria, 0.7) : [];
            if (el.barriosTrayecto) {
                el.barriosTrayecto.textContent = estado.barriosTrayecto.length
                    ? 'Barrios cercanos al trayecto, en orden aproximado: ' + estado.barriosTrayecto.map(function (b) { return b.nombre; }).join(' → ')
                    : (geometria ? 'No se identificaron barrios cercanos a este trazado.' : '');
                el.barriosTrayecto.hidden = !el.barriosTrayecto.textContent;
            }
            actualizarEstadoUbicacion();
            actualizarPanelSeguimiento();
        }

        /* ===================== UBICACIÓN EN VIVO ===================== */
        function actualizarEstadoUbicacion() {
            var u = estado.ubicacion;
            if (!el.locationStatus || !u) return;
            var solicitud = ++estado.solicitudBarrio;
            var paradas = estado.items.filter(function (p) { return p.tipo === 'parada'; });
            var partes = [estado.gpsError ? 'GPS sin señal' :
                (estado.seguimiento !== null ? 'GPS activo' : 'Última ubicación')];
            if (paradas.length) {
                var mejor = null;
                paradas.forEach(function (p) {
                    var m = haversineKm(u.lat, u.lng, p.lat, p.lng) * 1000;
                    if (!mejor || m < mejor.m) mejor = { p: p, m: m };
                });
                partes.push('Parada cercana: ' + mejor.p.nombre + ' · ' + formatearDistancia(mejor.m));
            }
            barrioCatastralEnCoordenadas(u.lat, u.lng, u.precision).then(function (nombre) {
                if (estado.ubicacion !== u || estado.solicitudBarrio !== solicitud) return;
                partes.push(nombre || (Number.isFinite(u.precision)
                    ? 'Barrio no confirmado (GPS ±' + Math.round(u.precision) + ' m o límite ambiguo)'
                    : 'Barrio no identificado en la cartografía catastral'));
                el.locationStatus.textContent = partes.join(' · ');
            }).catch(function (error) {
                if (estado.ubicacion !== u || estado.solicitudBarrio !== solicitud) return;
                console.error('No se pudo determinar el barrio desde la cartografía catastral.', error);
                partes.push('Barrio no disponible');
                el.locationStatus.textContent = partes.join(' · ');
            });
        }

        function alRecibirUbicacion(posicion) {
            var lat = posicion.coords.latitude, lng = posicion.coords.longitude;
            var primera = estado.ubicacion === null;
            estado.ubicacion = {
                lat: lat, lng: lng, precision: posicion.coords.accuracy,
                timestamp: posicion.timestamp || Date.now()
            };
            estado.gpsError = '';

            if (!capas.usuario) {
                capas.usuario = L.marker([lat, lng], {
                    icon: L.divIcon({ className: 'user-location-icon', html: '<span></span>', iconSize: [28, 28], iconAnchor: [14, 14] }),
                    keyboard: false
                }).bindPopup('Tu ubicación actual (GPS)').addTo(mapa);
            } else {
                capas.usuario.setLatLng([lat, lng]);
            }
            if (Number.isFinite(posicion.coords.accuracy)) {
                if (!capas.precision) {
                    capas.precision = L.circle([lat, lng], { radius: posicion.coords.accuracy, color: '#1877f2', weight: 1,
                        fillColor: '#1877f2', fillOpacity: 0.08, interactive: false }).addTo(mapa);
                } else {
                    capas.precision.setLatLng([lat, lng]);
                    capas.precision.setRadius(posicion.coords.accuracy);
                }
            }

            var debeSugerirOrigen = estado.origenGpsPendiente || (primera && !estado.origen);
            estado.origenGpsPendiente = false;
            if (primera) {
                mapa.setView([lat, lng], Math.max(mapa.getZoom(), 15));
            }
            if (debeSugerirOrigen) sugerirOrigen(lat, lng, estado.ubicacion);
            actualizarEstadoUbicacion();
            enviarUbicacionCompartida();
            evaluarCoincidenciaDeRuta();
            evaluarLlegada();
            actualizarPanelSeguimiento();

            // Notificación hablada de cambio de barrio en vivo
            barrioCatastralEnCoordenadas(lat, lng, estado.ubicacion.precision).then(function (nombre) {
                if (!nombre) return;
                var nombreN = normalizar(nombre);
                if (estado.ultimoBarrioVoz !== nombreN) {
                    var anterior = estado.ultimoBarrioVoz;
                    estado.ultimoBarrioVoz = nombreN;
                    if (anterior && global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                        global.BustrakerNotificaciones.hablar('Ingresando al barrio ' + nombre, false);
                    }
                }
            });
        }

        function sugerirOrigen(lat, lng, ubicacion) {
            barrioCatastralEnCoordenadas(lat, lng, ubicacion && ubicacion.precision).then(function (nombre) {
                if (estado.ubicacion !== ubicacion) return;
                if (!nombre) {
                    M.mostrarAviso('No se pudo confirmar un barrio catastral con el punto y la precisión GPS actuales. Se conserva el origen actual.', 'warn', 8000);
                    return;
                }
                var nombreN = normalizar(nombre);
                var nombreDisponible = mapaBarriosDisponibles().get(nombreN) || nombre;
                el.origen.value = nombreDisponible;
                alCambiarOrigen();
                M.mostrarAviso('Barrio de origen detectado por GPS: ' + nombreDisponible, 'ok', 5000);
                if (global.BustrakerNotificaciones && global.BustrakerNotificaciones.hablar) {
                    global.BustrakerNotificaciones.hablar('Ubicación en barrio ' + nombreDisponible, false);
                }
            }).catch(function (error) {
                if (estado.ubicacion !== ubicacion) return;
                console.error('No se pudo consultar la cartografía catastral para detectar el barrio de origen.', error);
                M.mostrarAviso('No se pudo consultar la cartografía catastral. Se conserva el origen actual.', 'error', 8000);
            });
        }

        function fijarBotonSeguimiento(activo) {
            el.btnSeguirUbicacion.replaceChildren(
                icono(activo ? 'fas fa-location-crosshairs' : 'fas fa-location-arrow'),
                document.createTextNode(activo ? ' Pausar ubicación' : ' Usar mi ubicación'));
            el.btnSeguirUbicacion.setAttribute('aria-pressed', String(activo));
        }

        function alternarSeguimiento() {
            if (estado.seguimiento !== null) {
                navigator.geolocation.clearWatch(estado.seguimiento);
                estado.seguimiento = null;
                estado.origenGpsPendiente = false;
                fijarBotonSeguimiento(false);
                estado.gpsError = '';
                el.locationStatus.textContent = estado.ubicacion
                    ? 'Última ubicación disponible.'
                    : 'Ubicación pausada.';
                if (estado.ubicacion) actualizarEstadoUbicacion();
                actualizarPanelSeguimiento();
                return;
            }
            estado.origenGpsPendiente = !estado.activo;
            iniciarSeguimiento();
        }

        function iniciarSeguimiento() {
            if (!navigator.geolocation) {
                estado.origenGpsPendiente = false;
                el.locationStatus.textContent = 'Este navegador no permite acceder a la ubicación.';
                estado.gpsError = 'Este navegador no permite acceder a la ubicación.';
                expandirPanelSeguimiento(true);
                actualizarPanelSeguimiento();
                return;
            }
            estado.gpsError = '';
            el.locationStatus.textContent = 'Esperando permiso y señal GPS…';
            fijarBotonSeguimiento(true);
            estado.seguimiento = navigator.geolocation.watchPosition(alRecibirUbicacion, function (error) {
                var mensajes = {
                    1: 'Permiso de ubicación denegado. Puedes habilitarlo en el navegador.',
                    2: 'No se pudo determinar la ubicación. Intenta de nuevo al aire libre.',
                    3: 'La ubicación tardó demasiado. Intenta de nuevo.'
                };
                el.locationStatus.textContent = mensajes[error.code] || 'No se pudo obtener la ubicación.';
                estado.gpsError = el.locationStatus.textContent;
                estado.origenGpsPendiente = false;
                if (estado.seguimiento !== null) navigator.geolocation.clearWatch(estado.seguimiento);
                estado.seguimiento = null;
                fijarBotonSeguimiento(false);
                expandirPanelSeguimiento(true);
                actualizarPanelSeguimiento();
            }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
            actualizarPanelSeguimiento();
        }

        function evaluarCoincidenciaDeRuta() {
            var movimiento = estado.movimientoRuta, ubicacion = estado.ubicacion;
            if (!estado.activo || !estado.trayecto || !ubicacion
                || (Number.isFinite(ubicacion.precision) && ubicacion.precision > 65)) {
                movimiento.ultimaMuestra = null;
                movimiento.avances = 0;
                movimiento.detectado = false;
                return;
            }
            var proyeccion = proyectarEnTrayecto(ubicacion.lat, ubicacion.lng, estado.trayecto);
            if (!proyeccion || proyeccion.distanciaAlTrayectoKm > 0.12) {
                movimiento.ultimaMuestra = null;
                movimiento.avances = 0;
                if (proyeccion && proyeccion.distanciaAlTrayectoKm > 0.25) movimiento.detectado = false;
                return;
            }

            var actual = { distancia: proyeccion.distanciaDesdeInicioKm, tiempo: ubicacion.timestamp };
            var anterior = movimiento.ultimaMuestra;
            if (anterior) {
                var segundos = (actual.tiempo - anterior.tiempo) / 1000;
                if (segundos >= 1 && segundos <= 25) {
                    var avanceKm = actual.distancia - anterior.distancia;
                    var velocidadKmh = avanceKm * 3600 / segundos;
                    if (avanceKm >= 0.012 && velocidadKmh >= 7 && velocidadKmh <= 60) {
                        movimiento.avances++;
                    } else if (avanceKm < -0.02 || velocidadKmh > 60 || velocidadKmh < 0) {
                        movimiento.avances = 0;
                    }
                    movimiento.ultimaMuestra = actual;
                } else if (segundos > 25 || segundos <= 0) {
                    movimiento.avances = 0;
                    movimiento.ultimaMuestra = actual;
                }
            } else {
                movimiento.ultimaMuestra = actual;
            }
            if (!movimiento.detectado && movimiento.avances >= 2) {
                movimiento.detectado = true;
                expandirPanelSeguimiento(true);
            }
        }

        function agregarPanelSeguimiento() {
            var ControlSeguimiento = L.Control.extend({
                options: { position: 'topleft' },
                onAdd: function () {
                    var contenedor = L.DomUtil.create('div', 'estado-viaje-control');
                    var boton = L.DomUtil.create('button', 'estado-viaje__boton', contenedor);
                    boton.type = 'button';
                    boton.setAttribute('aria-label', 'Abrir estado del viaje');
                    boton.setAttribute('aria-expanded', 'false');
                    boton.setAttribute('aria-controls', 'panelEstadoViaje');
                    boton.appendChild(icono('fas fa-satellite-dish'));
                    boton.appendChild(h('span', 'estado-viaje__indicador'));

                    var panel = h('section', 'estado-viaje');
                    panel.id = 'panelEstadoViaje';
                    panel.setAttribute('aria-label', 'Estado del viaje en tiempo real');
                    panel.hidden = true;
                    var cabecera = h('header', 'estado-viaje__cabecera');
                    var insignia = h('span', 'estado-viaje__insignia');
                    insignia.appendChild(icono('fas fa-location-crosshairs'));
                    cabecera.appendChild(insignia);
                    var titulos = h('div', 'estado-viaje__titulos');
                    titulos.appendChild(h('span', 'estado-viaje__eyebrow', 'BUSTRAKER · GPS EN VIVO'));
                    titulos.appendChild(h('h2', null, 'Estado del viaje'));
                    cabecera.appendChild(titulos);
                    var cerrar = h('button', 'estado-viaje__cerrar');
                    cerrar.type = 'button';
                    cerrar.setAttribute('aria-label', 'Cerrar estado del viaje');
                    cerrar.appendChild(icono('fas fa-xmark'));
                    cabecera.appendChild(cerrar);
                    panel.appendChild(cabecera);
                    var estadoVisual = h('div', 'estado-viaje__estado');
                    estadoVisual.setAttribute('role', 'status');
                    estadoVisual.setAttribute('aria-live', 'polite');
                    panel.appendChild(estadoVisual);
                    var ruta = h('p', 'estado-viaje__ruta');
                    panel.appendChild(ruta);
                    var tituloBarrios = h('h3', 'estado-viaje__subtitulo', 'Barrios muy cerca');
                    panel.appendChild(tituloBarrios);
                    var descripcion = h('p', 'estado-viaje__nota',
                        'Radio de 300 m desde el GPS. Distancias a puntos de referencia del barrio; no indican sus límites.');
                    panel.appendChild(descripcion);
                    var lista = h('ul', 'estado-viaje__barrios');
                    panel.appendChild(lista);
                    var precision = h('p', 'estado-viaje__pie');
                    precision.appendChild(icono('fas fa-circle-info'));
                    precision.appendChild(document.createTextNode(
                        'La coincidencia con la ruta es aproximada y no confirma el abordaje ni la ubicación del bus.'));
                    panel.appendChild(precision);
                    var reintentar = h('button', 'estado-viaje__reintentar', 'Reintentar GPS');
                    reintentar.type = 'button';
                    reintentar.hidden = true;
                    reintentar.addEventListener('click', iniciarSeguimiento);
                    panel.appendChild(reintentar);
                    contenedor.appendChild(panel);

                    boton.addEventListener('click', function () {
                        expandirPanelSeguimiento(panel.hidden);
                    });
                    cerrar.addEventListener('click', function () { expandirPanelSeguimiento(false); });
                    L.DomEvent.disableClickPropagation(contenedor);
                    L.DomEvent.disableScrollPropagation(contenedor);
                    panelEstado.boton = boton;
                    panelEstado.panel = panel;
                    panelEstado.estado = estadoVisual;
                    panelEstado.ruta = ruta;
                    panelEstado.lista = lista;
                    panelEstado.reintentar = reintentar;
                    panelEstado.firma = '';
                    panelEstado.barriosVisibles = '';
                    return contenedor;
                }
            });
            mapa.addControl(new ControlSeguimiento());
        }

        function expandirPanelSeguimiento(abierto) {
            if (!panelEstado.panel) return;
            panelEstado.panel.hidden = !abierto;
            panelEstado.boton.setAttribute('aria-expanded', String(abierto));
            panelEstado.boton.setAttribute('aria-label', abierto
                ? 'Cerrar estado del viaje' : 'Abrir estado del viaje');
        }

        function actualizarPanelSeguimiento() {
            if (!panelEstado.panel) return;
            if (el.btnFinalizarTrayecto) {
                el.btnFinalizarTrayecto.hidden = !privado || !estado.activo || estado.resumenConfirmado;
            }
            var ubicacion = estado.ubicacion;
            var precisionBaja = ubicacion && Number.isFinite(ubicacion.precision) && ubicacion.precision > 100;
            var barriosCercanos = [];
            if (ubicacion && estado.seguimiento !== null && !estado.gpsError
                && estado.activo && !precisionBaja) {
                var rutaNombres = new Set(estado.activo.barriosN);
                barriosCercanos = estado.barrios.filter(function (barrio) {
                    return rutaNombres.has(barrio.nombreN)
                        && Number.isFinite(barrio.lat) && Number.isFinite(barrio.lng);
                }).map(function (barrio) {
                    return {
                        barrio: barrio,
                        distancia: haversineKm(ubicacion.lat, ubicacion.lng, barrio.lat, barrio.lng) * 1000
                    };
                }).filter(function (item) { return item.distancia <= 300; })
                    .sort(function (a, b) { return a.distancia - b.distancia; })
                    .slice(0, 4);
            }

            var mensaje, clase = '';
            if (estado.gpsError) {
                mensaje = estado.gpsError;
                clase = ' estado-viaje__estado--aviso';
            } else if (!ubicacion) {
                mensaje = 'Solicitando acceso y señal GPS…';
            } else if (!estado.activo) {
                mensaje = 'Planifica y selecciona una ruta verificada para activar el seguimiento del recorrido.';
            } else if (precisionBaja) {
                mensaje = 'La señal GPS tiene poca precisión para mostrar barrios cercanos con fiabilidad.';
                clase = ' estado-viaje__estado--aviso';
            } else if (!estado.trayecto) {
                mensaje = 'Ruta seleccionada. Calculando su trazado de referencia…';
            } else if (estado.movimientoRuta.detectado) {
                mensaje = 'Posible desplazamiento coincidente con el recorrido';
                clase = ' estado-viaje__estado--movimiento';
            } else {
                var proyeccion = proyectarEnTrayecto(ubicacion.lat, ubicacion.lng, estado.trayecto);
                mensaje = proyeccion && proyeccion.distanciaAlTrayectoKm <= 0.12
                    ? 'GPS cerca del recorrido; comprobando movimiento…'
                    : 'Esperando una ubicación próxima al recorrido seleccionado…';
            }
            panelEstado.estado.className = 'estado-viaje__estado' + clase;
            panelEstado.estado.textContent = mensaje;
            panelEstado.reintentar.hidden = !estado.gpsError;
            panelEstado.ruta.textContent = estado.activo
                ? 'Recorrido: ' + estado.activo.tramos.map(function (tramo) {
                    return nombreRutaEnSentido(tramo.ruta);
                }).join(' → ')
                : 'Sin recorrido seleccionado';
            panelEstado.boton.classList.toggle('estado-viaje__boton--activo',
                !!(ubicacion && estado.seguimiento !== null && !estado.gpsError));
            panelEstado.boton.classList.toggle('estado-viaje__boton--movimiento',
                !!(estado.movimientoRuta && estado.movimientoRuta.detectado));

            var firmaBarrios = barriosCercanos.map(function (item) { return item.barrio.nombreN; }).join('|');
            if (firmaBarrios && firmaBarrios !== panelEstado.barriosVisibles) {
                expandirPanelSeguimiento(true);
            }
            panelEstado.barriosVisibles = firmaBarrios;
            var firma = mensaje + '|' + barriosCercanos.map(function (item) {
                return item.barrio.nombreN + ':' + Math.round(item.distancia / 10);
            }).join('|');
            if (firma === panelEstado.firma) return;
            panelEstado.firma = firma;
            vaciar(panelEstado.lista);
            if (!estado.activo) {
                panelEstado.lista.appendChild(h('li', 'estado-viaje__vacio',
                    'Los barrios se mostrarán cuando elijas el recorrido de tu viaje.'));
            } else if (precisionBaja) {
                panelEstado.lista.appendChild(h('li', 'estado-viaje__vacio',
                    'Mejora la señal GPS para identificar barrios próximos.'));
            } else if (!estado.seguimiento || estado.gpsError) {
                panelEstado.lista.appendChild(h('li', 'estado-viaje__vacio',
                    'Activa el GPS para actualizar los barrios cercanos en tiempo real.'));
            } else if (!barriosCercanos.length) {
                panelEstado.lista.appendChild(h('li', 'estado-viaje__vacio',
                    'No hay barrios del recorrido a menos de 300 m de tu ubicación.'));
            } else {
                barriosCercanos.forEach(function (item, indice) {
                    var fila = h('li', 'estado-viaje__barrio');
                    var marcador = h('span', 'estado-viaje__punto', String(indice + 1));
                    fila.appendChild(marcador);
                    var detalle = h('span', 'estado-viaje__detalle');
                    detalle.appendChild(h('strong', null, item.barrio.nombre));
                    detalle.appendChild(h('small', null, 'A ' + formatearDistancia(item.distancia) +
                        ' del punto de referencia'));
                    fila.appendChild(detalle);
                    if (item.barrio.coordenadaEstimada) {
                        fila.appendChild(h('span', 'estado-viaje__estimado', 'Aprox.'));
                    }
                    panelEstado.lista.appendChild(fila);
                });
            }
        }

        function crearDialogoTrayecto() {
            var dialogo = h('dialog', 'trip-dialog');
            dialogo.setAttribute('aria-labelledby', 'tripDialogTitle');
            dialogo.addEventListener('click', function (evento) {
                if (evento.target === dialogo) dialogo.close();
            });
            document.body.appendChild(dialogo);
            estado.dialogoTrayecto = dialogo;
        }

        function mostrarDialogoLlegada(detectadaPorGps) {
            if (!privado || !estado.activo || !estado.dialogoTrayecto || estado.resumenConfirmado) return;
            var dialogo = estado.dialogoTrayecto;
            vaciar(dialogo);

            var contenido = h('div', 'trip-dialog__contenido');
            var cabecera = h('div', 'trip-dialog__cabecera');
            var iconoLlegada = h('span', 'trip-dialog__icono');
            iconoLlegada.appendChild(icono(detectadaPorGps ? 'fas fa-location-check' : 'fas fa-flag-checkered'));
            cabecera.appendChild(iconoLlegada);
            var textos = h('div');
            textos.appendChild(h('span', 'trip-dialog__eyebrow', 'BUSTRAKER · TU TRAYECTO'));
            var tituloLlegada = h('h2', null,
                detectadaPorGps ? '¿Llegaste a tu destino?' : '¿Finalizaste el trayecto?');
            tituloLlegada.id = 'tripDialogTitle';
            textos.appendChild(tituloLlegada);
            cabecera.appendChild(textos);
            contenido.appendChild(cabecera);

            var destinoVisible = mayuscula(nombreVisible(estado.destino));
            contenido.appendChild(h('p', 'trip-dialog__intro', detectadaPorGps
                ? 'El GPS indica que estás cerca de ' + destinoVisible + '. La ubicación del barrio es aproximada; confirma para ver el resumen.'
                : 'Confirma que terminaste el recorrido para revisar sus detalles y decidir si quieres guardarlo.'));
            contenido.appendChild(h('p', 'trip-dialog__ruta',
                mayuscula(nombreVisible(estado.origen)) + ' → ' + destinoVisible));

            var acciones = h('div', 'trip-dialog__acciones');
            var confirmar = h('button', 'trip-dialog__accion trip-dialog__accion--principal',
                detectadaPorGps ? 'Sí, llegué. Ver resumen' : 'Sí, finalizar y ver resumen');
            confirmar.type = 'button';
            confirmar.addEventListener('click', function () {
                estado.resumenConfirmado = true;
                actualizarPanelSeguimiento();
                pintarResumenTrayecto();
            });
            var continuar = h('button', 'trip-dialog__accion trip-dialog__accion--secundaria',
                detectadaPorGps ? 'Aún no, continuar' : 'Volver al mapa');
            continuar.type = 'button';
            continuar.addEventListener('click', function () {
                if (detectadaPorGps) estado.llegadaAvisada = true;
                dialogo.close();
            });
            acciones.appendChild(confirmar);
            acciones.appendChild(continuar);
            contenido.appendChild(acciones);
            dialogo.appendChild(contenido);
            dialogo.showModal();
        }

        function pintarResumenTrayecto() {
            var dialogo = estado.dialogoTrayecto;
            var tramo = estado.activo;
            if (!dialogo || !tramo) return;
            vaciar(dialogo);

            var contenido = h('div', 'trip-dialog__contenido trip-dialog__contenido--resumen');
            var cabecera = h('div', 'trip-dialog__cabecera');
            var insignia = h('span', 'trip-dialog__icono trip-dialog__icono--exito');
            insignia.appendChild(icono('fas fa-circle-check'));
            cabecera.appendChild(insignia);
            var titulos = h('div');
            titulos.appendChild(h('span', 'trip-dialog__eyebrow', 'RESUMEN DEL RECORRIDO'));
            var tituloResumen = h('h2', null, '¡Trayecto finalizado!');
            tituloResumen.id = 'tripDialogTitle';
            titulos.appendChild(tituloResumen);
            cabecera.appendChild(titulos);
            contenido.appendChild(cabecera);
            contenido.appendChild(h('p', 'trip-dialog__ruta',
                mayuscula(nombreVisible(estado.origen)) + ' → ' + mayuscula(nombreVisible(estado.destino))));

            var lista = h('dl', 'trip-dialog__datos');
            agregarDatoResumen(lista, 'Rutas', tramo.tramos.map(function (parte) {
                return nombreRutaEnSentido(parte.ruta);
            }).join(' → '));
            agregarDatoResumen(lista, 'Transbordos', String(tramo.transbordos));
            agregarDatoResumen(lista, 'Paradas y puntos', String(estado.items.length));
            if (estado.resumenEstimado) {
                agregarDatoResumen(lista, 'Distancia estimada', estado.resumenEstimado.distanciaKm.toFixed(1) + ' km');
                agregarDatoResumen(lista, 'Tiempo estimado en auto',
                    '~' + estado.resumenEstimado.tiempoMin + ' min · referencia, no tiempo real del bus');
            } else {
                agregarDatoResumen(lista, 'Estimación', 'Distancia y tiempo no disponibles para este trazado.');
            }
            contenido.appendChild(lista);

            var barrios = h('div', 'trip-dialog__barrios');
            barrios.appendChild(h('strong', null, 'Barrios del itinerario'));
            var chips = h('div', 'trip-dialog__chips');
            tramo.barrios.forEach(function (barrio) {
                chips.appendChild(h('span', 'trip-dialog__chip', mayuscula(barrio)));
            });
            barrios.appendChild(chips);
            contenido.appendChild(barrios);
            contenido.appendChild(h('p', 'trip-dialog__pregunta',
                '¿Quieres guardar este resumen en tus trayectos favoritos?'));

            var feedback = h('p', 'trip-dialog__feedback');
            feedback.setAttribute('role', 'status');
            feedback.setAttribute('aria-live', 'polite');
            contenido.appendChild(feedback);
            var acciones = h('div', 'trip-dialog__acciones');
            var guardar = h('button', 'trip-dialog__accion trip-dialog__accion--principal', 'Guardar trayecto favorito');
            guardar.type = 'button';
            guardar.appendChild(icono('fas fa-star'));
            guardar.addEventListener('click', function () {
                guardarTrayectoFavorito(guardar, feedback);
            });
            var cerrar = h('button', 'trip-dialog__accion trip-dialog__accion--secundaria', 'Ahora no');
            cerrar.type = 'button';
            cerrar.addEventListener('click', function () { dialogo.close(); });
            acciones.appendChild(guardar);
            acciones.appendChild(cerrar);
            contenido.appendChild(acciones);
            var enlaceDashboard = h('a', 'trip-dialog__dashboard', 'Ver mis favoritos');
            enlaceDashboard.href = M.url('/dashboard#favoritos-section');
            enlaceDashboard.appendChild(icono('fas fa-arrow-up-right-from-square'));
            enlaceDashboard.hidden = true;
            contenido.appendChild(enlaceDashboard);
            dialogo.appendChild(contenido);
            dialogo.showModal();
        }

        function agregarDatoResumen(lista, etiqueta, valor) {
            lista.appendChild(h('dt', null, etiqueta));
            lista.appendChild(h('dd', null, valor));
        }

        async function guardarTrayectoFavorito(boton, feedback) {
            var tramo = estado.activo;
            if (!tramo || boton.disabled) return;
            boton.disabled = true;
            feedback.textContent = 'Guardando el resumen…';
            feedback.classList.remove('trip-dialog__feedback--error');
            try {
                var token = document.querySelector('meta[name="_csrf"]');
                var header = document.querySelector('meta[name="_csrf_header"]');
                if (!token || !header || !token.content || !header.content) {
                    throw new Error('No se pudo validar la sesión. Recarga la página e inténtalo de nuevo.');
                }
                var headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
                headers[header.content] = token.content;
                var resumen = estado.resumenEstimado;
                var respuesta = await fetch(M.url('/api/favoritos/trayectos'), {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: headers,
                    body: JSON.stringify({
                        origen: mayuscula(nombreVisible(estado.origen)),
                        destino: mayuscula(nombreVisible(estado.destino)),
                        rutas: tramo.tramos.map(function (parte) { return nombreRutaEnSentido(parte.ruta); }),
                        barrios: tramo.barrios.map(mayuscula),
                        distanciaEstimadaKm: resumen ? resumen.distanciaKm : null,
                        tiempoEstimadoAutoMin: resumen ? resumen.tiempoMin : null,
                        paradasCount: estado.items.length
                    })
                });
                if (!respuesta.ok) {
                    var error = await respuesta.json().catch(function () { return {}; });
                    throw new Error(error.message || 'No se pudo guardar el trayecto.');
                }
                var guardado = await respuesta.json();
                if (!guardado || !guardado.id) throw new Error('El servidor no confirmó el trayecto guardado.');
                estado.trayectosFavoritos.unshift(guardado);
                actualizarBarriosFavoritos();
                poblarOrigen();
                poblarDestino();
                actualizarTelemetriaPanel();
                renderizarAccesosRapidos();
                if (feedback) feedback.textContent = 'Trayecto guardado. Sus barrios se priorizarán en tus próximas búsquedas.';
                var enlace = estado.dialogoTrayecto && estado.dialogoTrayecto.open
                    ? estado.dialogoTrayecto.querySelector('.trip-dialog__dashboard')
                    : null;
                if (enlace) enlace.hidden = false;
                boton.classList.add('btn-save-trip-hero--saved');
                boton.replaceChildren(icono('fas fa-circle-check'), document.createTextNode(' Guardado'));
                M.mostrarAviso('El resumen del trayecto ya está en tus favoritos.', 'ok', 6500);
            } catch (error) {
                console.error('Error guardando trayecto favorito:', error);
                feedback.textContent = error.message || 'No se pudo guardar el trayecto. Inténtalo nuevamente.';
                feedback.classList.add('trip-dialog__feedback--error');
                boton.disabled = false;
            }
        }

        /* ===================== URL, PANEL, LEYENDA ===================== */
        function firmaItinerario(itinerario) {
            return JSON.stringify(itinerario.tramos.map(function (tramo) {
                return [
                    String(tramo.ruta.id),
                    tramo.sentido,
                    tramo.indiceInicio,
                    tramo.indiceFin
                ];
            }));
        }

        function actualizarURL() {
            try {
                var p = new URLSearchParams();
                if (estado.origen) p.set('o', nombreVisible(estado.origen));
                if (estado.destino) p.set('d', nombreVisible(estado.destino));
                if (estado.activo) p.set('r', firmaItinerario(estado.activo));
                var texto = p.toString();
                global.history.replaceState(null, '', global.location.pathname + (texto ? '?' + texto : ''));
            } catch (e) { /* entornos sin History API */ }
        }

        function restaurarDesdeURL() {
            var p = new URLSearchParams(global.location.search);
            var o = p.get('o'), d = p.get('d'), r = p.get('r');
            if (!o) return;
            el.origen.value = o;
            alCambiarOrigen();
            if (!estado.origen || !d) return;
            el.destino.value = d;
            alCambiarDestino();
            if (estado.destino) planificar();
            if (estado.destino && r) {
                var tramo = estado.tramos.find(function (itinerario) {
                    if (firmaItinerario(itinerario) === r) return true;
                    var firmaAnterior = JSON.stringify(itinerario.tramos.map(function (parte) {
                        return [
                            String(parte.ruta.id),
                            parte.barriosN[0],
                            parte.barriosN[parte.barriosN.length - 1]
                        ];
                    }));
                    if (firmaAnterior === r) return true;
                    var ids = itinerario.tramos.map(function (parte) { return parte.ruta.id; }).join('-');
                    return ids === r || (itinerario.tramos.length === 1 && String(itinerario.tramos[0].ruta.id) === r);
                });
                if (tramo) seleccionarTramo(tramo);
            }
        }

        async function compartirEnlace() {
            try {
                await navigator.clipboard.writeText(global.location.href);
                M.mostrarAviso('Enlace copiado. Quien lo abra verá esta misma consulta.', 'ok');
            } catch (e) {
                global.prompt('Copia este enlace:', global.location.href);
            }
        }

        function minimizarPanel(forzar) {
            var panel = document.querySelector('.options-panel');
            var minimizado = typeof forzar === 'boolean' ? forzar : !panel.classList.contains('options-panel--min');
            panel.classList.toggle('options-panel--min', minimizado);
            el.btnPanel.setAttribute('aria-expanded', String(!minimizado));
            el.btnPanel.setAttribute('aria-label', minimizado ? 'Mostrar el panel' : 'Minimizar el panel');
            el.btnPanel.replaceChildren(icono(minimizado ? 'fas fa-chevron-up' : 'fas fa-chevron-down'));
        }

        function agregarLeyenda() {
            var Leyenda = L.Control.extend({
                options: { position: 'bottomleft' },
                onAdd: function () {
                    var c = L.DomUtil.create('div', 'mu-leyenda');
                    c.innerHTML =
                        '<strong class="mu-leyenda__titulo">Simbología del mapa</strong>' +
                        '<span><i class="mu-leyenda__a">A</i> Origen</span>' +
                        '<span><i class="mu-leyenda__b">B</i> Destino</span>' +
                        '<span><i class="mu-leyenda__n">1</i> Parada</span>' +
                        '<span><i class="mu-leyenda__t">T</i> Transbordo</span>' +
                        '<span><i class="mu-leyenda__bus"><svg viewBox="0 0 12 12" width="9" height="9" fill="currentColor" aria-hidden="true"><rect x="2" y="2" width="8" height="7" rx="1.5"/></svg></i> Bus aprox.</span>' +
                        '<span><i class="mu-leyenda__dir">▸</i> Sentido</span>' +
                        '<span><i class="mu-leyenda__caminar"></i> Caminata</span>' +
                        '<span><i class="mu-leyenda__u"></i> Tu GPS</span>';
                    L.DomEvent.disableClickPropagation(c);
                    return c;
                }
            });
            new Leyenda().addTo(mapa);
        }
    }

    global.BustrakerTravel = { iniciar: iniciar };
})(window);
