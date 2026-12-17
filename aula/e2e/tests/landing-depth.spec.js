const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

test("the Index uses the exact Cartagena canvas scene from its source HTML", async ({ page }) => {
  const sourceScript = fs.readFileSync(
    path.resolve(__dirname, "../../src/main/resources/static/js/cartagena-escena.js"),
    "utf8"
  );
  const scriptResponse = await page.request.get("/js/cartagena-escena.js");
  expect(scriptResponse.ok()).toBeTruthy();
  expect((await scriptResponse.text()).trim()).toBe(sourceScript.trim());

  await page.goto("/");

  const frame = page.locator(".landing-frame");
  const scene = page.locator(".landing-cartagena-art");

  await expect(frame).toBeVisible();
  await expect(scene).toBeVisible();
  await expect(frame).toHaveCSS("width", "1040px");
  await expect(frame).toHaveCSS("border-radius", "19px");
  const brandLogo = page.locator(".landing-brand img");
  await expect(brandLogo).toBeVisible();
  expect((await brandLogo.boundingBox()).width).toBeGreaterThan(100);
  const sceneWidth = (await scene.boundingBox()).width;
  expect(sceneWidth).toBeGreaterThan(340);
  expect(sceneWidth).toBeLessThanOrEqual(420);
  await expect(scene).toHaveCSS("aspect-ratio", "497 / 305");
  await expect(scene).toHaveCSS("border-radius", "16px");
  await expect(scene).toHaveCSS("background-color", "rgb(8, 18, 31)");
  await expect(scene).toHaveCSS(
    "box-shadow",
    "rgba(0, 0, 0, 0.55) 0px 18px 50px 0px, rgba(255, 255, 255, 0.1) 0px 0px 0px 1px inset"
  );
  await expect(scene).toHaveCSS("transform", "none");
  await expect(scene).toHaveCSS("animation-name", "none");
  await expect(scene).toHaveAttribute("aria-label", /Torre del Reloj.*murallas.*buseta/);
  await expect(scene.locator("svg")).toHaveCount(0);
  expect(await scene.evaluate(element => getComputedStyle(element, "::before").content)).toBe("none");
  await expect(scene.locator(".cg-hud .a")).toHaveText("Centro · Cartagena");
  await expect(scene.locator(".cg-hud .b")).toHaveText("Puerta del Reloj · Cartagena");
  const canvas = scene.locator("canvas");
  await expect(canvas).toBeVisible();
  const firstFrame = await canvas.screenshot();
  await expect.poll(async () => Buffer.compare(firstFrame, await canvas.screenshot()))
    .not.toBe(0);

  const frameBounds = await frame.boundingBox();
  await page.mouse.move(frameBounds.x + 30, frameBounds.y + 30);
  await expect(frame).not.toHaveCSS("--landing-tilt-x", "0deg");
  await expect(frame).not.toHaveCSS("--landing-tilt-y", "0deg");
  await expect(frame).not.toHaveCSS("--landing-shadow-x", "0px");
  await expect(frame).not.toHaveCSS("--landing-shadow-y", "0px");

  await page.mouse.move(frameBounds.x + frameBounds.width / 2, frameBounds.y + frameBounds.height / 2);
  await expect.poll(() => frame.evaluate(element =>
    parseFloat(getComputedStyle(element).getPropertyValue("--landing-lift"))
  )).toBeLessThan(-7);

  await page.mouse.move(0, 0);
  await expect(frame).toHaveCSS("--landing-tilt-x", "0deg");
  await expect(frame).toHaveCSS("--landing-tilt-y", "0deg");
  await expect(frame).toHaveCSS("--landing-lift", "0px");
  await expect(frame).toHaveCSS("--landing-shadow-x", "0px");
  await expect(frame).toHaveCSS("--landing-shadow-y", "0px");
});

test("the primary action is polished and reduced motion pauses the scene", async ({ page }) => {
  const action = page.locator(".landing-primary-action");
  const canvas = page.locator(".landing-cartagena-art canvas");
  await page.addInitScript(() => {
    const requestAnimationFrame = window.requestAnimationFrame.bind(window);
    window.__sceneAnimationFrames = 0;
    window.requestAnimationFrame = callback => {
      window.__sceneAnimationFrames += 1;
      return requestAnimationFrame(callback);
    };
  });

  await page.goto("/");
  await action.hover();
  await expect(action).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -2)");
  await expect.poll(() => action.evaluate(element =>
    getComputedStyle(element, "::before").animationName
  )).toBe("button-light-sweep");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(canvas).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__sceneAnimationFrames)).toBe(0);
});

test("the landing composition stays within a narrow mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const frame = page.locator(".landing-frame");
  const scene = page.locator(".landing-cartagena-art");

  await expect(frame).toBeVisible();
  await expect(scene.locator("canvas")).toBeVisible();
  const brandLogo = page.locator(".landing-brand img");
  await expect(brandLogo).toBeVisible();
  expect((await brandLogo.boundingBox()).width).toBeLessThan(195);
  expect(await page.locator("body").evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(390);
  expect((await frame.boundingBox()).width).toBeLessThanOrEqual(358);
  expect((await scene.boundingBox()).width).toBeLessThanOrEqual(320);
});
