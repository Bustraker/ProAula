const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const adminWorkspaceScript = path.resolve(
  __dirname,
  "../../src/main/resources/static/js/admin-workspace.js"
);
const adminNavigationStyles = path.resolve(
  __dirname,
  "../../src/main/resources/static/css/admin-navigation.css"
);
const adminBrandStyles = path.resolve(
  __dirname,
  "../../src/main/resources/static/css/admin-brand.css"
);

function workspaceMarkup() {
  return `
    <body class="admin-dashboard" data-accessibility-scope="admin">
      <aside class="admin-sidebar" aria-label="Barra de navegación administrativa">
        <div class="admin-sidebar__brand-row">
          <a class="admin-sidebar__brand" href="/index_2">
            <small><span class="admin-sidebar__brand-pill">ADMIN</span> Centro de operaciones</small>
          </a>
          <button type="button" class="admin-sidebar__toggle" id="adminNavToggle" aria-expanded="false" aria-controls="adminNavDrawer">
            <span>Menú</span>
          </button>
        </div>
        <div class="admin-sidebar__drawer" id="adminNavDrawer">
          <nav class="admin-sidebar__nav">
            <a class="admin-sidebar__link is-active" href="/index_2"><span>Inicio</span></a>
            <a class="admin-sidebar__link" href="/reportes"><span>Reportes</span></a>
          </nav>
        </div>
      </aside>

      <main class="main-content" data-admin-filter-root data-admin-filter-noun="paradas">
        <div class="admin-filter-bar">
          <label class="admin-filter-bar__field" for="coordSearchInput">
            <input id="coordSearchInput" type="search" data-admin-filter-search data-admin-search-focus>
          </label>
          <select id="coordStateSelect" class="admin-filter-bar__select" data-admin-filter-select>
            <option value="all">Todas las paradas</option>
            <option value="coords-pending">Pendientes de coordenadas</option>
            <option value="coords-ok">Con coordenadas registradas</option>
            <option value="a11y-pending">Sin accesibilidad verificada</option>
          </select>
          <span id="coordMatchCount" class="admin-filter-bar__count" data-admin-filter-count>0 paradas</span>
        </div>

        <article data-filter-item data-filter-text="Centro Terminal" data-has-coords="true" data-accessibility-verified="true">
          Centro Terminal
        </article>
        <article data-filter-item data-filter-text="Manga Boquilla" data-has-coords="false" data-accessibility-verified="false">
          Manga Boquilla
        </article>
        <p id="coordEmptyFilter" class="admin-filter-empty" data-admin-filter-empty hidden>Sin coincidencias</p>

        <button type="button" id="copyEmailBtn" class="admin-copy-btn" data-copy-text="soporte@bustraker.local">
          <span data-copy-label>Copiar correo</span>
        </button>
      </main>
    </body>
  `;
}

test("admin mobile navigation drawer toggles cleanly and workspace filters stops without reload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.setContent(workspaceMarkup());
  await page.addStyleTag({ content: fs.readFileSync(adminNavigationStyles, "utf8") });
  await page.addStyleTag({ content: fs.readFileSync(adminBrandStyles, "utf8") });
  await page.addScriptTag({ url: "/js/admin-workspace.js" });
  await page.evaluate(() => document.dispatchEvent(new Event("DOMContentLoaded")));

  const toggle = page.locator("#adminNavToggle");
  const drawer = page.locator("#adminNavDrawer");

  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(drawer).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(drawer).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(drawer).toBeHidden();

  await expect(page.locator("#coordMatchCount")).toHaveText("2 paradas");
  await page.locator("#coordStateSelect").selectOption("coords-pending");
  await expect(page.locator("#coordMatchCount")).toHaveText("1 de 2 paradas");
  await expect(page.locator('[data-filter-text="Centro Terminal"]')).toBeHidden();
  await expect(page.locator('[data-filter-text="Manga Boquilla"]')).toBeVisible();

  await page.locator("#coordStateSelect").selectOption("all");
  await page.keyboard.press("/");
  await expect(page.locator("#coordSearchInput")).toBeFocused();
  await page.locator("#coordSearchInput").fill("Boquilla");
  await expect(page.locator("#coordMatchCount")).toHaveText("1 de 2 paradas");

  await page.locator("#coordSearchInput").fill("noexiste");
  await expect(page.locator("#coordEmptyFilter")).toBeVisible();

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async () => {} }
    });
  });
  await page.locator("#copyEmailBtn").click();
  await expect(page.locator("#copyEmailBtn [data-copy-label]")).toHaveText("Copiado");
});
