const { test, expect } = require("@playwright/test");

test("login and registration use the Cartagena boarding scene and preserve their real forms", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/inicio-de-sesion-mejorado");

  await expect(page.locator("#scene")).toBeVisible();
  await expect(page.locator("#card")).toBeVisible();
  await expect(page.locator("#skip")).toBeHidden();

  const loginForm = page.locator("#loginForm");
  await expect(loginForm).toHaveAttribute("action", /\/login$/);
  await expect(loginForm).toHaveAttribute("method", "post");
  await expect(page.locator('input[name="_csrf"]')).toHaveCount(1);
  await expect(page.getByLabel("Nombre de usuario")).toBeVisible();
  await expect(page.locator("#password")).toBeVisible();

  const password = page.locator("#password");
  const eye = page.locator("#eye");
  await password.fill("CartagenaSegura123!");
  await eye.click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  await eye.click();
  await expect(password).toHaveAttribute("type", "password");
  await page.screenshot({ path: "test-results/auth-login-scene.png" });

  await page.goto("/registro-mejorado");
  await expect(page.locator("#scene")).toBeVisible();
  await expect(page.locator("#card")).toBeVisible();
  await expect(page.locator("#skip")).toBeHidden();

  const registerForm = page.locator("#registroForm");
  await expect(registerForm).toHaveAttribute("action", /\/registro$/);
  await expect(registerForm).toHaveAttribute("method", "post");
  await expect(page.locator('input[name="_csrf"]')).toHaveCount(1);
  await expect(page.locator("#nombres")).toBeVisible();
  await expect(page.locator("#apellidos")).toBeVisible();
  await expect(page.locator("#username")).toHaveAttribute("minlength", "4");
  await expect(page.locator("#password")).toHaveAttribute("minlength", "12");
  await expect(page.locator("#passwordConfirm")).toBeVisible();
  await expect(page.locator("#terminos")).toBeVisible();
  await expect(page.locator("#mayorEdad")).toBeVisible();
  await expect(page.locator('input[name="legalVersion"]')).toHaveValue(/.+/);
  await expect(page.locator("#registroForm")).toContainText("Términos y Condiciones");
  await expect(page.locator("#registroForm")).toContainText("Política de Privacidad");

  const registerPassword = page.locator("#password");
  const passwordToggle = page.locator('.password-toggle[aria-controls="password"]');
  await registerPassword.fill("CartagenaSegura123!");
  await passwordToggle.click();
  await expect(registerPassword).toHaveAttribute("type", "text");
  await passwordToggle.click();
  await expect(registerPassword).toHaveAttribute("type", "password");
  await page.screenshot({ path: "test-results/auth-register-scene.png" });

  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, name] of [
    ["/inicio-de-sesion-mejorado", "auth-login-mobile"],
    ["/registro-mejorado", "auth-register-mobile"]
  ]) {
    await page.goto(path);
    await expect(page.locator("form")).toBeVisible();
    expect(await page.locator("body").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: `test-results/${name}.png` });
  }
});

test("login form reports rejected credentials without a simulated success", async ({ page }) => {
  await page.goto("/inicio-de-sesion-mejorado");
  await expect(page.locator("#loginForm")).toBeVisible();
  await page.locator("#username").fill(`u${Math.random().toString(36).slice(2, 8)}`);
  await page.locator("#password").fill("Incorrecta123!");
  await page.locator("#loginForm button[type=submit]").click();

  await expect(page.locator("#err")).toContainText(/no son correctos|límite de intentos/);
  await expect(page.locator("#stamp")).toHaveCSS("opacity", "0");
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado/);
  await expect(page.locator("#loginForm")).toBeVisible();
});

test("skipping either auth scene cancels its pending animation frames", async ({ page }) => {
  await page.addInitScript(() => {
    const pending = new Set();
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    window.__pendingSceneFrames = pending;
    window.requestAnimationFrame = callback => {
      let id;
      id = request(timestamp => {
        pending.delete(id);
        callback(timestamp);
      });
      pending.add(id);
      return id;
    };
    window.cancelAnimationFrame = id => {
      pending.delete(id);
      cancel(id);
    };
  });

  for (const path of ["/inicio-de-sesion-mejorado", "/registro-mejorado"]) {
    await page.goto(path);
    await expect(page.locator("#skip")).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__pendingSceneFrames.size))
      .toBeLessThanOrEqual(2);
    await page.locator("#skip").click();
    await expect(page.locator("#card")).toBeVisible();
    await expect(page.locator("#skip")).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.__pendingSceneFrames.size)).toBe(0);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => window.__pendingSceneFrames.size)).toBe(0);
  }
});

test("hiding either auth page during its intro leaves the form ready without animation backlog", async ({ page }) => {
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden
    });
    window.__setDocumentHidden = value => {
      hidden = value;
      document.dispatchEvent(new Event("visibilitychange"));
    };
  });

  for (const path of ["/inicio-de-sesion-mejorado", "/registro-mejorado"]) {
    await page.goto(path);
    await expect(page.locator("#skip")).toBeVisible();
    await page.evaluate(() => window.__setDocumentHidden(true));
    await expect(page.locator("#skip")).toBeHidden();
    await expect(page.locator("#card")).toBeVisible();
    await expect(page.locator("form")).toBeVisible();
    await page.evaluate(() => window.__setDocumentHidden(false));
    await expect(page.locator("form")).toBeVisible();
  }
});

test("successful login keeps one scene loop while its exit tween runs", async ({ page }) => {
  await page.addInitScript(() => {
    const pending = new Set();
    const request = window.requestAnimationFrame.bind(window);
    const cancel = window.cancelAnimationFrame.bind(window);
    const fetch = window.fetch.bind(window);
    window.__maxPendingSceneFrames = 0;
    window.fetch = (input, options) => {
      if (new URL(input, window.location.href).pathname === "/login") {
        return Promise.resolve({
          url: new URL("/dashboard", window.location.href).href,
          redirected: true
        });
      }
      return fetch(input, options);
    };
    window.requestAnimationFrame = callback => {
      let id;
      id = request(timestamp => {
        pending.delete(id);
        callback(timestamp);
      });
      pending.add(id);
      window.__maxPendingSceneFrames = Math.max(window.__maxPendingSceneFrames, pending.size);
      return id;
    };
    window.cancelAnimationFrame = id => {
      pending.delete(id);
      cancel(id);
    };
    if (sessionStorage.getItem("authSceneMonitorInitialized") !== "true") {
      sessionStorage.setItem("authSceneMonitorInitialized", "true");
      sessionStorage.removeItem("authSceneMaxPendingFrames");
    }
    window.addEventListener("pagehide", () => {
      sessionStorage.setItem(
        "authSceneMaxPendingFrames",
        String(window.__maxPendingSceneFrames)
      );
    });
  });
  await page.route("**/dashboard", route => route.fulfill({
    status: 200,
    contentType: "text/html",
    body: "<main>Dashboard</main>"
  }));

  await page.goto("/inicio-de-sesion-mejorado");
  await expect(page.locator("#skip")).toBeVisible();
  await page.locator("#skip").click();
  await page.locator("#username").fill("cartagena.user");
  await page.locator("#password").fill("CartagenaSegura123!");
  await page.locator("#loginForm button[type=submit]").click();

  await expect(page.locator("#stamp")).toHaveCSS("opacity", "0.92");
  await expect(page.locator("#stamp")).toHaveCSS(
    "font-family",
    await page.locator("#loginForm").evaluate(form => getComputedStyle(form).fontFamily)
  );
  await expect(page.locator("#stamp")).toHaveCSS("color", "rgb(21, 128, 61)");
  await page.waitForTimeout(500);
  await expect(page.locator("#stamp")).toHaveCSS("opacity", "0.92");
  await expect(page).toHaveURL(/\/dashboard$/);
  const maximumPendingFrames = await page.evaluate(() =>
    Number(sessionStorage.getItem("authSceneMaxPendingFrames"))
  );
  expect(maximumPendingFrames).toBe(2);
});

test("login and registration honor reduced-motion preferences", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/inicio-de-sesion-mejorado");

  await expect(page.locator("#card")).toBeVisible();
  await expect(page.locator("#skip")).toBeHidden();
  await expect(page.locator("#loginForm")).toBeVisible();

  await page.goto("/inicio-de-sesion-mejorado?error=true");
  await expect(page.locator(".server-message--error")).toContainText("no son correctos");
  await expect(page.locator("#loginForm")).toBeVisible();

  await page.goto("/registro-mejorado");
  await expect(page.locator("#card")).toBeVisible();
  await expect(page.locator("#skip")).toBeHidden();
  await expect(page.locator(".tw").first()).toHaveCSS("animation-name", "none");
  await expect(page.locator(".birds")).toHaveCSS("animation-name", "none");
  await expect(page.locator("#cam")).toHaveCSS("transform", "none");
});

test("auth fields show validity feedback and registration has more room", async ({ page }) => {
  await page.goto("/inicio-de-sesion-mejorado");
  const username = page.locator("#username");
  await username.fill("abc");
  await username.blur();
  await expect(username).toHaveAttribute("data-validation-state", "invalid");
  await expect(username).toHaveAttribute("aria-invalid", "true");
  await username.focus();
  await expect(username).toHaveCSS("border-bottom-color", "rgb(220, 38, 38)");
  await username.fill("cartagena");
  await expect(username).toHaveAttribute("data-validation-state", "valid");
  await expect(username).toHaveCSS("border-bottom-color", "rgb(21, 128, 61)");

  await page.goto("/registro-mejorado");
  const card = page.locator("#card");
  expect((await card.boundingBox()).width).toBeGreaterThan(600);

  const email = page.locator("#email");
  await email.fill("correo-invalido");
  await email.blur();
  await expect(email).toHaveAttribute("data-validation-state", "invalid");
  await email.focus();
  await expect(email).toHaveCSS("border-bottom-color", "rgb(220, 38, 38)");
  await email.fill("persona@example.com");
  await expect(email).toHaveAttribute("data-validation-state", "valid");
  await expect(email).toHaveCSS("border-bottom-color", "rgb(21, 128, 61)");

  const password = page.locator("#password");
  const confirmation = page.locator("#passwordConfirm");
  await password.fill("CartagenaSegura123!");
  await confirmation.fill("OtraClave123!");
  await confirmation.blur();
  await expect(confirmation).toHaveAttribute("data-validation-state", "invalid");
  await confirmation.fill("CartagenaSegura123!");
  await expect(confirmation).toHaveAttribute("data-validation-state", "valid");

  await page.setViewportSize({ width: 390, height: 844 });
  const fieldColumns = await page.locator(".field-row").first().evaluate(element =>
    getComputedStyle(element).gridTemplateColumns.split(" ").length
  );
  expect(fieldColumns).toBe(1);
});

test("registration refreshes stale legal versions and requires consent again", async ({ page }) => {
  await page.goto("/registro-mejorado");
  await expect(page.locator("#registroForm")).toBeVisible();
  await page.locator("#nombres").fill("María");
  await page.locator("#apellidos").fill("Cartagena");
  await page.locator("#username").fill("cartagena.user");
  await page.locator("#email").fill(`registro-${Date.now()}@example.test`);
  await page.locator("#password").fill("CartagenaSegura123!");
  await page.locator("#passwordConfirm").fill("CartagenaSegura123!");
  await page.locator("#terminos").check();
  await page.locator("#mayorEdad").check();
  await page.locator('input[name="legalVersion"]').evaluate(input => {
    input.value = "old-legal-version";
  });

  await page.route("**/registro", route => route.fulfill({
    status: 200,
    contentType: "text/html",
    body: '<div class="server-message server-message--error" role="alert">La información legal cambió.</div><input type="hidden" name="legalVersion" value="current-legal-version">'
  }));
  await page.locator("#registroForm button[type=submit]").click();

  await expect(page.locator("#err")).toContainText("La información legal cambió.");
  await expect(page.locator("#stamp")).toHaveText("DENEGADO");
  await expect(page.locator("#stamp")).toHaveCSS("opacity", "0.92");
  await expect(page.locator("#username")).toHaveValue("cartagena.user");
  await expect(page.locator('input[name="legalVersion"]')).toHaveValue("current-legal-version");
  await expect(page.locator("#terminos")).not.toBeChecked();
  await expect(page.locator("#mayorEdad")).toBeChecked();
});

test("registration marks browser validation failures as denied and leaves the form correctable", async ({ page }) => {
  await page.goto("/registro-mejorado");
  await page.locator("#registroForm button[type=submit]").click();

  await expect(page.locator("#stamp")).toHaveText("DENEGADO");
  await expect(page.locator("#err")).toContainText("Completa los campos obligatorios");
  await expect(page.locator("#stamp")).toHaveCSS("font-family", /Outfit/);
  await expect(page.locator("#stamp")).toHaveCSS("color", "rgb(185, 28, 28)");
  await expect(page.locator("#stamp")).toHaveCSS("border-top-color", "rgb(185, 28, 28)");
  await expect(page.locator("#stamp")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator("#registroForm")).toBeVisible();
  await expect(page.locator("#nombres")).toBeFocused();
});

test("successful registration shows the approval stamp before redirecting", async ({ page }) => {
  await page.goto("/registro-mejorado");
  await page.route("**/registro", route => route.fulfill({
    status: 302,
    headers: { location: "/inicio-de-sesion-mejorado?registrado=true" }
  }));
  await page.locator("#nombres").fill("María");
  await page.locator("#apellidos").fill("Cartagena");
  await page.locator("#username").fill("mar.cartagena");
  await page.locator("#email").fill("maria@example.test");
  await page.locator("#password").fill("CartagenaSegura123!");
  await page.locator("#passwordConfirm").fill("CartagenaSegura123!");
  await page.locator("#terminos").check();
  await page.locator("#mayorEdad").check();

  await page.locator("#registroForm button[type=submit]").click();
  await expect(page.locator("#stamp")).toHaveText("APROBADO");
  await expect(page.locator("#stamp")).toHaveCSS("opacity", "0.92");
  await expect(page.locator("#stamp")).toHaveCSS("font-family", /Outfit/);
  await expect(page.locator("#stamp")).toHaveCSS("color", "rgb(21, 128, 61)");
  await expect(page.locator("#stamp")).toHaveCSS("border-top-color", "rgb(21, 128, 61)");
  await expect(page.locator("#stamp")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page).toHaveURL(/\/inicio-de-sesion-mejorado\?registrado=true$/);
});
