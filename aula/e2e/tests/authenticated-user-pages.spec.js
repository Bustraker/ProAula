const { test, expect } = require("@playwright/test");

async function registerAndLogin(page, { navigationTimeout = 20000 } = {}) {
  const suffix = Date.now().toString();
  const username = `member${suffix}`;
  const password = "safe-password-26";

  await page.goto("/registro-mejorado");
  await page.locator("#nombres").fill("Usuario");
  await page.locator("#apellidos").fill("Autenticado");
  await page.locator("#username").fill(username);
  await page.locator("#email").fill(`${username}@example.test`);
  await page.locator("#password").fill(password);
  await page.locator("#passwordConfirm").fill(password);
  await page.locator("#terminos").check();
  await page.locator("#mayorEdad").check();
  await page.locator("#registroForm button[type=submit]").click();
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado\?registrado=true$/, { timeout: navigationTimeout });

  await page.locator("#username").fill(username);
  await page.locator("#password").fill(password);
  await page.locator("#loginForm button[type=submit]").click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: navigationTimeout });

  return { username, password };
}

async function showDashboardRoutes(page) {
  await page.waitForFunction(() =>
    document.querySelector(".steps") || document.body.classList.contains("dashboard-scene-fallback"));
  const steps = page.locator(".steps");
  if (await steps.isVisible()) {
    await steps.getByRole("button", { name: "Rutas" }).click();
    await expect(page.locator("#rutas-disponibles")).toHaveClass(/(?:^|\s)on(?:\s|$)/);
  } else {
    await page.locator("#rutas-disponibles").scrollIntoViewIfNeeded();
  }
}

test("authenticated dashboard scene pauses in hidden tabs and resumes when visible", async ({ page }) => {
  test.setTimeout(90000);
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3 });
    const requestFrame = window.requestAnimationFrame.bind(window);
    const cancelFrame = window.cancelAnimationFrame.bind(window);
    const pendingFrames = new Set();
    let hidden = false;

    window.requestAnimationFrame = callback => {
      let frameId;
      frameId = requestFrame(timestamp => {
        pendingFrames.delete(frameId);
        callback(timestamp);
      });
      pendingFrames.add(frameId);
      return frameId;
    };
    window.cancelAnimationFrame = frameId => {
      pendingFrames.delete(frameId);
      cancelFrame(frameId);
    };
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    window.setTestDocumentHidden = value => {
      hidden = value;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    window.getPendingAnimationFrames = () => pendingFrames.size;
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await registerAndLogin(page, { navigationTimeout: 20000 });
  await page.waitForTimeout(1200);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => window.getPendingAnimationFrames())).toBeGreaterThan(0);

  const scrollHint = page.locator("#dashboardScrollHint");
  await expect(scrollHint).toBeVisible();
  const hintLayout = await page.evaluate(() => {
    const hint = document.querySelector("#dashboardScrollHint");
    const steps = document.querySelector(".steps");
    return {
      position: getComputedStyle(hint).position,
      insideHero: Boolean(hint.closest(".hero")),
      gapAboveNavigation: steps.getBoundingClientRect().top - hint.getBoundingClientRect().bottom,
    };
  });
  expect(hintLayout.position).toBe("fixed");
  expect(hintLayout.insideHero).toBe(false);
  expect(hintLayout.gapAboveNavigation).toBeGreaterThanOrEqual(4);

  const scrollState = await page.evaluate(() => {
    window.dispatchEvent(new Event("scroll"));
    return {
      active: document.body.classList.contains("dashboard-scrolling"),
      backdropFilter: getComputedStyle(document.querySelector("#rutas-disponibles .sec")).backdropFilter,
    };
  });
  expect(scrollState.active).toBe(true);
  expect(scrollState.backdropFilter).toBe("none");
  await expect(page.locator("body")).not.toHaveClass(/dashboard-scrolling/);
  await expect(page.locator("#rutas-disponibles .sec")).toHaveCSS("backdrop-filter", "blur(8px)");

  await page.evaluate(() => window.setTestDocumentHidden(true));
  await expect.poll(() => page.evaluate(() => window.getPendingAnimationFrames())).toBe(0);

  await page.evaluate(() => window.setTestDocumentHidden(false));
  await expect.poll(() => page.evaluate(() => window.getPendingAnimationFrames()))
    .toBeGreaterThan(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => page.evaluate(() => window.getPendingAnimationFrames())).toBe(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 3));
  await expect.poll(() => page.evaluate(() => window.getPendingAnimationFrames())).toBe(0);
  await expect(page.locator("body")).toHaveClass(/dashboard-hint-dismissed/);
  await expect(scrollHint).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(scrollHint).toBeVisible();

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => page.evaluate(() => window.getPendingAnimationFrames()))
    .toBeGreaterThan(0);

  await page.setViewportSize({ width: 360, height: 780 });
  await expect.poll(() => page.locator("#c").evaluate(canvas => canvas.width))
    .toBeLessThanOrEqual(450);
});

test("authenticated dashboard shortcuts and support modal work", async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await registerAndLogin(page);
  await expect(page.getByRole("heading", { name: /Hola, Usuario/i })).toBeVisible();
  await expect(page.locator("#c")).toBeVisible();
  await expect(page.locator("body")).toHaveClass(/dashboard-immersive/);
  await expect(page.locator(".tiles .tile")).toHaveCount(4);
  await expect(page.locator(".dashboard-route-ticker")).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Accesos rápidos de movilidad" })
    .getByRole("link", { name: /Explorar rutas/i })).toHaveAttribute("href", "/rutas");
  await expect(page.getByRole("navigation", { name: "Accesos rápidos de movilidad" })
    .getByRole("link", { name: /Planear viaje/i })).toHaveAttribute("href", "/viajar");
  await showDashboardRoutes(page);
  await expect(page.locator("#rutas-disponibles .rc").first()).toBeVisible();
  await expect(page.locator("#rutas-disponibles .rc a.btn").first())
    .toHaveAttribute("href", /^\/ruta\/\d+$/);

  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const dashboardSceneTransition = await page.locator(".profile-header").evaluate(element =>
    Number.parseFloat(getComputedStyle(element).transitionDuration));
  expect(dashboardSceneTransition).toBeLessThan(0.001);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/dashboard");
  await page.getByRole("navigation", { name: "Accesos rápidos de movilidad" })
    .getByRole("link", { name: /Explorar rutas/i }).click();
  await expect(page).toHaveURL(/\/rutas$/);
  await expect(page.getByRole("heading", { name: /Encuentra tu próximo recorrido/i })).toBeVisible();
  await expect(page.locator(".routes-city-scene svg")).toBeVisible();
  const sceneBus = page.locator(".route-scene-bus-motion");
  await expect(sceneBus).toHaveCSS("animation-name", "route-scene-bus-roll");

  await page.setViewportSize({ width: 390, height: 844 });
  const routePageWidth = await page.evaluate(() => document.body.scrollWidth);
  expect(routePageWidth).toBeLessThanOrEqual(390);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const sceneAnimationDuration = await sceneBus.evaluate(element =>
    Number.parseFloat(getComputedStyle(element).animationDuration));
  expect(sceneAnimationDuration).toBeLessThan(0.001);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.goto("/dashboard");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator(".dashboard-hero-section"))
    .toHaveClass(/(?:^|\s)on(?:\s|$)/);
  await page.getByRole("navigation", { name: "Accesos rápidos de movilidad" })
    .getByRole("link", { name: /Planear viaje/i }).click();
  await expect(page).toHaveURL(/\/viajar$/);
  await expect(page.getByRole("heading", { name: /Planear viaje/i })).toBeVisible();
  await page.goto("/dashboard");
  await showDashboardRoutes(page);
  await page.locator("#rutas-disponibles .rc a.btn").first().click();
  await expect(page).toHaveURL(/\/ruta\/\d+$/);

  await page.goto("/dashboard");
  await showDashboardRoutes(page);
  await expect(page.locator("#rutas-disponibles .rc").first()).toBeVisible();
  await page.goto("/dashboard");

  await page.setViewportSize({ width: 320, height: 780 });
  const mobileLayout = await page.evaluate(() => ({
    pageFits: document.documentElement.scrollWidth <= window.innerWidth,
    navigationFits: document.querySelector(".user-site-header__nav").scrollWidth
      <= document.querySelector(".user-site-header__nav").clientWidth,
    navigationLinksHideVerticalOverflow:
      getComputedStyle(document.querySelector(".user-site-header__primary")).overflowY === "hidden"
  }));
  expect(mobileLayout).toEqual({
    pageFits: true,
    navigationFits: true,
    navigationLinksHideVerticalOverflow: true
  });
  await expect(page.getByRole("navigation", { name: "Accesos rápidos de movilidad" })
    .getByRole("link", { name: /Explorar rutas/i })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reducedTransitionDuration = await page.locator(".rc").first()
    .evaluate(element => Number.parseFloat(getComputedStyle(element).transitionDuration));
  expect(reducedTransitionDuration).toBeLessThan(0.001);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await page.goto("/dashboard");
  await page.locator("#openContactModalHero").click();
  await expect(page.getByRole("dialog", { name: /Contacto rápido/i })).toBeVisible();
  await page.locator("#modalNombre").fill("Usuario");
  await page.locator("#modalApellido").fill("Autenticado");
  await page.locator("#modalTelefono").fill("3005550101");
  await page.locator("#modalEmail").fill("usuario@example.test");
  await page.locator("#modalMensaje").fill("Consulta desde el panel de usuario");
  await page.locator("#contactModalForm button[type=submit]").click();
  await expect(page.locator("#contactSuccessAlert")).toContainText(/Mensaje enviado con éxito/i);
  await expect(page.getByRole("dialog", { name: /Contacto rápido/i })).toBeHidden({ timeout: 5000 });

  await page.getByRole("link", { name: /Consultar buses/i }).click();
  await expect(page).toHaveURL(/\/consultas$/);
  await expect(page.getByRole("heading", { name: /La movilidad, con más contexto/i })).toBeVisible();
  await page.locator(".user-site-header__more summary").click();
  await page.locator(".user-site-header__more-menu").getByRole("link", { name: /^Perfil$/i }).click();
  await expect(page).toHaveURL(/\/perfil$/);
});

test("authenticated accessibility preferences persist under the account identity", async ({ page }) => {
  test.setTimeout(90000);
  const { username } = await registerAndLogin(page);
  const preferenceKey = `bustraker.accessibility.user.${encodeURIComponent(username)}`;
  const generalPreferenceKey = `bustraker.accessibility.global.${encodeURIComponent(username)}`;

  await page.waitForFunction(() =>
    document.readyState === "complete" && document.body.dataset.appReady === "true");
  await expect(page.locator("[data-accessibility-user]"))
    .toHaveAttribute("data-accessibility-user", username);
  await page.locator("[data-accessibility-trigger]").click();
  await expect(page.locator("#accessibilityControls")).toBeVisible();
  await page.locator('[data-user-theme="dark"]').click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), preferenceKey))
    .toMatchObject({ panelTheme: "dark" });
  expect(await page.evaluate(() => localStorage.getItem("bustraker.accessibility.user")))
    .toBeNull();

  await page.reload();
  await page.locator("[data-accessibility-trigger]").click();
  await expect(page.locator('[data-user-theme="dark"]')).toHaveAttribute("aria-pressed", "true");

  await page.goto("/");
  await expect(page.locator("[data-accessibility-user]"))
    .toHaveAttribute("data-accessibility-user", username);
  await page.locator("[data-accessibility-trigger]").click();
  await expect(page.locator("#accessibilityControls")).toBeVisible();
  await page.locator('[data-accessibility-toggle="highContrast"]').click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), generalPreferenceKey))
    .toMatchObject({ highContrast: true });

  await page.goto("/rutas");
  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
  await page.goto("/viajar");
  await expect(page.locator("[data-accessibility-user]"))
    .toHaveAttribute("data-accessibility-user", username);
  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
});

test("authenticated profile updates identity and validates password changes", async ({ page }) => {
  test.setTimeout(90000);
  const { username, password } = await registerAndLogin(page);
  await page.goto("/perfil");
  await expect(page.getByRole("heading", { name: "Tu perfil" })).toBeVisible();
  await expect(page.locator(".profile-tag").filter({ hasText: username })).toBeVisible();

  await page.locator("#nombres").fill("Nombre actualizado");
  await page.locator("#email").fill(`${username}.updated@example.test`);
  await page.locator('form[action="/perfil/actualizar"] button[type=submit]').click();
  await expect(page.getByRole("status")).toContainText(/Perfil actualizado exitosamente/i);
  await expect(page.getByRole("heading", { name: "Nombre actualizado Autenticado" })).toBeVisible();
  await test.info().attach("account-profile-updated-screenshot", {
    body: await page.screenshot(),
    contentType: "image/png"
  });

  await page.locator("#passwordActual").fill(password);
  await page.locator("#passwordNuevo").fill("new-safe-password-27");
  await page.locator("#passwordConfirmar").fill("does-not-match");
  await expect(page.locator("#passwordMatch")).toContainText(/no coinciden/i);
  await expect(page.locator("#passwordConfirmar")).toHaveJSProperty("validationMessage", "Las contraseñas no coinciden.");

  await page.locator("#passwordConfirmar").fill("new-safe-password-27");
  await page.locator("#passwordNuevo").fill("new-safe-password-27");
  await page.locator('[data-password-toggle][aria-controls="passwordNuevo"]').click();
  await expect(page.locator("#passwordNuevo")).toHaveAttribute("type", "text");
  await page.locator('[data-password-toggle][aria-controls="passwordNuevo"]').click();
  await expect(page.locator("#passwordNuevo")).toHaveAttribute("type", "password");
  await page.locator('form[action="/perfil/cambiar-password"] button[type=submit]').click();
  await expect(page.getByRole("status")).toContainText(/Contraseña cambiada exitosamente/i);

  page.once("dialog", dialog => dialog.accept());
  await page.locator('form[action="/logout"] button[type="submit"]').click();
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado\?logout=true$/);
  await page.goto("/inicio-de-sesion-mejorado");
  await page.locator("#username").fill(username);
  await page.locator("#password").fill("new-safe-password-27");
  await page.locator("#loginForm button[type=submit]").click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("authenticated history, route directory, trip planner and contact page are usable", async ({ page }) => {
  test.setTimeout(90000);
  await registerAndLogin(page);

  await page.goto("/historial");
  await expect(page.getByRole("heading", { name: "Bitácora de viajes" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText(/Tu primera historia empieza aquí/i);
  await page.getByRole("link", { name: /Explorar opciones para viajar/i }).click();
  await expect(page).toHaveURL(/\/viajar$/);
  await expect(page.getByRole("heading", { name: /Planear viaje/i })).toBeVisible();
  await expect(page.locator("#btnSeguirUbicacion")).toBeEnabled({ timeout: 15000 });
  await expect(page.locator("#btnSeguirUbicacion")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#locationStatus")).toContainText("Ubicación opcional");

  await page.goto("/historial/999999");
  await expect(page.locator(".history-detail--warning")).toContainText(/no tienes permiso para verlo/i);

  await page.goto("/rutas");
  await expect(page.getByRole("heading", { name: /Encuentra tu próximo recorrido/i })).toBeVisible();
  await page.locator('input[name="buscar"]').fill("ruta-inexistente-e2e");
  await page.getByRole("button", { name: /Aplicar filtros/i }).click();
  await expect(page).toHaveURL(/buscar=ruta-inexistente-e2e/);
  await expect(page.getByRole("heading", { name: /No encontramos ese recorrido/i })).toBeVisible();
  await page.getByRole("link", { name: /Ver todas las rutas/i }).click();
  await expect(page).toHaveURL(/\/rutas$/);
  await expect(page.locator(".js-toggle-vista")).toBeEnabled();

  await page.goto("/contacto_usuario");
  await expect(page.getByRole("heading", { name: /Tu experiencia también nos guía/i })).toBeVisible();
  await page.locator("#contacto-nombre").fill("Usuario");
  await page.locator("#contacto-apellido").fill("Autenticado");
  await page.locator("#contacto-email").fill("usuario@example.test");
  await page.locator("#contacto-telefono").fill("3005550101");
  await page.locator("#contacto-mensaje").fill("Consulta desde la página de contacto autenticada");
  await page.locator(".member-contact-form button[type=submit]").click();
  await expect(page.getByRole("status")).toContainText(/Gracias por tu mensaje/i);
});

test("authenticated incident report guides entry and handles route availability", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/incidentes/nuevo");

  await expect(page.getByRole("heading", { name: "Reportar un incidente" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Un buen reporte ayuda" })).toBeVisible();
  await expect(page.locator(".incident-card")).toHaveCSS("animation-name", "incident-enter");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const animationDuration = await page.locator(".incident-card")
    .evaluate(element => Number.parseFloat(getComputedStyle(element).animationDuration));
  expect(animationDuration).toBeLessThan(0.001);
  await page.setViewportSize({ width: 390, height: 844 });
  const layoutColumns = await page.locator(".incident-layout")
    .evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length);
  expect(layoutColumns).toBe(1);
  expect(await page.locator("body").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await page.locator(".user-site-header__nav").evaluate(element =>
    element.scrollWidth <= element.clientWidth
  )).toBe(true);
  await expect(page.locator("#descripcion-contador")).toHaveText("0 / 2000");
  await page.locator("#descripcion").fill("Retraso reportado desde la aplicación.");
  await expect(page.locator("#descripcion-contador")).toHaveText("38 / 2000");

  const routeValues = await page.locator("#rutaId option").evaluateAll(options =>
    options.map(option => option.value).filter(Boolean));
  if (routeValues.length === 0) {
    await expect(page.locator("#ruta-ayuda")).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar reporte" })).toBeDisabled();
    return;
  }

  await page.locator("#tipo").selectOption("RETRASO");
  await page.locator("#rutaId").selectOption(routeValues[0]);
  await page.getByRole("button", { name: "Enviar reporte" }).click();
  await expect(page).toHaveURL(/\/incidentes\/nuevo$/);
  await expect(page.getByRole("status")).toContainText(/Incidente #\d+ registrado correctamente/i);
  await test.info().attach("incident-report-submitted-screenshot", {
    body: await page.screenshot(),
    contentType: "image/png"
  });
});

test("More menu stays usable below the desktop navigation and on mobile", async ({ page }) => {
  test.setTimeout(90_000);
  await registerAndLogin(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  const menu = page.locator(".user-site-header__more-menu");
  await page.locator(".user-site-header__more summary").click();
  await expect(menu.getByRole("link", { name: "Incidente" })).toBeVisible();
  const desktopMenuLayout = await menu.evaluate(element => {
    const navigation = element.closest(".user-site-header__links");
    const menuRect = element.getBoundingClientRect();
    const navigationRect = navigation.getBoundingClientRect();
    return {
      overflowY: getComputedStyle(navigation).overflowY,
      extendsBelowNavigation: menuRect.bottom > navigationRect.bottom
    };
  });
  expect(desktopMenuLayout).toEqual({ overflowY: "visible", extendsBelowNavigation: true });

  await page.locator(".user-site-header__more summary").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".user-site-header__more summary").click();

  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "Incidente" })).toBeVisible();
  await menu.getByRole("link", { name: "Accidente" }).click();

  await expect(page).toHaveURL(/\/incidentes\/nuevo\?tipo=ACCIDENTE$/);
  await expect(page.getByRole("heading", { name: "Reportar un accidente" })).toBeVisible();
  await expect(page.locator("#tipo")).toHaveValue("ACCIDENTE");
});

test("trip planner panel organizes its header and fits compact screens", async ({ page }) => {
  await registerAndLogin(page);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/viajar");

  const layout = await page.locator(".options-panel").evaluate(panel => {
    const panelRect = panel.getBoundingClientRect();
    const title = panel.querySelector(".panel-cab__titulo");
    const controls = panel.querySelector(".panel-cab__controles");
    const titleRect = title.getBoundingClientRect();
    const controlsRect = controls.getBoundingClientRect();
    return {
      viewportHeight: window.innerHeight,
      panelHeight: panelRect.height,
      panelWidth: panelRect.width,
      titleFits: title.scrollWidth <= title.clientWidth,
      controlsBelowTitle: controlsRect.top >= titleRect.bottom
    };
  });

  expect(layout.panelHeight).toBeLessThanOrEqual(layout.viewportHeight * 0.84 + 1);
  expect(layout.panelWidth).toBeLessThanOrEqual(320);
  expect(layout.titleFits).toBe(true);
  expect(layout.controlsBelowTitle).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(page.getByRole("button", { name: "Ver rutas" })).toBeVisible();
});
