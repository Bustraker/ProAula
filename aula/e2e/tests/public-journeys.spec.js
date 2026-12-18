const { test, expect } = require("@playwright/test");

// Mirrors DataSeederService's provisional routes; it is not the verified live catalog.
const provisionalRouteDefinitions = [
  {
    id: "provisional-campestre",
    nombre: "Campestre - El Socorro - Bocagrande / Castillogrande",
    barrios: ["El Rodeo", "El Campestre", "El Socorro", "Blas de Lezo", "Bazurto", "Centro", "Bocagrande", "Castillogrande"]
  },
  {
    id: "provisional-pozon",
    nombre: "El Pozón - Villagrande - Socorro - Centro - Torices",
    barrios: ["El Pozón", "Villagrande", "San Fernando", "El Socorro", "La Plazuela", "Bazurto", "Centro", "Torices"]
  },
  {
    id: "provisional-ruta-37",
    nombre: "Ruta 37 - Simón Bolívar - San Fernando - Socorro - Centro",
    barrios: ["Simón Bolívar", "San Fernando", "El Socorro", "Chambacú", "El Cabrero", "Centro"]
  },
  {
    id: "provisional-ruta-30a",
    nombre: "Ruta 30A - Nuevo Bosque - Calamares - Centro",
    barrios: ["Nuevo Bosque", "Calamares", "Bazurto", "Centro"]
  }
];

function confirmedSegments(routes) {
  return routes
    .filter(route => route.ordenBarriosConfirmado === true && Array.isArray(route.barriosOrdenados))
    .flatMap(route => route.barriosOrdenados.slice(1).map((destino, index) => ({
      routeName: route.nombre,
      origen: route.barriosOrdenados[index],
      destino
    })))
    .filter(segment => segment.origen && segment.destino && segment.origen !== segment.destino);
}

async function verifyRouteSegments(page, routes) {
  const segments = confirmedSegments(routes);
  for (const segment of segments) {
    await page.locator("#origen").fill(segment.origen);
    await expect(page.locator("#destino")).toBeEnabled();
    await page.locator("#destino").fill(segment.destino);
    await page.locator("#btnPlanificar").click();
    await expect(
      page.locator("#rutaDetalle"),
      `${segment.routeName}: ${segment.origen} → ${segment.destino}`
    ).toBeVisible();
    await expect(page.locator("#resumenBusqueda")).toContainText("Recomendada:");
  }
  return segments;
}

function makeProvisionalRouteFixtures() {
  const routes = provisionalRouteDefinitions.map(route => ({
    ...route,
    barriosOrdenados: [...route.barrios],
    ordenBarriosConfirmado: true,
    coordenadasBarrios: Object.fromEntries(route.barrios.map((barrio, index) => [
      barrio,
      [10.39 + index * 0.004, -75.56 + index * 0.004]
    ])),
    coordenadasEstimadas: [...route.barrios],
    paradas: [],
    buses: []
  }));
  const neighborhoods = Array.from(new Set(routes.flatMap(route => route.barrios)))
    .map((nombre, index) => ({
      nombre,
      localidad: "Cartagena",
      latitud: 10.39 + index * 0.002,
      longitud: -75.56 + index * 0.002,
      coordenadaEstimada: true
    }));
  return { routes, neighborhoods };
}

test("selected routes warn about active incidents in public and private trip planners", async ({ page }) => {
  test.setTimeout(90_000);
  const { routes, neighborhoods } = makeProvisionalRouteFixtures();
  const route = routes.find(item => item.id === "provisional-campestre");
  const routeNeighborhoods = neighborhoods.filter(item => route.barrios.includes(item.nombre));
  const activeIncidents = [{
    tipo: "ACCIDENTE",
    estado: "EN_ATENCION",
    fechaReporte: "2026-11-07T08:30:00"
  }];

  await page.route("**/api/barrios/todos", request => request.fulfill({
    contentType: "application/json",
    body: JSON.stringify(routeNeighborhoods)
  }));
  await page.route("**/api/rutas-con-coordenadas", request => request.fulfill({
    contentType: "application/json",
    body: JSON.stringify([route])
  }));
  await page.route("**/api/incidentes/ruta/**", request => request.fulfill({
    contentType: "application/json",
    body: JSON.stringify(activeIncidents)
  }));
  await page.route("https://router.project-osrm.org/**", request => request.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        geometry: {
          type: "LineString",
          coordinates: [[-75.56, 10.39], [-75.55, 10.41], [-75.54, 10.43]]
        },
        distance: 5000,
        duration: 1200
      }]
    })
  }));

  async function verifySelectedRouteWarning(url, isPrivate) {
    const routeData = page.waitForResponse(
      response => response.url().includes("/api/rutas-con-coordenadas") && response.status() === 200
    );
    await page.goto(url);
    await routeData;
    await expect(page.locator("body")).toHaveClass(isPrivate ? /user-travel-page/ : /public-travel-page/);
    await expect(page.locator(".travel-disclosure--weather")).toBeVisible();
    await expect(page.locator("#weatherStatus")).toBeHidden();
    await page.locator(".travel-disclosure--weather > summary").click();
    await expect(page.locator("#weatherStatus")).toBeVisible();
    await page.locator(".travel-disclosure--weather > summary").click();
    await expect(page.locator("#weatherStatus")).toBeHidden();
    await expect(page.locator(".travel-disclosure--neighborhoods")).toBeVisible();
    await expect(page.locator("#inputExplorarBarrio")).toBeHidden();
    await page.locator(".travel-disclosure--neighborhoods > summary").click();
    await expect(page.locator("#inputExplorarBarrio")).toBeVisible();
    await page.locator(".travel-disclosure--neighborhoods > summary").click();
    await expect(page.locator("#inputExplorarBarrio")).toBeHidden();
    await page.locator("#origen").fill("El Campestre");
    await expect(page.locator("#destino")).toBeEnabled();
    await page.locator("#destino").fill("El Socorro");
    await page.locator("#btnPlanificar").click();
    await expect(page.locator("#rutaDetalle")).toBeVisible();
    await expect(page.locator("#rutaDetalle")).toHaveJSProperty("open", false);
    await expect(page.locator(".incidentes-ruta")).toBeVisible();
    await page.locator("#detalleResumen").click();
    await expect(page.locator("#rutaDetalle")).toHaveJSProperty("open", true);
    await expect(page.locator(".resultados__metodologia")).toHaveJSProperty("open", false);
    await page.locator(".resultados__metodologia > summary").click();
    await expect(page.locator(".resultados__riesgo-nota"))
      .toContainText("El tiempo no incluye espera ni tráfico.");
    await page.locator(".resultados__metodologia > summary").click();
    await expect(page.locator(".incidentes-ruta")).toContainText("Accidente reportado");
    await expect(page.locator(".incidentes-ruta")).toContainText("podrían ocasionar demoras");
    await expect(page.locator(".incidentes-ruta")).toContainText("En atención");
    await expect(page.locator(".incidentes-ruta")).not.toContainText("Consultando reportes");

    await page.locator("#origen").fill("El Socorro");
    await expect(page.locator("#rutaDetalle")).toBeHidden();
    await expect(page.locator("#destino")).toBeEnabled();
    await page.locator("#destino").fill("Blas de Lezo");
    await page.locator("#btnPlanificar").click();
    await expect(page.locator("#rutaDetalle")).toBeVisible();
    await expect(page.locator(".incidentes-ruta")).toContainText("Accidente reportado");
    await expect(page.locator(".incidentes-ruta")).toHaveCount(1);
  }

  await verifySelectedRouteWarning("/viajar_public", false);

  const username = `incidentroutes${Date.now().toString(36)}`;
  const password = "safe-password-26";
  await page.goto("/registro-mejorado");
  await page.locator("#nombres").fill("Usuario");
  await page.locator("#apellidos").fill("Rutas");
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

  await verifySelectedRouteWarning("/viajar", true);
});

async function expectMapTiles(page) {
  await expect(page.locator("#map")).toBeVisible();
  await expect.poll(async () => page.locator("#map img.leaflet-tile").evaluateAll(
    tiles => tiles.some(tile => tile.complete && tile.naturalWidth > 0)
  ), { timeout: 20000 }).toBe(true);
}

async function stubOsrmRoute(page) {
  await page.route("https://router.project-osrm.org/**", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        geometry: {
          type: "LineString",
          coordinates: [[-75.56, 10.39], [-75.55, 10.41], [-75.54, 10.43]]
        },
        distance: 5000,
        duration: 1200
      }]
    })
  }));
}

test("every confirmed route segment can be planned in the public planner", async ({ page }) => {
  test.setTimeout(600_000);
  await stubOsrmRoute(page);

  const publicRoutesResponse = page.waitForResponse(
    response => response.url().includes("/api/rutas-con-coordenadas") && response.status() === 200
  );
  await page.goto("/viajar_public");
  const publicRoutes = await (await publicRoutesResponse).json();
  const publicSegments = confirmedSegments(publicRoutes);
  console.info(
    `API pública: ${publicRoutes.length} rutas; ${publicSegments.length} tramos consecutivos confirmados.`
  );
  test.skip(
    publicSegments.length === 0,
    `El entorno validation no expone tramos de rutas verificadas; API devolvió ${publicRoutes.length} rutas.`
  );
  const publicResults = await verifyRouteSegments(page, publicRoutes);
  expect(publicResults).toHaveLength(publicSegments.length);
  console.info(`Planificados ${publicSegments.length} tramos consecutivos en la página pública.`);
});

test("every confirmed route segment can be planned in the authenticated planner", async ({ page }) => {
  test.setTimeout(600_000);
  await stubOsrmRoute(page);
  const publicRoutesResponse = await page.request.get("/api/rutas-con-coordenadas");
  expect(publicRoutesResponse.ok()).toBe(true);
  const publicRoutes = await publicRoutesResponse.json();

  const registrationId = Date.now().toString(36);
  const username = `routes${registrationId}`;
  const password = "safe-password-26";
  await page.goto("/registro-mejorado");
  await page.locator("#nombres").fill("Usuario");
  await page.locator("#apellidos").fill("Rutas");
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

  const privateRoutesResponse = page.waitForResponse(
    response => response.url().includes("/api/rutas-con-coordenadas") && response.status() === 200
  );
  await page.goto("/viajar");
  const privateRoutes = await (await privateRoutesResponse).json();
  expect(privateRoutes.map(route => route.id)).toEqual(publicRoutes.map(route => route.id));
  const privateSegments = confirmedSegments(privateRoutes);
  test.skip(
    privateSegments.length === 0,
    `El entorno validation no expone tramos de rutas verificadas; API devolvió ${privateRoutes.length} rutas.`
  );
  const privateResults = await verifyRouteSegments(page, privateRoutes);
  expect(privateResults).toHaveLength(privateSegments.length);
  console.info(`Planificados ${privateSegments.length} tramos consecutivos en la página autenticada.`);
});

test("all provisional seed route segments can be planned in public and private pages", async ({ page }) => {
  test.setTimeout(90_000);

  const { routes, neighborhoods } = makeProvisionalRouteFixtures();
  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify(neighborhoods)
  }));
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify(routes)
  }));
  await page.route("https://router.project-osrm.org/**", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        geometry: {
          type: "LineString",
          coordinates: [[-75.56, 10.39], [-75.55, 10.41], [-75.54, 10.43]]
        },
        distance: 5000,
        duration: 1200
      }]
    })
  }));

  await page.goto("/viajar_public");
  const publicSegments = await verifyRouteSegments(page, routes);

  const registrationId = Date.now().toString(36);
  const username = `seedroutes${registrationId}`;
  const password = "safe-password-26";
  await page.goto("/registro-mejorado");
  await page.locator("#nombres").fill("Usuario");
  await page.locator("#apellidos").fill("Rutas");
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
  await page.goto("/viajar");
  const privateSegments = await verifyRouteSegments(page, routes);

  expect(publicSegments).toHaveLength(22);
  expect(privateSegments).toHaveLength(22);
  console.info(
    `Probados ${routes.length} fixtures provisionales y ${publicSegments.length} tramos por página.`
  );
});

test("public navigation loads route data and supports trip planning inputs", async ({ page }) => {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 10.4, longitude: -75.5 });

  const barriosResponse = page.waitForResponse(
    response => response.url().includes("/api/barrios/todos") && response.status() === 200
  );
  const rutasResponse = page.waitForResponse(
    response => response.url().includes("/api/rutas-con-coordenadas") && response.status() === 200
  );

  await page.goto("/index_3_public");
  await page.getByRole("link", { name: /Planear mi viaje/i }).click();
  await expect(page).toHaveURL(/\/viajar_public(?:\?.*)?$/);
  await expect(page.getByRole("heading", { name: /Planear viaje/i })).toBeVisible();
  await Promise.all([barriosResponse, rutasResponse]);
  await expectMapTiles(page);

  await expect(page.locator("#locationStatus")).toContainText("Ubicación opcional");

  await page.locator(".mu-estilos__boton").click();
  await expect(page.locator('[data-estilo="Claro"]')).toBeVisible();
  const previewAnimations = await page.locator(".mu-estilos__menu").evaluate(menu => ({
    calles: getComputedStyle(menu.querySelector(".mu-mini-calles__ruta")).animationName,
    oscuro: getComputedStyle(menu.querySelector(".mu-mini-oscuro__estrella-a")).animationName,
    claro: getComputedStyle(menu.querySelector(".mu-mini-claro__rayos")).animationName,
    satelite: getComputedStyle(menu.querySelector(".mu-mini-sat__barrido")).animationName,
    callesEsri: getComputedStyle(menu.querySelector(".mu-mini-osm__ruta")).animationName
  }));
  expect(new Set(Object.values(previewAnimations)).size).toBe(5);
  expect(Object.values(previewAnimations)).not.toContain("none");
  const previewLayers = await page.locator(".mu-estilos__menu").evaluate(menu => ({
    calles: menu.querySelectorAll(".mu-mini-calles__resplandor, .mu-mini-calles__nodo, .mu-mini-calles__vehiculo").length,
    oscuro: menu.querySelectorAll(".mu-mini-oscuro__calles, .mu-mini-oscuro__ruta, .mu-mini-oscuro__baliza").length,
    claro: menu.querySelectorAll(".mu-mini-claro__ruta, .mu-mini-claro__pin, .mu-mini-claro__rayos").length,
    satelite: menu.querySelectorAll(".mu-mini-sat__reticula, .mu-mini-sat__anillo, .mu-mini-sat__objetivo").length,
    callesEsri: menu.querySelectorAll(".mu-mini-osm__poi circle, .mu-mini-osm__halo, .mu-mini-osm__marcador, .mu-mini-osm__parada").length
  }));
  expect(Object.values(previewLayers).every(layerCount => layerCount >= 3)).toBe(true);
  const activePreviewAnimations = await page.locator(".mu-estilos__menu").evaluate(menu =>
    Array.from(menu.querySelectorAll(".mu-estilo__muestra svg")).map(svg =>
      Array.from(svg.querySelectorAll("*")).filter(element => getComputedStyle(element).animationName !== "none").length
    )
  );
  expect(activePreviewAnimations).toHaveLength(5);
  expect(activePreviewAnimations.every(animationCount => animationCount >= 4)).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedMotionAnimations = await page.locator(".mu-estilos__menu").evaluate(menu =>
    Array.from(menu.querySelectorAll(".mu-estilo__muestra *"), element => getComputedStyle(element).animationName)
  );
  expect(reducedMotionAnimations.every(animationName => animationName === "none")).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const clearTilesResponse = page.waitForResponse(
    response => response.url().includes("World_Light_Gray_Base") && response.status() === 200
  );
  await page.locator('[data-estilo="Claro"]').click();
  await clearTilesResponse;
  await expect(page.locator('[data-estilo="Claro"]')).toHaveAttribute("aria-checked", "true");
  await expectMapTiles(page);

  const origenes = page.locator("#listaOrigen option");
  await expect(origenes.first()).toHaveAttribute("value", /.+/);
  const origen = await origenes.first().getAttribute("value");
  await page.locator("#origen").fill(origen);
  await expect(page.locator("#destino")).toBeEnabled();
  const destinos = page.locator("#listaDestino option");
  await expect(destinos.first()).toHaveAttribute("value", /.+/);
  const destino = await destinos.first().getAttribute("value");
  await page.locator("#destino").fill(destino);
  await page.locator("#btnPlanificar").click();
  await expect(page.locator("#resultados")).toContainText("No hay combinación de rutas");

  await page.locator("#btnInvertir").click();
  await expect(page.locator("#origen")).toHaveValue(destino);
  await expect(page.locator("#destino")).toHaveValue(origen);

  await expect(page.locator("#btnSeguirUbicacion")).toBeEnabled();
  await expect(page.locator("#btnSeguirUbicacion")).toHaveAttribute("aria-pressed", "false");
  await page.locator("#btnSeguirUbicacion").focus();
  await page.locator("#btnSeguirUbicacion").press("Enter");
  await expect(page.locator("#btnSeguirUbicacion")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#locationStatus")).toContainText("GPS activo");
  await page.locator("#btnSeguirUbicacion").press("Enter");
  await expect(page.locator("#btnSeguirUbicacion")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#locationStatus")).toContainText("Última ubicación");

  await page.locator("#btnPanel").click();
  await expect(page.locator("#btnPanel")).toHaveAttribute("aria-expanded", "false");
  await page.locator("#btnPanel").click();
  await expect(page.locator("#btnPanel")).toHaveAttribute("aria-expanded", "true");

  await page.locator("#btnLimpiar").click();
  await expect(page.locator("#origen")).toHaveValue("");
  await expect(page.locator("#destino")).toBeDisabled();
  await expect(page.locator("#listaDestino option")).toHaveCount(0);
  await page.locator("details.avanzado summary").click();
  await page.locator("#mostrarParadas").uncheck();
  await expect(page.locator("#mostrarParadas")).not.toBeChecked();
  await page.locator("#mostrarParadas").check();
  await expect(page.locator("#mostrarParadas")).toBeChecked();
});

test("a trip draws its route and clearly labels approximate neighborhood coordinates", async ({ page }) => {
  const route = {
    id: "e2e-map-route",
    nombre: "Ruta de prueba del mapa",
    barrios: ["El Rodeo", "Centro"],
    barriosOrdenados: ["El Rodeo", "Centro"],
    ordenBarriosConfirmado: true,
    coordenadasBarrios: {
      "El Rodeo": [10.39, -75.56],
      Centro: [10.4236, -75.5478]
    },
    coordenadasEstimadas: ["El Rodeo"],
    paradas: [],
    buses: []
  };
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([route])
  }));
  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([
      { nombre: "El Rodeo", latitud: 10.39, longitud: -75.56, coordenadaEstimada: true },
      { nombre: "Centro", latitud: 10.4236, longitud: -75.5478, coordenadaEstimada: false }
    ])
  }));
  await page.route("https://router.project-osrm.org/**", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        geometry: {
          type: "LineString",
          coordinates: [[-75.56, 10.39], [-75.55, 10.405], [-75.5478, 10.4236]]
        },
        distance: 4200,
        duration: 900
      }]
    })
  }));

  const neighborhoodsResponse = page.waitForResponse(
    response => response.url().includes("/api/barrios/todos") && response.status() === 200
  );
  const routesResponse = page.waitForResponse(
    response => response.url().includes("/api/rutas-con-coordenadas") && response.status() === 200
  );
  await page.goto("/viajar_public");
  const [neighborhoods] = await Promise.all([neighborhoodsResponse, routesResponse]);
  const neighborhoodData = await neighborhoods.json();
  expect(neighborhoodData.find(item => item.nombre === "El Rodeo").coordenadaEstimada).toBe(true);

  await page.locator("#origen").fill("El Rodeo");
  await page.locator("#destino").fill("Centro");
  await page.locator("#btnPlanificar").click();

  await expect(page.locator("#rutaDetalle")).toBeVisible();
  await expect(page.getByText(/ubicaciones aproximadas de barrio/i)).toBeVisible();
  await expect(page.locator("#map .leaflet-overlay-pane path.leaflet-interactive")).not.toHaveCount(0);
  await expect(page.locator("#map .mu-tooltip--origen")).toContainText("Aproximada");
  await expect(page.locator("#rutaStats")).toContainText("4.2 km");
});

test("a transfer itinerary lists every registered stop without inventing an unverified walk", async ({ page }) => {
  const barrios = [
    { nombre: "Barrio Origen", latitud: 10.39, longitud: -75.56 },
    { nombre: "Centro", latitud: 10.41, longitud: -75.55 },
    { nombre: "Barrio Destino", latitud: 10.43, longitud: -75.54 }
  ];
  const routes = [
    {
      id: "e2e-transfer-route-a",
      nombre: "Ruta A",
      barrios: ["Barrio Origen", "Centro"],
      barriosOrdenados: ["Barrio Origen", "Centro"],
      ordenBarriosConfirmado: true,
      coordenadasBarrios: {
        "Barrio Origen": [10.39, -75.56],
        Centro: [10.41, -75.55]
      },
      paradas: [
        { nombre: "Terminal del Origen", barrio: "Barrio Origen", orden: 1 },
        { nombre: "Punto sin barrio A", barrio: null, orden: 2 },
        { nombre: "Parada del Centro norte", barrio: "Centro", orden: 3 }
      ],
      buses: []
    },
    {
      id: "e2e-transfer-route-b",
      nombre: "Ruta B",
      barrios: ["Centro", "Barrio Destino"],
      barriosOrdenados: ["Centro", "Barrio Destino"],
      ordenBarriosConfirmado: true,
      coordenadasBarrios: {
        Centro: [10.41, -75.55],
        "Barrio Destino": [10.43, -75.54]
      },
      paradas: [
        { nombre: "Parada del Centro sur", barrio: "Centro", orden: 1 },
        { nombre: "Punto sin barrio B", barrio: null, orden: 2 },
        { nombre: "Terminal del Destino", barrio: "Barrio Destino", orden: 3 }
      ],
      buses: []
    }
  ];
  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify(barrios)
  }));
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify(routes)
  }));
  await page.route("https://router.project-osrm.org/**", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        geometry: {
          type: "LineString",
          coordinates: [[-75.56, 10.39], [-75.55, 10.41], [-75.54, 10.43]]
        },
        distance: 5000,
        duration: 1200
      }]
    })
  }));

  await page.goto("/viajar_public");
  await expect(page.locator("#origen")).toBeEnabled();
  await page.locator("#origen").fill("Barrio Origen");
  await page.locator("#destino").fill("Barrio Destino");
  await page.locator("#btnPlanificar").click();
  await expect(page.locator("#rutaDetalle")).toBeVisible();
  await page.locator("#detalleResumen").click();
  await expect(page.locator("#rutaDetalle")).toHaveAttribute("open", "");
  await page.locator("#tabInfo").click();

  const panel = page.locator("#panelInfo");
  await expect(panel).toContainText("Transbordo · caminar en Centro");
  await expect(panel).toContainText("Aborda en Terminal del Origen");
  await expect(panel).toContainText("Aborda en Parada del Centro sur");
  await expect(panel).toContainText("Parada del Centro norte");
  await expect(panel).toContainText("Parada del Centro sur");
  await expect(panel).toContainText("sin coordenadas");
  await expect(panel).toContainText("No se puede confirmar la caminata");
  await expect(panel).not.toContainText(/en línea recta|\d+\s*m\b/i);
  await expect(panel.locator(".itinerario-paradas")).toHaveCount(2);
  const routeAStops = panel.locator(".itinerario-paradas").nth(0).locator("li");
  await expect(routeAStops).toHaveCount(3);
  await expect(routeAStops.nth(0)).toContainText("Abordaje: Terminal del Origen");
  await expect(routeAStops.nth(1)).toContainText("Punto sin barrio A");
  await expect(routeAStops.nth(2)).toContainText("Bajada: Parada del Centro norte");
  const routeBStops = panel.locator(".itinerario-paradas").nth(1).locator("li");
  await expect(routeBStops).toHaveCount(3);
  await expect(routeBStops.nth(0)).toContainText("Abordaje: Parada del Centro sur");
  await expect(routeBStops.nth(1)).toContainText("Punto sin barrio B");
  await expect(routeBStops.nth(2)).toContainText("Bajada: Terminal del Destino");
});

test("shows the two bus routes and a separate pedestrian path for a transfer", async ({ page }) => {
  const coordinates = {
    "Barrio Origen": [10.39, -75.56],
    "Centro": [10.41, -75.55],
    "Barrio Destino": [10.43, -75.54],
    "Destino cercano": [10.392, -75.558],
    "Plaza": [10.415, -75.555]
  };
  const neighborhoods = Object.entries(coordinates).map(([nombre, [latitud, longitud]]) => ({
    nombre,
    latitud,
    longitud,
    coordenadaEstimada: false
  }));
  const makeRoute = (id, nombre, barrios, paradas = []) => ({
    id,
    nombre,
    barrios: [...barrios],
    barriosOrdenados: [...barrios],
    ordenBarriosConfirmado: true,
    coordenadasBarrios: Object.fromEntries(barrios.map(barrio => [barrio, coordinates[barrio]])),
    paradas,
    buses: []
  });
  const directShort = makeRoute("e2e-direct-short", "Ruta directa corta", ["Barrio Origen", "Barrio Destino"]);
  directShort.coordenadasBarrios["Barrio Destino"] = coordinates["Destino cercano"];
  const routes = [
    makeRoute("e2e-direct-long", "Ruta directa larga", ["Barrio Origen", "Barrio Destino"]),
    directShort,
    makeRoute("e2e-transfer-a", "Ruta hacia Centro", ["Barrio Origen", "Centro"], [
      { nombre: "Parada para bajar", barrio: "Centro", orden: 1, latitud: 10.410, longitud: -75.550 }
    ]),
    makeRoute("e2e-transfer-b", "Ruta desde Centro", ["Centro", "Barrio Destino"], [
      { nombre: "Parada para abordar", barrio: "Centro", orden: 1, latitud: 10.411, longitud: -75.549 }
    ]),
    makeRoute("e2e-transfer-c", "Ruta hacia Plaza", ["Barrio Origen", "Plaza"], [
      { nombre: "Parada para bajar en Plaza", barrio: "Plaza", orden: 1, latitud: 10.415, longitud: -75.555 }
    ]),
    makeRoute("e2e-transfer-d", "Ruta desde Plaza", ["Plaza", "Barrio Destino"], [
      { nombre: "Parada para abordar en Plaza", barrio: "Plaza", orden: 1, latitud: 10.416, longitud: -75.554 }
    ])
  ];

  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify(neighborhoods)
  }));
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify(routes)
  }));
  const requestedBusRoutes = [];
  const requestedWalkingRoutes = [];
  const parseWaypoints = request => decodeURIComponent(
    new URL(request.url()).pathname.split("/").pop()
  ).split(";").map(pair => pair.split(",").map(Number));
  await page.route("https://router.project-osrm.org/**", routeRequest => {
    requestedBusRoutes.push(routeRequest.request().url());
    const coordinates = parseWaypoints(routeRequest.request());
    return routeRequest.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        routes: [{
          geometry: { type: "LineString", coordinates },
          distance: 5000,
          duration: 1200
        }]
      })
    });
  });
  await page.route("https://routing.openstreetmap.de/routed-foot/**", routeRequest => {
    requestedWalkingRoutes.push(routeRequest.request().url());
    const [start, end] = parseWaypoints(routeRequest.request());
    return routeRequest.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        routes: [{
          geometry: {
            type: "LineString",
            coordinates: [
              start,
              [(start[0] + end[0]) / 2 + 0.00015, (start[1] + end[1]) / 2],
              end
            ]
          },
          distance: 340,
          duration: 300
        }]
      })
    });
  });

  const transcaribeRequests = [];
  page.on("request", request => {
    if (/transcaribe/i.test(request.url())) transcaribeRequests.push(request.url());
  });

  await page.goto("/viajar_public");
  await expect(page.locator("#origen")).toBeEnabled();
  await page.locator("#origen").fill("Barrio Origen");
  await page.locator("#destino").fill("Barrio Destino");
  await page.locator("#btnPlanificar").click();

  const options = page.locator("button.tramo");
  await expect(options).toHaveCount(3);
  await expect(options.nth(0).locator(".tramo__rutas")).toContainText("Ruta directa corta");
  await expect(options.nth(1).locator(".tramo__rutas")).toContainText("Ruta directa larga");
  await expect(options.nth(2).locator(".tramo__nombre")).toContainText("transbordo");
  await expect(options.nth(2).locator(".tramo__conexion"))
    .toContainText("Bájate en");
  await expect(options.nth(2).locator(".tramo__conexion"))
    .toContainText("Camina hasta");
  await expect(page.locator("body")).not.toContainText(/transcaribe/i);
  expect(transcaribeRequests).toEqual([]);

  const busRoutesBeforeTransfer = requestedBusRoutes.length;
  await options.nth(2).click();
  await expect.poll(() => requestedBusRoutes.length - busRoutesBeforeTransfer).toBe(2);
  await expect.poll(() => requestedWalkingRoutes.length).toBeGreaterThan(0);
  await expect.poll(() => page.locator("#map .leaflet-overlay-pane path[stroke='#35d1d5']").count())
    .toBeGreaterThan(0);
  await expect.poll(() => page.locator("#map .leaflet-overlay-pane path[stroke='#a78bfa']").count())
    .toBeGreaterThan(0);
  await expect.poll(() => page.locator("#map .leaflet-overlay-pane path[stroke='#ffd166']").count())
    .toBeGreaterThan(0);
  await expect(page.locator("#map .transbordo-mapa-tooltip")).toHaveCount(2);
  await page.locator("#detalleResumen").click();
  await page.locator("#tabInfo").click();
  await expect(page.locator("#panelInfo .itinerario-paso--caminar"))
    .toContainText("ruta peatonal estimada");

  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(() => options.nth(2).evaluate(element =>
    element.scrollWidth <= element.clientWidth
  )).toBe(true);
  await expect.poll(() => page.locator("#rutaDetalle").evaluate(element =>
    element.scrollWidth <= element.clientWidth
  )).toBe(true);
});

test("private transfer simulation switches between bus, walking, and the next bus", async ({ page }) => {
  test.setTimeout(60_000);
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  const neighborhoods = [
    { nombre: "Barrio Origen", latitud: 10.39, longitud: -75.56 },
    { nombre: "Centro", latitud: 10.41, longitud: -75.55 },
    { nombre: "Barrio Destino", latitud: 10.43, longitud: -75.54 }
  ];
  const routes = [
    {
      id: "e2e-sim-route-direct",
      nombre: "Ruta directa",
      barrios: ["Barrio Origen", "Barrio Destino"],
      barriosOrdenados: ["Barrio Origen", "Barrio Destino"],
      ordenBarriosConfirmado: true,
      coordenadasBarrios: {
        "Barrio Origen": [10.39, -75.56],
        "Barrio Destino": [10.43, -75.54]
      },
      paradas: [
        { nombre: "Parada directa de origen", barrio: "Barrio Origen", orden: 1, latitud: 10.39, longitud: -75.56 },
        { nombre: "Parada directa de destino", barrio: "Barrio Destino", orden: 2, latitud: 10.43, longitud: -75.54 }
      ],
      buses: []
    },
    {
      id: "e2e-sim-route-a",
      nombre: "Ruta hacia Centro",
      barrios: ["Barrio Origen", "Centro"],
      barriosOrdenados: ["Barrio Origen", "Centro"],
      ordenBarriosConfirmado: true,
      coordenadasBarrios: {
        "Barrio Origen": [10.39, -75.56],
        Centro: [10.41, -75.55]
      },
      paradas: [
        { nombre: "Parada de origen", barrio: "Barrio Origen", orden: 1, latitud: 10.39, longitud: -75.56 },
        { nombre: "Parada para bajar", barrio: "Centro", orden: 2, latitud: 10.41, longitud: -75.55 }
      ],
      buses: []
    },
    {
      id: "e2e-sim-route-b",
      nombre: "Ruta desde Centro",
      barrios: ["Centro", "Barrio Destino"],
      barriosOrdenados: ["Centro", "Barrio Destino"],
      ordenBarriosConfirmado: true,
      coordenadasBarrios: {
        Centro: [10.41, -75.55],
        "Barrio Destino": [10.43, -75.54]
      },
      paradas: [
        { nombre: "Parada para abordar", barrio: "Centro", orden: 1, latitud: 10.411, longitud: -75.549 },
        { nombre: "Parada de destino", barrio: "Barrio Destino", orden: 2, latitud: 10.43, longitud: -75.54 }
      ],
      buses: []
    }
  ];
  const parseWaypoints = request => decodeURIComponent(
    new URL(request.url()).pathname.split("/").pop()
  ).split(";").map(pair => pair.split(",").map(Number));
  const routeGeometry = (request, count, bend = 0) => {
    const [start, end] = parseWaypoints(request);
    return Array.from({ length: count }, (_, index) => {
      const progress = index / (count - 1);
      return [
        start[0] + (end[0] - start[0]) * progress,
        start[1] + (end[1] - start[1]) * progress + Math.sin(progress * Math.PI) * bend
      ];
    });
  };
  let releaseBusRoutes;
  const busRoutesGate = new Promise(resolve => { releaseBusRoutes = resolve; });
  let busRouteRequests = 0;
  await page.route("**/api/barrios/todos", request => request.fulfill({
    contentType: "application/json",
    body: JSON.stringify(neighborhoods)
  }));
  await page.route("**/api/rutas-con-coordenadas", request => request.fulfill({
    contentType: "application/json",
    body: JSON.stringify(routes)
  }));
  await page.route("https://router.project-osrm.org/**", async routeRequest => {
    busRouteRequests += 1;
    if (busRouteRequests === 2) await busRoutesGate;
    await routeRequest.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
      routes: [{
        geometry: { type: "LineString", coordinates: routeGeometry(routeRequest.request(), 7) },
        distance: 3000,
        duration: 900
      }]
      })
    });
  });
  await page.route("https://routing.openstreetmap.de/routed-foot/**", request => request.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        geometry: { type: "LineString", coordinates: routeGeometry(request.request(), 9, 0.001) },
        distance: 320,
        duration: 240
      }]
    })
  }));

  const registrationId = Date.now().toString(36);
  const username = `simroutes${registrationId}`;
  const password = "safe-password-26";
  await page.goto("/registro-mejorado");
  await page.locator("#nombres").fill("Usuario");
  await page.locator("#apellidos").fill("Transbordo");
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

  await page.goto("/viajar");
  await expect(page.locator("#origen")).toBeEnabled();
  await page.locator("#origen").fill("Barrio Origen");
  await page.locator("#destino").fill("Barrio Destino");
  await page.locator("#btnPlanificar").click();
  const transferOption = page.locator("button.tramo").filter({ hasText: "transbordo" }).first();
  await expect(transferOption).toBeVisible();
  await transferOption.click();
  await page.locator("#detalleResumen").click();
  await page.locator("#tabInfo").click();
  const simTrigger = page.locator("#simuladorTrigger");
  await expect(simTrigger).toBeVisible();
  await expect(simTrigger).toBeDisabled();
  releaseBusRoutes();
  await expect(simTrigger).toBeEnabled();
  await expect(page.locator("#panelInfo .itinerario-paso--caminar"))
    .toContainText("ruta peatonal estimada");

  await simTrigger.click();
  await expect(page.locator("#map .bp-bus-simulado i")).toHaveClass(/fa-bus/);
  await expect.poll(
    () => page.locator("#simPorcentaje").evaluate(element =>
      Number.parseInt(element.textContent, 10)),
    { timeout: 3000 }
  ).toBeGreaterThan(0);
  await expect(page.locator("#simProximaNombre")).toHaveText("Parada para bajar");
  await page.locator("#simBtnPausa").click();
  await expect(page.locator("#simBtnPausa")).toContainText("Reanudar");
  const pausedMarkerPosition = await page.locator("#map .bp-bus-simulado")
    .evaluate(element => element.closest(".leaflet-marker-icon").style.transform);
  await page.waitForTimeout(500);
  expect(await page.locator("#map .bp-bus-simulado")
    .evaluate(element => element.closest(".leaflet-marker-icon").style.transform))
    .toBe(pausedMarkerPosition);
  await page.locator("#simBtnPausa").click();
  await expect(page.locator("#simBtnPausa")).toContainText("Pausar");
  await page.locator('.simulador-hud__speed-btn[data-factor="2"]').click();
  await expect(page.locator("#simVelocidad")).toHaveText("×2");
  await expect.poll(
    () => page.locator("#map .bp-bus-simulado--caminar").count(),
    { timeout: 12_000 }
  ).toBe(1);
  await expect(page.locator("#simModo")).toContainText("Caminando hacia Parada para abordar");
  await expect.poll(
    () => page.locator("#simPorcentaje").evaluate(element =>
      Number.parseInt(element.textContent, 10))
  ).toBeGreaterThan(40);
  await expect.poll(
    () => page.locator("#simModo").textContent(),
    { timeout: 12_000 }
  ).toContain("Bus · Ruta desde Centro");
  await expect(page.locator("#map .bp-bus-simulado i")).toHaveClass(/fa-bus/);
  await expect(page.locator("#simuladorHUD .simulador-fin")).toBeVisible({ timeout: 8000 });

  await simTrigger.click();
  await expect(page.locator("#map .bp-bus-simulado i")).toHaveClass(/fa-bus/);
  await expect(page.locator("#simuladorHUD")).toHaveCount(1);
  await page.locator("#simBtnPausa").click();
  await expect(page.locator("#simBtnPausa")).toContainText("Reanudar");
  await page.waitForTimeout(3200);
  await expect(page.locator("#map .bp-bus-simulado")).toHaveCount(1);
  await page.locator("#simuladorHUD .simulador-hud__ctrl")
    .filter({ hasText: "Detener" })
    .click();
  await expect(page.locator("#simuladorHUD")).toHaveCount(0);
  await expect(page.locator("#map .bp-bus-simulado")).toHaveCount(0);

  const directOption = page.locator("button.tramo").filter({ hasText: "Ruta directa" }).first();
  await directOption.click();
  await expect(simTrigger).toBeEnabled();
  await page.locator("#detalleResumen").click();
  await page.locator("#tabInfo").click();
  await expect(page.locator("#panelInfo .itinerario-paso--caminar")).toHaveCount(0);
  await simTrigger.click();
  await expect(page.locator("#simModo")).toContainText("Bus · Ruta directa");
  await expect(page.locator("#map .bp-bus-simulado--caminar")).toHaveCount(0);
  await page.locator("#simuladorHUD .simulador-hud__ctrl")
    .filter({ hasText: "Detener" })
    .click();
  await expect(page.locator("#simuladorHUD")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("GPS is optional and detects route-like movement after the user enables it", async ({ page }) => {
  await page.addInitScript(() => {
    const listeners = new Map();
    let nextListener = 1;
    let current = {
      coords: { latitude: 10.39, longitude: -75.56, accuracy: 5 },
      timestamp: Date.now()
    };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition(success) {
          const id = nextListener++;
          listeners.set(id, success);
          success(current);
          return id;
        },
        clearWatch(id) {
          listeners.delete(id);
        }
      }
    });
    window.setBustrakerGps = (latitude, longitude, timestamp) => {
      current = {
        coords: { latitude, longitude, accuracy: 5 },
        timestamp
      };
      listeners.forEach(success => success(current));
    };
  });
  const neighborhoods = [
    { nombre: "Barrio Origen", latitud: 10.39, longitud: -75.56 },
    { nombre: "Centro", latitud: 10.4, longitud: -75.55 },
    { nombre: "Barrio Destino", latitud: 10.41, longitud: -75.54 }
  ];
  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify(neighborhoods)
  }));
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([{
      id: "e2e-live-route",
      nombre: "Ruta en vivo",
      barrios: ["Barrio Origen", "Centro", "Barrio Destino"],
      barriosOrdenados: ["Barrio Origen", "Centro", "Barrio Destino"],
      ordenBarriosConfirmado: true,
      coordenadasBarrios: {
        "Barrio Origen": [10.39, -75.56],
        Centro: [10.4, -75.55],
        "Barrio Destino": [10.41, -75.54]
      },
      paradas: [],
      buses: []
    }])
  }));
  await page.route("https://router.project-osrm.org/**", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        geometry: {
          type: "LineString",
          coordinates: [[-75.56, 10.39], [-75.55, 10.4], [-75.54, 10.41]]
        },
        distance: 3000,
        duration: 900
      }]
    })
  }));

  await page.goto("/viajar_public");
  await expect(page.locator("#btnSeguirUbicacion")).toHaveAttribute("aria-pressed", "false");
  await page.locator("#btnSeguirUbicacion").click();
  await expect(page.locator("#btnSeguirUbicacion")).toHaveAttribute("aria-pressed", "true");
  await page.locator("#origen").fill("Barrio Origen");
  await page.locator("#destino").fill("Barrio Destino");
  await page.locator("#btnPlanificar").click();
  await expect(page.locator("#rutaDetalle")).toBeVisible();
  await expect(page.locator("#rutaStats")).toContainText("3.0 km");

  const statusButton = page.locator(".estado-viaje__boton");
  const statusPanel = page.locator("#panelEstadoViaje");
  await expect(statusPanel).toBeVisible();
  await expect(statusButton).toHaveAttribute("aria-expanded", "true");
  await expect(statusPanel).toContainText("Barrio Origen");
  await expect(statusPanel).not.toContainText("Barrio Destino");

  const baseTime = Date.now();
  for (let step = 1; step <= 3; step++) {
    await page.evaluate(({ step, baseTime }) => {
      window.setBustrakerGps(
        10.39 + step * 0.00015,
        -75.56 + step * 0.00015,
        baseTime + step * 3000
      );
    }, { step, baseTime });
  }
  await expect(statusPanel).toContainText("Posible desplazamiento coincidente con el recorrido");
  await expect(statusButton).toHaveAttribute("aria-expanded", "true");
  await expect(statusPanel).toContainText("La coincidencia con la ruta es aproximada");
});

test("GPS uses cadastral neighborhood boundaries when detecting the trip origin", async ({ page }) => {
  await page.addInitScript(() => {
    const position = {
      coords: { latitude: 10.4, longitude: -75.503, accuracy: 5 },
      timestamp: Date.now()
    };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition(success) {
          window.setTimeout(() => success(position), 0);
          return 1;
        },
        clearWatch() {}
      }
    });
  });
  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([
      { nombre: "nuevo bosque", latitud: 10.391351, longitud: -75.507797 }
    ])
  }));
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([])
  }));
  const cartographyResponse = page.waitForResponse(response =>
    response.url().includes("/data/cartografia/barrios-cartografia.geojson")
      && response.status() === 200
  );
  await page.goto("/viajar_public?o=nuevo+bosque");
  await expect(page.locator("#origen")).toHaveValue("NUEVO BOSQUE");

  await page.locator("#btnSeguirUbicacion").click();
  await cartographyResponse;

  await expect(page.locator("#locationStatus")).toContainText("ZARAGOCILLA");
  await expect(page.locator("#origen")).toHaveValue("ZARAGOCILLA");
  expect(await page.locator("#listaOrigen option").evaluateAll(options =>
    options.some(option => option.value === "ZARAGOCILLA")
  )).toBe(true);
});

test("GPS does not infer a neighborhood from the nearest center outside cadastral polygons", async ({ page }) => {
  await page.addInitScript(() => {
    const position = {
      coords: { latitude: 10.383, longitude: -75.51325, accuracy: 5 },
      timestamp: Date.now()
    };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition(success) {
          window.setTimeout(() => success(position), 0);
          return 1;
        },
        clearWatch() {}
      }
    });
  });
  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([
      { nombre: "NUEVO BOSQUE", latitud: 10.391351, longitud: -75.507797 }
    ])
  }));
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([])
  }));
  const cartographyResponse = page.waitForResponse(response =>
    response.url().includes("/data/cartografia/barrios-cartografia.geojson")
      && response.status() === 200
  );
  await page.goto("/viajar_public?o=ZARAGOCILLA");
  await expect(page.locator("#origen")).toHaveValue("ZARAGOCILLA");

  await page.locator("#btnSeguirUbicacion").click();
  await cartographyResponse;

  await expect(page.locator("#locationStatus")).toContainText("Barrio no confirmado");
  await expect(page.locator("#origen")).toHaveValue("ZARAGOCILLA");
});

test("GPS does not confirm a neighborhood when its accuracy overlaps a cadastral boundary", async ({ page }) => {
  await page.addInitScript(() => {
    const position = {
      coords: { latitude: 10.4001, longitude: -75.5, accuracy: 50 },
      timestamp: Date.now()
    };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition(success) {
          window.setTimeout(() => success(position), 0);
          return 1;
        },
        clearWatch() {}
      }
    });
  });
  await page.route("**/api/barrios/todos", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([
      { nombre: "NUEVO BOSQUE", latitud: 10.391351, longitud: -75.507797 }
    ])
  }));
  await page.route("**/api/rutas-con-coordenadas", routeRequest => routeRequest.fulfill({
    contentType: "application/json",
    body: JSON.stringify([])
  }));
  const cartographyResponse = page.waitForResponse(response =>
    response.url().includes("/data/cartografia/barrios-cartografia.geojson")
      && response.status() === 200
  );
  await page.goto("/viajar_public?o=nuevo+bosque");
  await expect(page.locator("#origen")).toHaveValue("NUEVO BOSQUE");

  await page.locator("#btnSeguirUbicacion").click();
  await cartographyResponse;

  await expect(page.locator("#locationStatus")).toContainText("Barrio no confirmado");
  await expect(page.locator("#origen")).toHaveValue("NUEVO BOSQUE");
});

test("public home keeps bus consultation private", async ({ page }) => {
  await page.goto("/index_3_public");
  await expect(page.getByRole("heading", { name: /Cartagena, más cerca/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Consultar buses/i })).toHaveCount(0);
  await page.goto("/consultas");
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado(?:\?.*)?$/);
});

test("public contact form submits and displays its confirmation", async ({ page }) => {
  await page.goto("/index_3_public");
  await page.locator("#contacto-nombre").fill("Ana");
  await page.locator("#contacto-apellido").fill("Prueba");
  await page.locator("#contacto-email").fill("ana.e2e@example.test");
  await page.locator("#contacto-telefono").fill("3005550101");
  await page.locator("#contacto-mensaje").fill("Consulta enviada desde la prueba E2E");
  await page.locator(".contact-form button[type=submit]").click();

  await expect(page.getByText(/Gracias por tu consulta/i)).toBeVisible();
});

test("account registration, login, protected page and logout work in the browser", async ({ page }) => {
  test.setTimeout(90_000);
  const registrationId = Date.now().toString(36);
  const username = `browser${registrationId}`;
  const email = `${username}@example.test`;
  await page.goto("/registro-mejorado");
  const termsPagePromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Términos y Condiciones" }).click();
  const termsPage = await termsPagePromise;
  await expect(termsPage).toHaveTitle(/Términos y Condiciones/i);
  await termsPage.close();
  const privacyPagePromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Política de Privacidad" }).click();
  const privacyPage = await privacyPagePromise;
  await expect(privacyPage).toHaveTitle(/Política de Privacidad/i);
  await privacyPage.close();

  await page.locator("#password").fill("safe-password-26");
  await page.locator('[data-password-toggle][aria-controls="password"]').click();
  await expect(page.locator("#password")).toHaveAttribute("type", "text");
  await page.locator('[data-password-toggle][aria-controls="password"]').click();
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
  await page.locator("#passwordConfirm").fill("safe-password-26");
  await page.locator('[data-password-toggle][aria-controls="passwordConfirm"]').click();
  await expect(page.locator("#passwordConfirm")).toHaveAttribute("type", "text");
  await expect(page.locator("#role")).toHaveCount(0);
  await expect(page.locator("#adminCodeGroup")).toHaveCount(0);

  await page.locator("#nombres").fill("Usuario");
  await page.locator("#apellidos").fill("Prueba");
  await page.locator("#username").fill(username);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("safe-password-26");
  await page.locator("#passwordConfirm").fill("safe-password-26");
  await page.locator("#terminos").check();
  await page.locator("#mayorEdad").check();
  await page.locator("#registroForm button[type=submit]").click();

  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado\?registrado=true$/, { timeout: 20_000 });
  await page.locator("#username").fill(username);
  await page.locator("#password").fill("safe-password-26");
  await page.locator("#loginForm button[type=submit]").click();

  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /Hola, Usuario/i })).toBeVisible();
  const privateNeighborhoods = page.waitForResponse(
    response => response.url().includes("/api/barrios/todos") && response.status() === 200
  );
  const privateRoutes = page.waitForResponse(
    response => response.url().includes("/api/rutas-con-coordenadas") && response.status() === 200
  );
  await page.goto("/viajar");
  await expect(page.getByRole("heading", { name: /Planear viaje/i })).toBeVisible();
  await Promise.all([privateNeighborhoods, privateRoutes]);
  await expectMapTiles(page);

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: /Hola, Usuario/i })).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.locator('form[action="/logout"] button[type="submit"]').click();
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado\?logout=true$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado/);
});
