document.addEventListener('DOMContentLoaded', function () {
    const stopFilter = document.getElementById('stopAccessibilityFilter');
    const stopFilterStatus = document.getElementById('stopAccessibilityFilterStatus');

    function filterStops() {
        if (!stopFilter) {
            return;
        }
        const rows = Array.from(document.querySelectorAll('tr[data-accessibility-status]'));
        const visibleRows = rows.filter((row) => {
            const matches = stopFilter.value === 'all'
                || row.dataset.accessibilityStatus === stopFilter.value;
            row.hidden = !matches;
            return matches;
        });
        if (stopFilterStatus) {
            stopFilterStatus.textContent = `${visibleRows.length} de ${rows.length} paradas mostradas.`;
        }
    }

    if (stopFilter) {
        stopFilter.addEventListener('change', filterStops);
        filterStops();
    }

    // Selector visual del corredor en el hero sincronizado con mapa y tablas
    const heroStage = document.getElementById('routeDetailHeroStage');
    const heroButtons = Array.from(document.querySelectorAll('[data-route-dir-focus]'));
    const heroHud = document.getElementById('routeDetailHudLabel');
    const stopBlockIda = document.querySelector('[data-stop-block="ida"]');
    const stopBlockVuelta = document.querySelector('[data-stop-block="vuelta"]');
    const dirLabels = {
        all: 'Recorrido completo · Ida y Vuelta',
        ida: 'Sentido Ida · Paradas salientes',
        vuelta: 'Sentido Vuelta · Retorno al origen'
    };

    function syncStopBlocks(focus) {
        if (!stopBlockIda && !stopBlockVuelta) return;
        if (stopBlockIda) {
            stopBlockIda.classList.toggle('is-dimmed', focus === 'vuelta');
            stopBlockIda.classList.toggle('is-highlighted', focus === 'ida');
        }
        if (stopBlockVuelta) {
            stopBlockVuelta.classList.toggle('is-dimmed', focus === 'ida');
            stopBlockVuelta.classList.toggle('is-highlighted', focus === 'vuelta');
        }
    }

    let applyMapDirection = null;

    function setDirectionFocus(focus, fromMap) {
        if (heroStage) {
            heroStage.setAttribute('data-direction-focus', focus);
        }
        heroButtons.forEach((btn) => {
            const active = btn.dataset.routeDirFocus === focus;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        if (heroHud && dirLabels[focus]) {
            heroHud.textContent = dirLabels[focus];
        }
        syncStopBlocks(focus);
        if (!fromMap && typeof applyMapDirection === 'function') {
            applyMapDirection(focus);
        }
    }

    heroButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            setDirectionFocus(btn.dataset.routeDirFocus || 'all', false);
        });
    });

    // Mapa interactivo Leaflet con paradas reales de la ruta + fallback
    const mapElement = document.getElementById('detalleRutaMap');
    const fallbackElement = document.getElementById('detalleRutaMapFallback');
    const mapMeta = document.getElementById('detalleRutaMapMeta');
    const layerButtons = Array.from(document.querySelectorAll('[data-map-direction]'));
    const recenterButton = document.getElementById('recenterRouteMapBtn');

    if (!mapElement) {
        return;
    }

    const stopRows = Array.from(document.querySelectorAll('tr[data-stop-name]'));
    const stops = stopRows.map((row) => {
        const lat = Number.parseFloat(row.dataset.stopLat);
        const lng = Number.parseFloat(row.dataset.stopLng);
        return {
            row,
            orden: row.dataset.stopOrder || '•',
            nombre: row.dataset.stopName || 'Parada',
            barrio: row.dataset.stopBarrio || 'Cartagena',
            sentido: row.dataset.stopSentido || 'general',
            lat: Number.isFinite(lat) ? lat : null,
            lng: Number.isFinite(lng) ? lng : null
        };
    });

    const stopsWithCoords = stops.filter((s) => s.lat !== null && s.lng !== null);
    const routeId = mapElement.dataset.routeId;
    const contextMeta = document.querySelector('meta[name="app-context-path"]');
    const contextPath = contextMeta ? contextMeta.content.replace(/\/+$/, '') : '';

    function showFallback(reason) {
        mapElement.hidden = true;
        if (fallbackElement) {
            fallbackElement.hidden = false;
        }
        if (mapMeta && reason) {
            mapMeta.textContent = reason;
        }
    }

    if (typeof window.L === 'undefined') {
        showFallback(`${stops.length} paradas registradas en esquema lineal`);
        return;
    }

    const map = window.L.map(mapElement, {
        center: [10.4236, -75.5478],
        zoom: 13,
        scrollWheelZoom: false
    });

    const cartoTiles = window.L.tileLayer(`${contextPath}/api/map/tiles?z={z}&x={x}&y={y}`, {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap &copy; CARTO'
    });
    const osmTiles = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
    });

    let switchedToOsm = false;
    cartoTiles.on('tileerror', () => {
        if (!switchedToOsm) {
            switchedToOsm = true;
            map.removeLayer(cartoTiles);
            osmTiles.addTo(map);
        }
    });
    cartoTiles.addTo(map);

    const groupIda = window.L.layerGroup().addTo(map);
    const groupVuelta = window.L.layerGroup().addTo(map);
    const groupGeneral = window.L.layerGroup().addTo(map);
    const markersByRow = new Map();

    function createPinIcon(label, sentido) {
        const variant = sentido === 'vuelta'
            ? 'dr-leaflet-pin--vuelta'
            : (sentido === 'general' ? 'dr-leaflet-pin--general' : '');
        return window.L.divIcon({
            className: 'dr-leaflet-pin-wrap',
            html: `<span class="dr-leaflet-pin ${variant}">${String(label).replace(/[<>&"]/g, '')}</span>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
            popupAnchor: [0, -14]
        });
    }

    function escapeHtml(text) {
        return String(text || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function addStopsToLayers(list) {
        const idaCoords = [];
        const vueltaCoords = [];
        const generalCoords = [];

        list.forEach((stop) => {
            if (stop.lat === null || stop.lng === null) {
                return;
            }
            const coord = [stop.lat, stop.lng];
            const targetGroup = stop.sentido === 'vuelta'
                ? groupVuelta
                : (stop.sentido === 'ida' ? groupIda : groupGeneral);

            const marker = window.L.marker(coord, { icon: createPinIcon(stop.orden, stop.sentido) })
                .bindPopup(
                    `<div style="font-family:'DM Sans',sans-serif;min-width:160px;">`
                    + `<strong style="color:#082b50;display:block;margin-bottom:4px;">Parada ${escapeHtml(stop.orden)} · ${escapeHtml(stop.nombre)}</strong>`
                    + `<span style="color:#35587c;font-size:12px;">Barrio: ${escapeHtml(stop.barrio)}</span>`
                    + `</div>`
                );
            marker.addTo(targetGroup);
            markersByRow.set(stop.row, marker);

            if (stop.sentido === 'vuelta') {
                vueltaCoords.push(coord);
            } else if (stop.sentido === 'ida') {
                idaCoords.push(coord);
            } else {
                generalCoords.push(coord);
            }
        });

        if (idaCoords.length > 1) {
            window.L.polyline(idaCoords, { color: '#1a73e8', weight: 4.5, opacity: 0.9 }).addTo(groupIda);
        }
        if (vueltaCoords.length > 1) {
            window.L.polyline(vueltaCoords, { color: '#0284c7', weight: 4, opacity: 0.85, dashArray: '8 6' }).addTo(groupVuelta);
        }
        if (generalCoords.length > 1) {
            window.L.polyline(generalCoords, { color: '#0b4f8a', weight: 4.5, opacity: 0.9 }).addTo(groupGeneral);
        }
    }

    function fitVisibleBounds() {
        const allBounds = [];
        [groupIda, groupVuelta, groupGeneral].forEach((grp) => {
            if (map.hasLayer(grp)) {
                grp.eachLayer((layer) => {
                    if (typeof layer.getLatLng === 'function') {
                        allBounds.push(layer.getLatLng());
                    } else if (typeof layer.getLatLngs === 'function') {
                        const latLngs = layer.getLatLngs();
                        latLngs.forEach((pt) => allBounds.push(pt));
                    }
                });
            }
        });
        if (allBounds.length > 0) {
            map.fitBounds(window.L.latLngBounds(allBounds), { padding: [36, 36], maxZoom: 15 });
        }
    }

    if (stopsWithCoords.length > 0) {
        addStopsToLayers(stopsWithCoords);
        fitVisibleBounds();
        if (mapMeta) {
            mapMeta.textContent = `${stopsWithCoords.length} paradas georreferenciadas · haz clic en cualquier parada de la tabla para ubicarla`;
        }
    } else if (routeId) {
        const routeAbort = typeof AbortController === 'function' ? new AbortController() : null;
        const routeTimeout = routeAbort ? window.setTimeout(() => routeAbort.abort(), 10000) : null;
        fetch(`${contextPath}/api/rutas-con-coordenadas`, {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
            signal: routeAbort ? routeAbort.signal : undefined
        })
            .then((res) => (res.ok ? res.json() : []))
            .finally(() => {
                if (routeTimeout) window.clearTimeout(routeTimeout);
            })
            .then((routes) => {
                const match = Array.isArray(routes)
                    ? routes.find((r) => String(r.id) === String(routeId))
                    : null;
                if (!match) {
                    showFallback('Visualización esquemática de paradas en Cartagena');
                    return;
                }
                const coordsMap = match.coordenadasBarrios && typeof match.coordenadasBarrios === 'object'
                    ? match.coordenadasBarrios
                    : {};
                const orderedNames = Array.isArray(match.barriosOrdenados) && match.barriosOrdenados.length > 0
                    ? match.barriosOrdenados
                    : (Array.isArray(match.barrios) && match.barrios.length > 0
                        ? match.barrios
                        : Object.keys(coordsMap));

                const line = [];
                orderedNames.forEach((barrioName) => {
                    const pair = coordsMap[barrioName]
                        || coordsMap[String(barrioName || '').toUpperCase()]
                        || coordsMap[Object.keys(coordsMap).find((k) => k.toLowerCase() === String(barrioName || '').toLowerCase())];
                    if (Array.isArray(pair) && pair.length >= 2) {
                        const lat = Number(pair[0]);
                        const lng = Number(pair[1]);
                        if (Number.isFinite(lat) && Number.isFinite(lng)) {
                            line.push([lat, lng]);
                            window.L.marker([lat, lng], { icon: createPinIcon(line.length, 'ida') })
                                .bindPopup(
                                    `<div style="font-family:'DM Sans',sans-serif;">`
                                    + `<strong style="color:#082b50;">${line.length}. ${escapeHtml(barrioName)}</strong>`
                                    + `</div>`
                                )
                                .addTo(groupIda);
                        }
                    }
                });

                if (line.length > 0) {
                    if (line.length > 1) {
                        window.L.polyline(line, { color: '#1a73e8', weight: 4.5, opacity: 0.88 }).addTo(groupIda);
                    }
                    fitVisibleBounds();
                    if (mapMeta) {
                        mapMeta.textContent = `${line.length} sectores georreferenciados trazados para esta ruta`;
                    }
                } else {
                    showFallback('Mapa esquemático por sectores');
                }
            })
            .catch(() => showFallback('Esquema lineal del recorrido disponible'));
    } else {
        showFallback('Esquema lineal del recorrido');
    }

    applyMapDirection = function (dir) {
        layerButtons.forEach((b) => {
            const active = (b.dataset.mapDirection || 'all') === dir;
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', String(active));
        });

        if (dir === 'all') {
            if (!map.hasLayer(groupIda)) groupIda.addTo(map);
            if (!map.hasLayer(groupVuelta)) groupVuelta.addTo(map);
            if (!map.hasLayer(groupGeneral)) groupGeneral.addTo(map);
        } else if (dir === 'ida') {
            if (!map.hasLayer(groupIda)) groupIda.addTo(map);
            if (map.hasLayer(groupVuelta)) map.removeLayer(groupVuelta);
            if (!map.hasLayer(groupGeneral)) groupGeneral.addTo(map);
        } else if (dir === 'vuelta') {
            if (map.hasLayer(groupIda)) map.removeLayer(groupIda);
            if (!map.hasLayer(groupVuelta)) groupVuelta.addTo(map);
            if (map.hasLayer(groupGeneral)) map.removeLayer(groupGeneral);
        }
        fitVisibleBounds();
    };

    layerButtons.forEach((button) => {
        button.addEventListener('click', () => {
            const dir = button.dataset.mapDirection || 'all';
            applyMapDirection(dir);
            setDirectionFocus(dir, true);
        });
    });

    if (recenterButton) {
        recenterButton.addEventListener('click', fitVisibleBounds);
    }

    // Clic en fila de parada centra el mapa en ese marcador
    stopRows.forEach((row) => {
        if (row.dataset.stopCoord === 'true') {
            row.addEventListener('click', () => {
                const marker = markersByRow.get(row);
                if (marker) {
                    mapElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    map.setView(marker.getLatLng(), 15, { animate: true });
                    marker.openPopup();
                }
            });
        }
    });
});
