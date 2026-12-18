const { test, expect } = require("@playwright/test");

test("public route planner does not request or display delay predictions", async ({ page }) => {
  const neighborhoods = [
    { nombre: "Barrio A", latitud: 10.4, longitud: -75.5 },
    { nombre: "Barrio B", latitud: 10.41, longitud: -75.49 }
  ];
  const routes = [{
    id: 101,
    nombre: "Ruta demostrativa",
    estado: "ACTIVA",
    barriosOrdenados: neighborhoods.map(barrio => barrio.nombre),
    ordenBarriosConfirmado: true,
    paradas: [],
    paradasPorSentido: {},
    buses: [],
    coordenadasBarrios: {
      "Barrio A": [10.4, -75.5],
      "Barrio B": [10.41, -75.49]
    },
    coordenadasEstimadas: []
  }];
  let predictionRequests = 0;
  let weatherRequest;

  await page.route("**/api/barrios/todos", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify(neighborhoods)
  }));
  await page.route("**/api/rutas-con-coordenadas", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify(routes)
  }));
  await page.route("https://router.project-osrm.org/**", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      routes: [{
        // Synthetic curved geometry; this test does not model a real street route.
        geometry: {
          type: "LineString",
          coordinates: [
            [-75.5, 10.4], [-75.499, 10.401], [-75.498, 10.401],
            [-75.498, 10.403], [-75.496, 10.403], [-75.496, 10.405],
            [-75.494, 10.405], [-75.494, 10.407], [-75.492, 10.407],
            [-75.492, 10.409], [-75.49, 10.41]
          ]
        },
        distance: 1500,
        duration: 600
      }]
    })
  }));
  await page.route("**/api/llegadas/**", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      estado: "SIN_REPORTES",
      mensaje: "Aún no hay reportes activos.",
      ubicacionEstimada: null,
      reportantesActivos: 0,
      llegadas: []
    })
  }));
  await page.route("**/api/incidentes/ruta/**", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify([])
  }));
  await page.route("https://api.open-meteo.com/**", route => {
    weatherRequest = {
      url: route.request().url(),
      headers: route.request().headers()
    };
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        current: {
          time: "2026-11-13T23:00",
          temperature_2m: 29,
          precipitation: 0.3,
          weather_code: 95,
          wind_speed_10m: 6
        },
        hourly: {
          time: ["2026-11-13T23:00", "2026-11-14T00:00", "2026-11-14T01:00", "2026-11-14T02:00"],
          precipitation_probability: [69, 92, 100, 98]
        }
      })
    });
  });
  await page.route("**/api/modelos/retrasos/riesgo", async route => {
    predictionRequests++;
    await route.abort();
  });

  await page.goto("/viajar_public");
  await expect(page.locator("#weatherStatus")).toContainText("Tormenta");
  await expect(page.locator("#weatherStatus")).toContainText("probabilidad máxima de lluvia en 3 h: 100%");
  await expect(page.locator(".weather-note")).toContainText("ni modifica la predicción de retraso");
  expect(weatherRequest.headers.referer).toBeUndefined();
  expect(new URL(weatherRequest.url).searchParams.get("forecast_days")).toBe("2");
  await expect(page.locator("#btnSeguirUbicacion")).toBeEnabled({ timeout: 15000 });
  await page.locator("#origen").fill("Barrio A");
  await expect(page.locator("#destino")).toBeEnabled();
  await page.locator("#destino").fill("Barrio B");
  await page.locator("#btnPlanificar").click();

  await expect(page.locator(".tramo__riesgo")).toHaveCount(0);
  expect(predictionRequests).toBe(0);
  await expect(page.locator(".arrival-card__status"))
    .toContainText("Aún no hay reportes activos.");
  await expect(page.locator(".incidentes-ruta__contenido"))
    .toContainText("No hay reportes ciudadanos activos asociados a esta ruta.");
});

test("anonymous users are redirected from the risk prediction endpoint", async ({ page }) => {
  await page.goto("/viajar_public");
  const status = await page.evaluate(async () => {
    const token = document.querySelector('meta[name="_csrf"]');
    const header = document.querySelector('meta[name="_csrf_header"]');
    const headers = { "Content-Type": "application/json" };
    headers[header.content] = token.content;
    const response = await fetch("/api/modelos/retrasos/riesgo", {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        ruta: "e2e-public",
        diaSemana: "Lunes",
        horaSalida: 8,
        duracionPlanificadaMin: 30,
        indiceDemandaPronosticada: 50
      })
    });
    return { redirected: response.redirected, url: response.url };
  });

  expect(status.redirected).toBe(true);
  expect(new URL(status.url).pathname).toContain("/inicio-de-sesion-mejorado");
});

test("weather provider failures are shown without blocking route planning", async ({ page }) => {
  await page.route("https://api.open-meteo.com/**", route => route.fulfill({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({ error: "temporary outage" })
  }));
  await page.goto("/viajar_public");

  await expect(page.locator("#weatherStatus"))
    .toContainText("Clima en línea no disponible");
  await expect(page.locator("#btnPlanificar")).toBeEnabled();
});
