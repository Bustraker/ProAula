const { test, expect } = require("@playwright/test");

test("home, login, and registration use the high-resolution transparent brand logo", async ({ page }) => {
  const headers = [
    { path: "/", selector: ".landing-brand" },
    { path: "/inicio-de-sesion-mejorado", selector: ".auth-body .main-header .logo" },
    { path: "/registro-mejorado", selector: ".auth-body .main-header .logo" }
  ];

  for (const header of headers) {
    await page.goto(header.path);
    const brand = page.locator(header.selector);
    const logo = brand.locator("img");

    await expect.poll(() => logo.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    await expect(logo).toBeVisible();
    await expect(brand.locator("span, strong, small")).toHaveCount(0);
    await expect(logo).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(logo).toHaveJSProperty("naturalWidth", 2137);

    const logoRendering = await logo.evaluate(image => {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      return {
        usesDefinitiveArtwork: new URL(image.currentSrc).pathname.endsWith("/bustraker-logo-definitivo.png"),
        transparentBackground: context.getImageData(0, 0, 1, 1).data[3] === 0,
        transparentGap: context.getImageData(700, 215, 1, 1).data[3] === 0,
        visibleArtwork: context.getImageData(1068, 368, 1, 1).data[3] > 240
      };
    });
    await expect(logo).toHaveJSProperty("naturalHeight", 736);
    expect(logoRendering).toEqual({
      usesDefinitiveArtwork: true,
      transparentBackground: true,
      transparentGap: true,
      visibleArtwork: true
    });

    if (header.path !== "/") {
      await expect(brand).toHaveText("");
      const bounds = await logo.boundingBox();
      expect(bounds.width).toBeGreaterThan(145);
      expect(bounds.height).toBeLessThanOrEqual(50);
    }
  }

});
