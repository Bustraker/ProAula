const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

async function waitForPreferenceTransition(element, properties) {
  await element.evaluate(async (node, transitionProperties) => {
    const transitions = node.getAnimations().filter(animation =>
      transitionProperties.includes(animation.transitionProperty)
    );
    await Promise.allSettled(transitions.map(animation => animation.finished));
  }, properties);
}

function findHtmlFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const entryPath = path.join(directory, entry.name);
    return entry.isDirectory() ? findHtmlFiles(entryPath) : [entryPath];
  }).filter(file => file.endsWith(".html"));
}

test("all application template images declare alternative text", async () => {
  const templateRoot = path.resolve(__dirname, "../../src/main/resources/templates");
  const missingAlt = [];

  findHtmlFiles(templateRoot).forEach(file => {
    const html = fs.readFileSync(file, "utf8");
    const images = html.match(/<img\b[^>]*>/gi) || [];
    images.forEach(image => {
      if (!/\b(?:alt|th:alt)\s*=/i.test(image)) {
        missingAlt.push(`${path.relative(templateRoot, file)}: ${image}`);
      }
    });
  });

  expect(missingAlt).toEqual([]);
});

test("landing page opens and closes accessibility settings on request", async ({ page }) => {
  await page.goto("/");

  const settingsTrigger = page.locator('[data-accessibility-trigger]');
  const controls = page.locator("#accessibilityControls");
  await expect(settingsTrigger).toContainText("Configuraciones");
  await expect(controls).toBeHidden();

  await settingsTrigger.click();
  await expect(controls).toBeVisible();
  await expect(controls).toHaveJSProperty("open", true);
  await expect(settingsTrigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#accessibilityTabReading")).toBeFocused();
  await controls.evaluate(async dialog => {
    await Promise.all(dialog.getAnimations().map(animation => animation.finished));
  });
  expect(await controls.evaluate(dialog => getComputedStyle(dialog, "::backdrop").backdropFilter))
    .toContain("blur");
  const dialogBounds = await controls.boundingBox();
  const headerBounds = await controls.locator(".accessibility-controls__header").boundingBox();
  const bodyBounds = await controls.locator(".accessibility-controls__body").boundingBox();
  const footerBounds = await controls.locator(".accessibility-controls__footer").boundingBox();
  for (const bounds of [headerBounds, bodyBounds, footerBounds]) {
    expect(bounds.x).toBeGreaterThanOrEqual(dialogBounds.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(dialogBounds.x + dialogBounds.width);
  }
  expect(headerBounds.y + headerBounds.height).toBeLessThanOrEqual(bodyBounds.y + 1);
  expect(bodyBounds.y + bodyBounds.height).toBeLessThanOrEqual(footerBounds.y + 1);
  await page.keyboard.press("Escape");
  await expect(controls).toBeHidden();
  await expect(settingsTrigger).toBeFocused();
  await settingsTrigger.click();
  await controls.locator("[data-accessibility-close]").click();
  await expect(controls).toBeHidden();
  await expect(settingsTrigger).toBeFocused();
  await settingsTrigger.click();
  await page.mouse.click(1, 1);
  await expect(controls).toBeHidden();
});

test("accessibility settings fit a narrow screen without obscuring their actions", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem("bustraker.accessibility.global", JSON.stringify({
      textScale: 200,
      highContrast: true
    }));
  });
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();

  const panel = page.locator("#accessibilityControls");
  await expect(panel).toBeVisible();
  await expect(page.locator("#accessibilityResetAll")).toBeVisible();
  await expect(page.locator("#accessibilityActiveCount")).toHaveText("2");
  await panel.evaluate(async dialog => {
    await Promise.all(dialog.getAnimations().map(animation => animation.finished));
  });
  const bounds = await panel.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(640);
  const headerLayout = await page.evaluate(() => {
    const header = document.querySelector(".accessibility-controls__header").getBoundingClientRect();
    const count = document.querySelector(".accessibility-controls__active-count").getBoundingClientRect();
    const close = document.querySelector("[data-accessibility-close]").getBoundingClientRect();
    const dialog = document.querySelector("#accessibilityControls");
    return {
      countWithinHeader: count.left >= header.left && count.right <= header.right,
      closeWithinHeader: close.left >= header.left && close.right <= header.right,
      countAndCloseDoNotOverlap: count.right <= close.left,
      dialogDoesNotOverflow: dialog.scrollWidth <= dialog.clientWidth + 1
    };
  });
  expect(headerLayout).toEqual({
    countWithinHeader: true,
    closeWithinHeader: true,
    countAndCloseDoNotOverlap: true,
    dialogDoesNotOverflow: true
  });
});

test("user preferences stay separate per account and the local panel is organized", async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const identity = document.createElement("span");
      identity.dataset.accessibilityUser = sessionStorage.getItem("accessibility-test-user") || "persona-a";
      identity.hidden = true;
      document.body.appendChild(identity);
    }, { once: true });
  });
  await page.goto("/rutas");

  const trigger = page.locator("[data-accessibility-trigger]").first();
  await trigger.click();
  const controls = page.locator("#accessibilityControls");
  await expect(controls.locator(".accessibility-user-bar")).toBeVisible();
  await expect(controls.locator('[data-accessibility-tab="voice"]')).toBeHidden();

  const layout = await controls.evaluate(dialog => {
    const header = dialog.querySelector(".accessibility-controls__header").getBoundingClientRect();
    const tabs = dialog.querySelector(".accessibility-user-bar").getBoundingClientRect();
    const body = dialog.querySelector(".accessibility-controls__body").getBoundingClientRect();
    const footer = dialog.querySelector(".accessibility-controls__footer").getBoundingClientRect();
    const theme = dialog.querySelector('[aria-label="Tema del panel de usuario"]').getBoundingClientRect();
    const profiles = dialog.querySelector(".accessibility-user-block--profiles").getBoundingClientRect();
    return {
      tabsFollowHeader: tabs.top >= header.bottom - 1,
      bodyFollowsTabs: body.top >= tabs.bottom - 1,
      footerFollowsBody: footer.top >= body.top + 1,
      quickProfilesUseFullRow: profiles.width > theme.width * 1.6
    };
  });
  expect(layout).toEqual({
    tabsFollowHeader: true,
    bodyFollowsTabs: true,
    footerFollowsBody: true,
    quickProfilesUseFullRow: true
  });

  await page.setViewportSize({ width: 320, height: 640 });
  const narrowLayout = await controls.evaluate(dialog => {
    const dialogBounds = dialog.getBoundingClientRect();
    const tabList = dialog.querySelector('[role="tablist"]');
    const body = dialog.querySelector(".accessibility-controls__body");
    return {
      dialogFits: dialogBounds.left >= 0 && dialogBounds.right <= 320,
      tabsFit: tabList.scrollWidth <= tabList.clientWidth,
      contentCanScroll: body.clientHeight > 0 && body.scrollHeight >= body.clientHeight
    };
  });
  expect(narrowLayout).toEqual({
    dialogFits: true,
    tabsFit: true,
    contentCanScroll: true
  });

  await controls.locator('[data-user-theme="dark"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.user.persona-a"))))
    .toMatchObject({ panelTheme: "dark" });

  await page.evaluate(() => sessionStorage.setItem("accessibility-test-user", "persona-b"));
  await page.reload();
  await page.locator("[data-accessibility-trigger]").first().click();
  await expect(page.locator('[data-user-theme="auto"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-user-theme="dark"]')).toHaveAttribute("aria-pressed", "false");
  await page.locator('[data-user-theme="light"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.user.persona-b"))))
    .toMatchObject({ panelTheme: "light" });

  await page.evaluate(() => sessionStorage.setItem("accessibility-test-user", "persona-a"));
  await page.reload();
  await page.locator("[data-accessibility-trigger]").first().click();
  await expect(page.locator('[data-user-theme="dark"]')).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.user.persona-b"))))
    .toMatchObject({ panelTheme: "light" });
});

test("tab keyboard navigation skips categories hidden from each workspace", async ({ page }) => {
  await page.addInitScript(() => {
    if (location.pathname === "/rutas") {
      document.addEventListener("DOMContentLoaded", () => {
        const identity = document.createElement("span");
        identity.dataset.accessibilityUser = "persona-a";
        identity.hidden = true;
        document.body.appendChild(identity);
      }, { once: true });
    }
  });
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();

  const readingTab = page.locator('[data-accessibility-tab="reading"]');
  const voiceTab = page.locator('[data-accessibility-tab="voice"]');
  const readingPanel = page.locator("#accessibilityReadingSection");
  await readingTab.press("ArrowLeft");
  await expect(voiceTab).toHaveAttribute("aria-selected", "true");
  await voiceTab.press("ArrowRight");
  await expect(readingTab).toHaveAttribute("aria-selected", "true");
  await expect(readingPanel).toHaveAttribute("role", "tabpanel");
  await expect(readingPanel).toHaveAttribute("aria-labelledby", "accessibilityTabReading");
  await expect(readingPanel).toHaveAttribute("tabindex", "0");
  await expect(page.locator('[data-accessibility-tab="panel"]')).toBeHidden();

  await page.goto("/rutas");
  await page.locator("[data-accessibility-trigger]").first().click();
  await expect(page.locator("#accessibilityControlsScope")).toHaveText("PREFERENCIAS PERSONALES");

  const panelTab = page.locator('[data-accessibility-tab="panel"]');
  const interactionTab = page.locator('[data-accessibility-tab="interaction"]');
  await panelTab.press("ArrowLeft");
  await expect(interactionTab).toHaveAttribute("aria-selected", "true");
  await interactionTab.press("ArrowRight");
  await expect(panelTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#accessibilityPanelSection")).toHaveAttribute("tabindex", "0");
  await expect(voiceTab).toBeHidden();
});

test("legacy local preferences migrate once without leaking to another account", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bustraker.accessibility.user", JSON.stringify({ panelTheme: "dark" }));
    document.addEventListener("DOMContentLoaded", () => {
      const identity = document.createElement("span");
      identity.dataset.accessibilityUser = sessionStorage.getItem("accessibility-test-user") || "persona-a";
      identity.hidden = true;
      document.body.appendChild(identity);
    }, { once: true });
  });
  await page.goto("/rutas");
  await page.locator("[data-accessibility-trigger]").first().click();

  await expect(page.locator('[data-user-theme="dark"]')).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.user.persona-a"))))
    .toMatchObject({ panelTheme: "dark" });
  expect(await page.evaluate(() =>
    localStorage.getItem("bustraker.accessibility.user.migration-complete")
  )).toBe("true");

  await page.evaluate(() => sessionStorage.setItem("accessibility-test-user", "persona-b"));
  await page.reload();
  await page.locator("[data-accessibility-trigger]").first().click();
  await expect(page.locator('[data-user-theme="auto"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-user-theme="dark"]')).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("bustraker.accessibility.user.persona-b")))
    .toBeNull();
});

test("global preferences are inherited and user overrides stay local", async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const identity = document.createElement("span");
      identity.dataset.accessibilityUser = "persona-a";
      identity.hidden = true;
      document.body.appendChild(identity);
    }, { once: true });
  });
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();

  const controls = page.locator("#accessibilityControls");
  await expect(controls).toContainText("Lectura");
  await expect(controls).toContainText("Navegación");
  await expect(controls).toContainText("Voz");
  await expect(page.locator("#accessibilityControlsScope")).toHaveText("CONFIGURACIÓN GENERAL");
  await expect(page.locator("#accessibilitySaveBadge")).toContainText("Cuenta · local");
  await expect(page.locator("#accessibilitySaveBadge")).toBeVisible();
  await expect(page.locator("#accessibilityTabReading")).toHaveAttribute("aria-selected", "true");

  await page.locator('[data-accessibility-toggle="readableText"]').click();
  await page.locator("#accessibilityTextScale").evaluate(input => {
    input.value = "7";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#accessibilityReadingSpacing").evaluate(input => {
    input.value = "2";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).toHaveClass(/accessibility-text-200/);
  await expect(page.locator("html")).toHaveClass(/accessibility-reading-spacing-150/);
  const paragraph = page.locator("main p").first();
  await waitForPreferenceTransition(paragraph, ["font-size", "line-height"]);
  const paragraphSpacing = await paragraph.evaluate(element => {
    const style = getComputedStyle(element);
    return Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
  });
  expect(paragraphSpacing).toBeCloseTo(2.05, 2);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.global.persona-a"))))
    .toMatchObject({ readableText: true, textScale: 200, readingSpacing: 150 });

  await page.goto("/rutas");
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).toHaveClass(/accessibility-text-200/);
  await expect(page.locator("html")).toHaveClass(/accessibility-reading-spacing-150/);
  await page.locator('[data-accessibility-trigger]').first().click();
  await expect(page.locator("#accessibilityControlsScope")).toHaveText("PREFERENCIAS PERSONALES");
  await page.locator("#accessibilityTabReading").click();
  await page.locator('[data-accessibility-toggle="readableText"]').click();
  await page.locator('[data-accessibility-toggle="highContrast"]').click();
  await page.locator("#accessibilityReadingSpacing").evaluate(input => {
    input.value = "0";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("html")).not.toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-reading-spacing-/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.user.persona-a"))))
    .toMatchObject({ readableText: false, highContrast: true, readingSpacing: 100 });

  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-high-contrast/);
  await expect(page.locator("html")).toHaveClass(/accessibility-text-200/);

  await page.goto("/rutas");
  await page.locator('[data-accessibility-trigger]').first().click();
  await page.locator("#accessibilityResetAll").click();
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-high-contrast/);
  await expect(page.locator("html")).toHaveClass(/accessibility-reading-spacing-150/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.user.persona-a"))))
    .toEqual({});
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).toHaveClass(/accessibility-text-200/);
  await expect(page.locator("html")).toHaveClass(/accessibility-reading-spacing-150/);
});

test("general accessibility preferences stay isolated per account", async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const identity = document.createElement("span");
      identity.dataset.accessibilityUser = sessionStorage.getItem("accessibility-test-user") || "persona-a";
      identity.hidden = true;
      document.body.appendChild(identity);
    }, { once: true });
  });
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();
  await page.locator('[data-accessibility-toggle="readableText"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.global.persona-a"))))
    .toMatchObject({ readableText: true });
  expect(await page.evaluate(() => localStorage.getItem("bustraker.accessibility.global")))
    .toBeNull();

  await page.goto("/terminos");
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);

  await page.evaluate(() => sessionStorage.setItem("accessibility-test-user", "persona-b"));
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveClass(/accessibility-readable-text/);
  await page.locator("[data-accessibility-trigger]").click();
  await expect(page.locator("#accessibilitySaveBadge")).toContainText("Cuenta · local");
  await page.locator('[data-accessibility-toggle="highContrast"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.global.persona-b"))))
    .toMatchObject({ highContrast: true });

  await page.goto("/rutas");
  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-readable-text/);

  await page.evaluate(() => sessionStorage.setItem("accessibility-test-user", "persona-a"));
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-high-contrast/);
});

test("logging out clears the cached accessibility account", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bustraker.accessibility.global.persona-a", JSON.stringify({
      highContrast: true
    }));
    if (location.pathname === "/") {
      document.addEventListener("DOMContentLoaded", () => {
        const identity = document.createElement("span");
        identity.dataset.accessibilityUser = "persona-a";
        identity.hidden = true;
        document.body.appendChild(identity);
        const logoutForm = document.createElement("form");
        logoutForm.id = "testLogoutForm";
        logoutForm.action = "/logout";
        document.body.appendChild(logoutForm);
      }, { once: true });
    }
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
  await page.evaluate(() => {
    document.querySelector("#testLogoutForm").dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true })
    );
  });
  expect(await page.evaluate(() => sessionStorage.getItem("bustraker.accessibility.session-user")))
    .toBeNull();

  await page.goto("/terminos");
  await expect(page.locator("html")).not.toHaveClass(/accessibility-high-contrast/);
});

test("admin preferences remain isolated from general account settings", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("bustraker.accessibility.global.persona-a", JSON.stringify({
      readableText: true,
      textScale: 125
    }));
    document.addEventListener("DOMContentLoaded", () => {
      document.body.dataset.accessibilityScope = "admin";
      const identity = document.createElement("span");
      identity.dataset.accessibilityUser = "persona-a";
      identity.hidden = true;
      document.body.appendChild(identity);
    }, { once: true });
  });
  await page.goto("/");
  await expect(page.locator("#accessibilityControlsScope")).toHaveText("PANEL DE ADMINISTRACIÓN");
  await expect(page.locator("html")).not.toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-text-125/);
  await page.locator("[data-accessibility-trigger]").click();
  await expect(page.locator("#accessibilityControls")).toHaveClass(/is-admin-workspace/);
  await expect(page.locator("#accessibilitySaveBadge")).toBeVisible();
  await expect(page.locator("#accessibilitySaveBadge")).toContainText("Admin · local");
  await expect(page.locator(".accessibility-tabs__caption")).toHaveText("PERSONALIZA TU PANEL");
  await expect(page.locator('[data-accessibility-tab="admin-data"]')).toBeVisible();
  await expect(page.locator('[data-accessibility-tab="admin-data"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-accessibility-tab="interaction"]')).toBeVisible();
  await expect(page.locator('[data-accessibility-tab="panel"]')).toBeHidden();
  await page.setViewportSize({ width: 320, height: 800 });
  const adminPanelFits = await page.locator("#accessibilityControls").evaluate(dialog => {
    const tabs = dialog.querySelector(".accessibility-tabs");
    const dataPanel = dialog.querySelector("#accessibilityAdminDataSection");
    const reset = dialog.querySelector("#accessibilityResetAll");
    return dialog.scrollWidth <= dialog.clientWidth
      && tabs.scrollWidth <= tabs.clientWidth
      && dataPanel.scrollWidth <= dataPanel.clientWidth
      && reset.getBoundingClientRect().bottom <= window.innerHeight;
  });
  expect(adminPanelFits).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('[data-admin-chart-palette-option="colorblind"]').click();
  await page.locator('[data-admin-table-density-option="compact"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-admin-chart-palette", "colorblind");
  await expect(page.locator("html")).toHaveAttribute("data-admin-table-density", "compact");
  await page.locator('[data-accessibility-tab="reading"]').click();
  await page.locator('[data-accessibility-toggle="readableText"]').click();
  await page.locator('[data-accessibility-tab="interaction"]').click();
  await page.locator('[data-accessibility-toggle="visualAlerts"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.admin"))))
    .toMatchObject({
      adminChartPalette: "colorblind",
      adminTableDensity: "compact",
      readableText: true,
      visualAlerts: true
    });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.user"))))
    .toBeNull();

  await page.locator("#accessibilityResetAll").click();
  await expect(page.locator("html")).not.toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-visual-alerts/);
  await expect(page.locator("html")).toHaveAttribute("data-admin-chart-palette", "operations");
  await expect(page.locator("html")).toHaveAttribute("data-admin-table-density", "comfortable");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.admin"))))
    .toEqual({});
});

test("non-global preferences inherit homepage settings without changing them", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();
  await page.locator('[data-accessibility-toggle="readableText"]').click();

  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      document.body.dataset.accessibilityScope = "public";
    }, { once: true });
  });
  await page.goto("/");
  await expect(page.locator("#accessibilityControlsScope")).toHaveText("PREFERENCIAS LOCALES");
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await page.locator("[data-accessibility-trigger]").first().click();
  await page.locator("#accessibilityControls .accessibility-group").nth(1).locator("summary").click();
  await page.locator('[data-accessibility-toggle="reducedMotion"]').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.public"))))
    .toMatchObject({ reducedMotion: true });

  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).toHaveClass(/accessibility-reduced-motion/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.global"))))
    .toMatchObject({ readableText: true, reducedMotion: false });
});

test("public route pages provide persistent visual options and stop accessibility filtering", async ({ page }) => {
  await page.goto("/rutas");
  const settingsTrigger = page.locator('[data-accessibility-trigger]').first();
  await expect(settingsTrigger).toBeVisible();
  await expect(page.locator("#accessibilityTextIncrease")).toBeHidden();
  await settingsTrigger.click();
  await page.locator("#accessibilityTabReading").click();
  await expect(page.locator("#accessibilityTextIncrease")).toBeVisible();
  await expect(page.locator("#accessibilityContrast")).toHaveAttribute("aria-pressed", "false");

  await page.locator("#accessibilityTextIncrease").click();
  await expect(page.locator("html")).toHaveClass(/accessibility-text-110/);
  await page.locator("#accessibilityTextIncrease").click();
  await expect(page.locator("html")).toHaveClass(/accessibility-text-125/);
  await page.locator("#accessibilityTextDecrease").click();
  await expect(page.locator("html")).toHaveClass(/accessibility-text-110/);
  await expect(page.locator("#accessibilityControls")).toHaveJSProperty("open", true);
  await page.locator("#accessibilityTextReset").click();
  await expect(page.locator("html")).not.toHaveClass(/accessibility-text-/);

  await page.locator("#accessibilityContrast").click();
  await expect(page.locator("#accessibilityContrast")).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.locator('[data-accessibility-trigger]').first().click();
  await expect(page.locator("#accessibilityContrast")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
  expect(await page.locator("body").evaluate(element => getComputedStyle(element).backgroundColor))
    .toBe("rgb(18, 30, 42)");

  const detailPath = await page.locator(".ruta-card a[href^='/ruta/']").first().getAttribute("href");
  expect(detailPath).toBeTruthy();
  await page.goto(detailPath);
  await expect(page.locator("#stopAccessibilityFilter")).toBeVisible();
  await page.evaluate(() => {
    const table = document.createElement("table");
    const body = document.createElement("tbody");
    ["yes", "no", "unknown"].forEach(accessibility => {
      const row = document.createElement("tr");
      row.dataset.accessibilityStatus = accessibility;
      row.innerHTML = `<td>${accessibility}</td>`;
      body.appendChild(row);
    });
    table.appendChild(body);
    const accessibilityContainer =
      document.querySelector("#stopAccessibilityFilter")?.closest(".card-body")
      || document.querySelector(".dr-table-card")
      || document.querySelector("#stopAccessibilityFilter")?.parentElement
      || document.body;
    accessibilityContainer.appendChild(table);
  });
  await page.locator("#stopAccessibilityFilter").selectOption("no");
  await expect(page.locator("#stopAccessibilityFilterStatus")).toContainText("paradas mostradas");
  await expect(page.locator('tr[data-accessibility-status="no"]')).toBeVisible();
  await expect(page.locator('tr[data-accessibility-status="yes"]')).toBeHidden();
  await expect(page.locator('tr[data-accessibility-status="unknown"]')).toBeHidden();
  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
});

test("comfortable contrast preset applies a balanced palette and reports active preferences", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();

  await expect(page.locator("#accessibilityActiveCount")).toHaveText("0");
  await page.locator("#accessibilityContrastPreset").click();

  await expect(page.locator("html")).toHaveClass(/accessibility-high-contrast/);
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).toHaveClass(/accessibility-underline-links/);
  await expect(page.locator("html")).toHaveClass(/accessibility-enhanced-focus/);
  await expect(page.locator("html")).toHaveClass(/accessibility-text-110/);
  await expect(page.locator("#accessibilityActiveCount")).toHaveText("5");
  await expect(page.locator("#accessibilityActiveLabel")).toHaveText("ajustes activos");
  await expect.poll(() =>
    page.locator(".landing-nav a").first().evaluate(element => getComputedStyle(element).color)
  ).toBe("rgb(159, 227, 214)");
  await expect.poll(() =>
    page.locator("[data-accessibility-close]").evaluate(element => getComputedStyle(element).backgroundColor)
  ).toBe("rgb(38, 58, 72)");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bustraker.accessibility.global"))))
    .toMatchObject({
      textScale: 110,
      highContrast: true,
      readableText: true,
      underlineLinks: true,
      enhancedFocus: true
    });

  await page.locator("#accessibilityResetAll").click();
  await expect(page.locator("#accessibilityActiveCount")).toHaveText("0");
  await expect(page.locator("html")).not.toHaveClass(/accessibility-high-contrast/);

  await page.locator("#accessibilityReadingPreset").click();
  await expect(page.locator("html")).toHaveClass(/accessibility-reading-spacing-125/);
  await expect(page.locator("#accessibilityReadingSpacingValue")).toHaveText("Cómodo");
  await expect(page.locator("#accessibilityReadingSpacing")).toHaveAttribute("aria-valuetext", "Cómodo");
});

test("general reading preferences transition smoothly and retain accessible contrast", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();

  await page.locator('[data-accessibility-toggle="highContrast"]').click();
  const transition = await page.evaluate(() => {
    const root = document.documentElement;
    const heading = document.querySelector("main h1");
    return {
      active: root.classList.contains("accessibility-preference-transition"),
      highContrast: root.classList.contains("accessibility-high-contrast"),
      duration: getComputedStyle(heading).transitionDuration,
      running: heading.getAnimations().some(animation => animation.transitionProperty === "color")
    };
  });
  expect(transition.active).toBe(true);
  expect(transition.highContrast).toBe(true);
  expect(transition.duration).toContain("0.26s");
  expect(transition.running).toBe(true);

  await waitForPreferenceTransition(page.locator("main h1"), ["color"]);
  const contrastRatios = await page.evaluate(() => {
    const luminance = color => {
      const channels = color.match(/[\d.]+/g).slice(0, 3).map(value => {
        const channel = Number(value) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const effectiveBackground = element => {
      let current = element;
      while (current && current !== document.documentElement) {
        const color = getComputedStyle(current).backgroundColor;
        if (color !== "transparent" && color !== "rgba(0, 0, 0, 0)") return color;
        current = current.parentElement;
      }
      return getComputedStyle(document.body).backgroundColor;
    };
    return [
      "main h1",
      "main .landing-description",
      ".landing-nav a",
      "#accessibilityControls h2",
      "[data-accessibility-trigger]"
    ].map(selector => {
      const element = document.querySelector(selector);
      const foreground = luminance(getComputedStyle(element).color);
      const background = luminance(effectiveBackground(element));
      return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    });
  });
  expect(Math.min(...contrastRatios)).toBeGreaterThanOrEqual(4.5);

  await page.waitForTimeout(340);
  await page.locator('[data-accessibility-toggle="readableText"]').click();
  await expect(page.locator("html")).toHaveClass(/accessibility-readable-text/);
  expect(await page.locator("main .landing-description").evaluate(element =>
    getComputedStyle(element).fontFamily
  )).toContain("Verdana");

  await page.locator('[data-accessibility-toggle="underlineLinks"]').click();
  expect(await page.locator(".landing-primary-action").evaluate(element =>
    getComputedStyle(element).textDecorationLine
  )).toContain("underline");

  await page.locator("#accessibilityTextScale").evaluate(input => {
    input.value = "7";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("html")).toHaveClass(/accessibility-text-200/);
  await page.locator("#accessibilityReadingSpacing").evaluate(input => {
    input.value = "2";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#accessibilityReadingSpacingValue")).toHaveText("Amplio");
  const description = page.locator("main .landing-description");
  await waitForPreferenceTransition(description, ["font-size", "line-height"]);
  expect(await description.evaluate(element => {
    const style = getComputedStyle(element);
    return Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
  })).toBeCloseTo(2.05, 2);

  await page.locator("#accessibilityResetAll").click();
  await expect(page.locator("html")).not.toHaveClass(/accessibility-high-contrast/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-readable-text/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-underline-links/);
});

test("general navigation preferences work together without weakening focus or alerts", async ({ page }) => {
  await page.goto("/");
  await page.locator("[data-accessibility-trigger]").click();
  await page.locator("#accessibilityTabInteraction").click();

  const reducedMotion = page.locator('[data-accessibility-toggle="reducedMotion"]');
  await reducedMotion.click();
  await expect(page.locator("html")).toHaveClass(/accessibility-reduced-motion/);
  const reducedTransitionMs = await page.locator("main h1").evaluate(element =>
    Number.parseFloat(getComputedStyle(element).transitionDuration) * 1000
  );
  expect(reducedTransitionMs).toBeLessThan(1);
  await reducedMotion.click();

  await page.locator('[data-accessibility-toggle="enhancedFocus"]').click();
  await page.keyboard.press("Tab");
  await expect.poll(() => page.evaluate(() =>
    getComputedStyle(document.activeElement).outlineColor
  )).toBe("rgb(166, 83, 0)");
  const focusStyle = await page.evaluate(() => {
    const focused = document.activeElement;
    const style = getComputedStyle(focused);
    return {
      visible: focused.matches(":focus-visible"),
      outline: style.outlineColor,
      shadow: style.boxShadow
    };
  });
  expect(focusStyle.visible).toBe(true);
  expect(focusStyle.outline).toBe("rgb(166, 83, 0)");
  expect(focusStyle.shadow).toContain("rgb(255, 255, 255)");
  expect(focusStyle.shadow).toContain("rgb(166, 83, 0)");

  await page.locator('[data-accessibility-toggle="largeTargets"]').click();
  expect(await page.locator('[data-accessibility-toggle="largeTargets"]').evaluate(element =>
    Number.parseFloat(getComputedStyle(element).minHeight)
  )).toBeGreaterThanOrEqual(44);

  await page.locator('[data-accessibility-toggle="visualAlerts"]').click();
  await expect.poll(() => page.locator("#accessibilityControlsStatus").evaluate(element =>
    getComputedStyle(element).borderLeftColor
  )).toBe("rgb(11, 98, 141)");
  const alertStyle = await page.locator("#accessibilityControlsStatus").evaluate(element => {
    const style = getComputedStyle(element);
    return { borderWidth: style.borderLeftWidth, borderColor: style.borderLeftColor, background: style.backgroundColor };
  });
  expect(alertStyle).toMatchObject({
    borderWidth: "4px",
    borderColor: "rgb(11, 98, 141)"
  });
  expect(alertStyle.background).not.toBe("rgba(0, 0, 0, 0)");

  await page.locator("#accessibilityTabReading").click();
  await page.locator('[data-accessibility-toggle="highContrast"]').click();
  await page.locator("#accessibilityTabInteraction").click();
  await page.locator('[data-accessibility-toggle="readingGuide"]').click();
  await expect(page.locator("html")).toHaveClass(/accessibility-reading-guide/);
  await page.evaluate(() => document.dispatchEvent(new PointerEvent("pointermove", {
    bubbles: true,
    clientY: 210,
    pointerType: "mouse"
  })));
  await expect.poll(() => page.locator("html").evaluate(element =>
    element.style.getPropertyValue("--accessibility-reading-guide-top").trim()
  )).toBe("210px");
  const guideStyle = await page.locator(".landing-page > .accessibility-reading-guide").evaluate(element => ({
    display: getComputedStyle(element).display,
    border: getComputedStyle(element).borderTopColor,
    background: getComputedStyle(element).backgroundColor,
    top: getComputedStyle(document.documentElement).getPropertyValue("--accessibility-reading-guide-top").trim()
  }));
  expect(guideStyle).toMatchObject({
    display: "block",
    border: "rgb(255, 210, 139)",
    top: "210px"
  });
  expect(guideStyle.background).not.toBe("rgba(0, 0, 0, 0)");

  await expect(page.locator("#accessibilityControls")).toHaveJSProperty("open", true);
  await expect(page.locator("#accessibilityResetAll")).toBeVisible();
  await page.locator("#accessibilityResetAll").click();
  await expect(page.locator("html")).not.toHaveClass(/accessibility-reduced-motion/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-enhanced-focus/);
  await expect(page.locator("html")).not.toHaveClass(/accessibility-reading-guide/);
});
