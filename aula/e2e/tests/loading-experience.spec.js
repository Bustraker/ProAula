const { test, expect } = require("@playwright/test");

test("the initial page rail clears after the application becomes ready", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("body")).toHaveAttribute("data-app-ready", "true");
  await expect(page.locator(".app-loading-progress")).toHaveCount(0);
});

test("shared loading blocks preserve concurrent state and reveal arriving content", async ({ page }) => {
  await page.goto("/");

  const result = await page.evaluate(async () => {
    const region = document.querySelector("main");
    region.setAttribute("aria-busy", "false");
    const first = window.ProjectLoading.start(region, "Cargando rutas…", { progressive: true });
    const second = window.ProjectLoading.start(region, "Cargando horarios…");
    const blockVisible = Boolean(region.querySelector(".app-loading-block"));
    first.stop();
    const remainsBusy = region.getAttribute("aria-busy") === "true"
      && Boolean(region.querySelector(".app-loading-block"));

    const arrivingItem = document.createElement("p");
    region.appendChild(arrivingItem);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const itemAppearsProgressively = arrivingItem.classList.contains("app-loading-enter");
    second.stop();

    let rejectionPropagated = false;
    try {
      await window.ProjectLoading.track(
        region,
        () => Promise.reject(new Error("expected")),
        "Cargando datos…"
      );
    } catch (error) {
      rejectionPropagated = error.message === "expected";
    }

    return {
      blockVisible,
      remainsBusy,
      itemAppearsProgressively,
      restoredAriaBusy: region.getAttribute("aria-busy"),
      rejectionPropagated,
      releasedAfterFailure: region.getAttribute("aria-busy") === "false"
        && !region.querySelector(".app-loading-block")
    };
  });

  expect(result).toEqual({
    blockVisible: true,
    remainsBusy: true,
    itemAppearsProgressively: true,
    restoredAriaBusy: "false",
    rejectionPropagated: true,
    releasedAfterFailure: true
  });
});

test("loading indicators clearly communicate progress with the brand palette", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const result = await page.evaluate(() => {
    const region = document.querySelector("main");
    const loading = window.ProjectLoading.start(region, "Cargando rutas…", { delay: 0 });
    const block = region.querySelector(".app-loading-block");
    const meter = block.querySelector(".app-loading-block__meter");
    const meterFill = meter.querySelector(".app-loading-block__meter-fill");
    const styles = {
      role: block.getAttribute("role"),
      label: block.querySelector(".app-loading-block__label").textContent,
      badge: block.querySelector(".app-loading-block__badge").textContent,
      meterColors: window.getComputedStyle(meterFill).backgroundImage,
      meterAnimation: window.getComputedStyle(meterFill).animationName,
      meterFillRatio: meterFill.getBoundingClientRect().width / meter.getBoundingClientRect().width
    };
    const navigationIndicator = document.createElement("div");
    navigationIndicator.className = "app-loading-progress is-active";
    document.body.appendChild(navigationIndicator);
    styles.progressColors = window.getComputedStyle(navigationIndicator, "::before").backgroundImage;
    loading.stop();
    navigationIndicator.remove();
    return styles;
  });

  expect(result).toMatchObject({
    role: "status",
    label: "Cargando rutas…",
    badge: "En curso",
    meterAnimation: "none"
  });
  expect(result.meterColors).toContain("rgb(2, 132, 199)");
  expect(result.meterColors).toContain("rgb(15, 118, 110)");
  expect(result.meterColors).toContain("rgb(229, 169, 34)");
  expect(result.meterFillRatio).toBeCloseTo(0.42, 2);
  expect(result.progressColors).toContain("rgb(13, 148, 136)");
  expect(result.progressColors).toContain("rgb(56, 189, 248)");
  expect(result.progressColors).toContain("rgb(244, 197, 66)");
});

test("cancelled internal navigation does not leave route progress behind", async ({ page }) => {
  await page.goto("/");

  await page.evaluate(() => {
    const link = document.createElement("a");
    link.id = "loading-check-link";
    link.href = "/loading-check";
    link.textContent = "Abrir página de prueba";
    document.body.appendChild(link);
    document.addEventListener("click", event => {
      if (event.target.closest("#loading-check-link")) {
        event.preventDefault();
      }
    });
  });

  await page.locator("#loading-check-link").click();
  await expect(page.locator(".app-loading-progress")).toHaveCount(0);
  await expect(page.locator("#loading-check-link")).toBeVisible();
  await expect(page.locator("main")).not.toHaveAttribute("aria-busy", "true");
});

test("interactive fetch requests expose and release a local loading block", async ({ page }) => {
  await page.goto("/");

  let releaseResponse;
  let markRequestStarted;
  const responseGate = new Promise(resolve => {
    releaseResponse = resolve;
  });
  const requestStarted = new Promise(resolve => {
    markRequestStarted = resolve;
  });
  await page.route("**/api/loading-check", async route => {
    markRequestStarted();
    await responseGate;
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.id = "loading-fetch-button";
    button.textContent = "Actualizar datos";
    button.addEventListener("click", () => {
      window.loadingRequest = window.fetch("/api/loading-check").catch(() => undefined);
    });
    document.querySelector("main").appendChild(button);
  });

  await page.locator("#loading-fetch-button").click();
  await requestStarted;
  const main = page.locator("main");
  await expect(main).toHaveAttribute("aria-busy", "true");
  await expect(main.locator(".app-loading-block")).toContainText("Actualizando información…");

  releaseResponse();
  await page.evaluate(() => window.loadingRequest);
  await expect(main).not.toHaveAttribute("aria-busy", "true");
  await expect(main.locator(".app-loading-block")).toHaveCount(0);
});

test("cancelled forms do not leave loading blocks behind", async ({ page }) => {
  await page.goto("/");

  const hasLoadingBlock = await page.evaluate(() => {
    const form = document.createElement("form");
    form.id = "cancelled-loading-form";
    form.addEventListener("submit", event => event.preventDefault());
    document.body.appendChild(form);
    form.requestSubmit();
    return Boolean(form.querySelector(".app-loading-block"));
  });

  expect(hasLoadingBlock).toBe(false);
});

test("table loading blocks use valid rows and preserve existing busy state", async ({ page }) => {
  await page.goto("/");

  const result = await page.evaluate(() => {
    const table = document.createElement("table");
    const body = document.createElement("tbody");
    body.setAttribute("aria-busy", "false");
    table.appendChild(body);
    document.body.appendChild(table);

    const loading = window.ProjectLoading.start(body, "Buscando reportes…", {
      tableColspan: 6,
      delay: 0
    });
    const row = body.querySelector("tr");
    const status = row && row.querySelector('[role="status"]');
    const validTableStructure = Boolean(row && row.cells.length === 1 && row.cells[0].colSpan === 6);
    const tableMaxWidth = status && getComputedStyle(status).maxWidth;
    loading.stop();
    return {
      validTableStructure,
      tableMaxWidth,
      statusLabel: status && status.querySelector(".app-loading-block__label").textContent,
      restoredBusyState: body.getAttribute("aria-busy")
    };
  });

  expect(result).toEqual({
    validTableStructure: true,
    tableMaxWidth: "none",
    statusLabel: "Buscando reportes…",
    restoredBusyState: "false"
  });
});
