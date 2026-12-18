const { test, expect } = require("@playwright/test");

async function mockBaseMapAssets(page) {
  await page.route("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js", async route => {
    const response = await route.fetch();
    await route.fulfill({ response });
  });
}

async function mockCatalogAndOsrm(page, { includePmrBus = true } = {}) {
  const neighborhoods = [
    { nombre: "Barrio Origen", latitud: 10.39, longitud: -75.56 },
    { nombre: "CENTRO", latitud: 10.423, longitud: -75.551 },
    { nombre: "Barrio Destino", latitud: 10.43, longitud: -75.54 }
  ];
  const routes = [
    {
      id: "e2e-upgrade-route-1",
      nombre: "Ruta Bahia Express",
      accesibleMovilidadReducida: true,
      observacionesAccesibilidad: "Piso bajo en abordaje principal",
      barrios: ["Barrio Origen", "CENTRO", "Barrio Destino"],
      barriosOrdenados: ["Barrio Origen", "CENTRO", "Barrio Destino"],
      ordenBarriosConfirmado: true,
      coordenadasBarrios: {
        "Barrio Origen": [10.39, -75.56],
        CENTRO: [10.423, -75.551],
        "Barrio Destino": [10.43, -75.54]
      },
      paradas: [
        {
          id: 101,
          nombre: "Parada Inicial",
          barrio: "Barrio Origen",
          orden: 1,
          latitud: 10.39,
          longitud: -75.56,
          accesibleMovilidadReducida: true
        },
        {
          id: 102,
          nombre: "Parada Centro",
          barrio: "CENTRO",
          orden: 2,
          latitud: 10.423,
          longitud: -75.551,
          accesibleMovilidadReducida: false
        },
        {
          id: 103,
          nombre: "Parada Final",
          barrio: "Barrio Destino",
          orden: 3,
          latitud: 10.43,
          longitud: -75.54,
          accesibleMovilidadReducida: true
        }
      ],
      buses: includePmrBus
        ? [
            { id: 1, placa: "PMR-101", modelo: "Marcopolo 2024", color: "Azul", accesibleMovilidadReducida: true, conductor: "Carlos Perez" },
            { id: 2, placa: "STD-202", modelo: "Urbano Clasico", color: "Verde", accesibleMovilidadReducida: false, conductor: "Luisa Gomez" }
          ]
        : [
            { id: 1, placa: "PMR-101", modelo: "Marcopolo 2024", color: "Azul", accesibleMovilidadReducida: true },
            { id: 2, placa: "STD-202", modelo: "Urbano Clasico", color: "Verde", accesibleMovilidadReducida: false }
          ]
    }
  ];

  await page.route("**/api/barrios/todos", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify(neighborhoods)
  }));
  await page.route("**/api/rutas-con-coordenadas", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify(routes)
  }));
  await page.route("**/api/incidentes/ruta/**", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify([])
  }));
  await page.route("**/api/llegadas/**", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ estado: "SIN_REPORTES", mensaje: "Sin reportes recientes.", llegadas: [] })
  }));
  await page.route("https://router.project-osrm.org/**", route => {
    const coordsText = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop());
    const pairs = coordsText.split(";").map(p => p.split(",").map(Number));
    const start = pairs[0];
    const end = pairs[pairs.length - 1];
    const coords = Array.from({ length: 12 }, (_, idx) => {
      const f = idx / 11;
      return [start[0] + (end[0] - start[0]) * f, start[1] + (end[1] - start[1]) * f];
    });
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        routes: [{
          geometry: { type: "LineString", coordinates: coords },
          distance: 4800,
          duration: 720
        }]
      })
    });
  });
}

test("public travel page renders telemetry, formula breakdown, vector chevrons, cadastral centroid and zero raw emojis", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", err => pageErrors.push(err.message));

  await mockBaseMapAssets(page);
  await mockCatalogAndOsrm(page, { includePmrBus: false });
  await page.goto("/viajar_public");

  await expect(page.locator("#publicCatalogTelemetry")).toBeVisible();
  await expect(page.locator("#pubTelemetryRutas")).toHaveText("1");
  await expect(page.locator("#origen")).toBeEnabled();

  await page.locator("#origen").fill("Barrio Origen");
  await page.locator("#destino").fill("Barrio Destino");
  await page.locator("#btnPlanificar").click();

  await expect(page.locator(".resultados__metodologia")).toBeVisible();
  await page.locator(".resultados__metodologia summary").click();
  await expect(page.locator(".resultados__formula-code")).toContainText("Puntaje = Km base");
  await expect(page.locator(".tramo__riesgo")).toHaveCount(0);
  await expect(page.locator("#btnAudioAccesible")).toHaveCount(0);

  await page.locator("#detalleResumen").click();
  await expect(page.locator(".det-formula-bar")).toContainText("Bus: 4.8 km");
  await expect(page.locator(".det-formula-bar")).toContainText("Ruta accesible PMR");

  await expect.poll(() => page.locator("#map .bp-route-chevron").count()).toBeGreaterThan(0);

  await page.locator("#tabBuses").click();
  await expect(page.locator("#panelBuses .bus-card__amen--ok")).toContainText("Accesible PMR");
  await expect(page.locator("#panelBuses")).not.toContainText("Wi-Fi");

  await page.locator("#tabInfo").click();
  await expect(page.locator("#panelInfo .itinerario-parada__tag--sube")).toHaveCount(1);
  await expect(page.locator("#panelInfo .itinerario-parada__tag--baja")).toHaveCount(1);
  const infoText = await page.locator("#panelInfo").textContent();
  expect(infoText).not.toMatch(/[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/u);

  // Verify interactive neighborhood chip highlights cadastral polygon + centroid badge
  await page.locator("#panelInfo .info-barrio-chip--btn", { hasText: /CENTRO/i }).click();
  await expect(page.locator("#fichaBarrioCatastral")).toBeVisible();
  await expect(page.locator("#map .bp-barrio-centroid")).toContainText("CENTRO");
  expect(pageErrors).toEqual([]);
});

test("private travel workspace unlocks quick-favorites dock, hero save, honest PMR badges and smooth 60fps simulator", async ({ page }) => {
  test.setTimeout(60_000);
  const pageErrors = [];
  page.on("pageerror", err => pageErrors.push(err.message));

  const regId = Date.now().toString(36);
  const username = `privup${regId}`;
  const password = "safe-password-26";
  await page.goto("/registro-mejorado");
  await page.locator("#nombres").fill("Viajero");
  await page.locator("#apellidos").fill("Privado");
  await page.locator("#username").fill(username);
  await page.locator("#email").fill(`${username}@example.test`);
  await page.locator("#password").fill(password);
  await page.locator("#passwordConfirm").fill(password);
  await page.locator("#terminos").check();
  await page.locator("#mayorEdad").check();
  await page.locator("#registroForm button[type=submit]").click();
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado\?registrado=true$/, { timeout: 20_000 });
  await page.locator("#username").fill(username);
  await page.locator("#password").fill(password);
  await page.locator("#loginForm button[type=submit]").click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });

  await mockBaseMapAssets(page);
  await mockCatalogAndOsrm(page, { includePmrBus: true });

  const savedTrips = [{
    id: 501,
    origen: "Barrio Origen",
    destino: "Barrio Destino",
    rutas: ["Ruta Bahia Express · Ida"],
    barrios: ["Barrio Origen", "CENTRO", "Barrio Destino"]
  }];
  await page.route("**/api/favoritos", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify([])
  }));
  await page.route("**/api/favoritos/trayectos", async route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      const created = { id: 502, ...body };
      savedTrips.unshift(created);
      return route.fulfill({ contentType: "application/json", status: 201, body: JSON.stringify(created) });
    }
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(savedTrips) });
  });
  await page.route("**/api/modelos/retrasos/riesgo", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      probabilidadRetraso: 0.24,
      riesgo: "BAJO",
      umbral: 0.55,
      origenDatos: "HISTORICO_REAL"
    })
  }));

  await page.goto("/viajar");
  await expect(page.locator(".travel-tier-badge--private")).toContainText("Suite Privada");
  await expect(page.locator("#privTelemetryRutas")).toHaveText("1");
  await expect(page.locator("#privTelemetryFavoritos")).toHaveText("1");

  const quickTripChip = page.locator("#panelFavoritosRapidos .quick-fav-chip--trip").first();
  await expect(quickTripChip).toContainText("Barrio Origen → Barrio Destino");
  await quickTripChip.click();

  await expect(page.locator("button.tramo .tramo__dato--score")).toContainText("Índice");
  await expect(page.locator("button.tramo .tramo__dato--pmr")).toContainText("PMR");
  await expect(page.locator("button.tramo .tramo__riesgo")).toContainText("Bajo · 24%");

  await page.locator("#detalleResumen").click();
  await expect(page.locator(".incidentes-ruta__reportar")).toHaveAttribute("href", /\/incidentes\/nuevo/);

  await page.locator("#btnGuardarTrayectoHero").click();
  await expect(page.locator("#btnGuardarTrayectoHero")).toContainText("Guardado");
  await expect(page.locator("#privTelemetryFavoritos")).toHaveText("2");

  await page.locator("#tabBuses").click();
  await expect(page.locator("#panelBuses .bus-card")).toHaveCount(2);
  await expect(page.locator("#panelBuses .bus-card").first()).toContainText("Accesible PMR");
  await expect(page.locator("#panelBuses .bus-card").nth(1)).toContainText("Sin rampa PMR reportada");
  await expect(page.locator("#panelBuses")).not.toContainText("Wi-Fi");

  await expect(page.locator("#simuladorTrigger")).toBeEnabled();
  await page.locator("#simuladorTrigger").click();
  await expect(page.locator("#simHeadingArrow")).toBeVisible();
  await expect(page.locator("#simBtnSeguir")).toHaveAttribute("aria-pressed", "false");
  await page.locator("#simBtnSeguir").click();
  await expect(page.locator("#simBtnSeguir")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#simBtnSeguir")).toContainText("Siguiendo");

  await page.locator('.simulador-hud__speed-btn[data-factor="5"]').click();
  await expect(page.locator("#simuladorHUD .simulador-fin")).toBeVisible({ timeout: 8000 });
  await expect(page.locator("#simuladorHUD")).toContainText("Repetir recorrido");
  expect(pageErrors).toEqual([]);
});
