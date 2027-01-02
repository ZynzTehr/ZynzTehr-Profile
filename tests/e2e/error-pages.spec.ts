import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// The preview server mirrors Vercel: unknown paths get dist/404.html with HTTP 404 (see previewNotFoundPlugin).

const CHAPTERS = ["I · My Journey", "II · Capabilities & Craft", "III · Technical Repertoire", "IV · Live Portfolio Portal", "V · Let's Connect"];

async function expectZeroAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

// Hero-Only Name Rule, as the folio's own E1 check applies it: no name in body text, alt or aria-label.
async function personalNameHits(page: Page) {
  return page.evaluate(() => {
    const strip = (s: string) => s.replaceAll("jorgeforwork88@gmail.com", "").replaceAll("work.jorgebucio.com", "");
    const hits: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (parent?.closest("script, style")) continue;
      if (/jorge|bucio/i.test(strip(walker.currentNode.textContent ?? ""))) hits.push((walker.currentNode.textContent ?? "").trim());
    }
    for (const el of document.body.querySelectorAll("[alt], [aria-label]")) {
      const value = `${el.getAttribute("alt") ?? ""} ${el.getAttribute("aria-label") ?? ""}`;
      if (/jorge|bucio/i.test(strip(value))) hits.push(value);
    }
    return hits;
  });
}

async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    if ((await page.evaluate(() => document.activeElement?.textContent?.trim())) === name) return;
  }
  throw new Error(`could not reach "${name}" by keyboard`);
}

test.describe("Wrong Spur error surfaces", () => {
  test("an unknown address returns 404 with the yard sheet, the visitor's path redacted, accessible", async ({ page }) => {
    const response = await page.goto("/jorge-bucio/old%20post?ref=mail");
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle("Page not found | Jorge Bucio");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wrong spur, right yard.");
    await expect(page.locator("[data-yard-address]")).toHaveText("/·····-·····/old post");
    await expect(page.getByRole("navigation", { name: "Chapters" }).getByRole("link")).toHaveText(CHAPTERS);
    await page.waitForTimeout(3000); // let the drafting pass settle
    expect(await personalNameHits(page)).toEqual([]);
    await expectZeroAxeViolations(page);
  });

  test("keyboard focus on Return home throws SW-1 for the main line, and blur releases it", async ({ page }) => {
    await page.goto("/a/b/c");
    await page.waitForTimeout(3000);
    const dot = page.locator(".yard-art--wide .ya-lockdot");
    const stampHeld = page.locator(".yard-card[data-for='lost'] .yard-stamp .yard-pair__a");
    await tabTo(page, "Return home");
    await expect(dot).toHaveCSS("transform", "matrix(1, 0, 0, 1, 3.3, 15.7)");
    await expect(stampHeld).toHaveCSS("visibility", "hidden");
    await page.keyboard.press("Tab");
    await expect(dot).toHaveCSS("transform", "none");
    await expect(stampHeld).toHaveCSS("visibility", "visible");
  });

  test("Return home runs the car out of the yard and lands on the home page", async ({ page }) => {
    await page.goto("/a/b/c");
    await page.waitForTimeout(3000);
    await page.locator(".yard-go").click();
    await expect(page.locator(".yard-sheet")).toHaveAttribute("data-depart", "");
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/, { timeout: 4000 });
  });

  test("a click before the car has arrived goes straight home instead of snapping the drawing into place", async ({ page }) => {
    await page.goto("/a/b/c");
    // The car runs in from 1000 ms; the actions are on screen from about 520 ms.
    await page.waitForTimeout(700);
    await page.locator(".yard-go").click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/, { timeout: 1500 });
  });

  test("a page restored mid-departure settles without replaying its arrival, and can depart again", async ({ page }) => {
    await page.goto("/a/b/c");
    await page.waitForTimeout(3000);
    // The state a back/forward-cache restore finds: departure attributes set, departure animations finished.
    const runningAfterRestore = await page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>(".yard-sheet")!;
      for (const name of ["data-thrown", "data-depart", "data-leaving"]) sheet.setAttribute(name, "");
      sheet.getAnimations({ subtree: true }).forEach((animation) => animation.finish());
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      return sheet.getAnimations({ subtree: true }).filter((animation) => animation.playState === "running").length;
    });
    expect(runningAfterRestore).toBe(0);
    await expect(page.locator(".yard-sheet")).not.toHaveAttribute("data-depart");
    await expect(page.locator(".yard-card").first()).toHaveCSS("opacity", "1");

    await page.locator(".yard-go").click();
    const carAnimations = await page.evaluate(() =>
      document.querySelector(".yard-art--wide .ya-car")!.getAnimations().map((animation) => (animation as CSSAnimation).animationName),
    );
    expect(carAnimations).toContain("yard-car-out");
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/, { timeout: 4000 });
  });

  test("reduced motion shows the settled drawing at once and navigates without a departure", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    try {
      await page.goto("/a/b/c");
      await page.waitForTimeout(200);
      // The site's reduced-motion rule turns every change into a 0.01 ms transition, so a late arrival (the light
      // layer's canvas on a slow machine) can leave one mid-frame. Only something that visibly moves fails.
      const moving = await page.evaluate(
        () => document.getAnimations().filter((a) => a.playState === "running" && Number(a.effect?.getTiming().duration) > 1).length,
      );
      expect(moving).toBe(0);
      await expect(page.locator(".yard-art--wide .ya-car")).toHaveCSS("opacity", "1");
      await page.locator(".yard-go").click();
      await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/, { timeout: 2000 });
    } finally {
      await context.close();
    }
  });

  test("phone: no sideways scroll, and the spur, car and waybill address sit above the fold", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    try {
      await page.goto("/a/b/c");
      await page.waitForTimeout(3000);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      const address = await page.locator("[data-yard-address]").boundingBox();
      expect(address && address.y + address.height).toBeLessThanOrEqual(844);
      await expectZeroAxeViolations(page);
    } finally {
      await context.close();
    }
  });

  test("the handwritten note stays clear of the chapter beside it in a short laptop window", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1366, height: 657 });
    await page.goto("/a/b/c");
    await page.evaluate(() => document.fonts.ready);
    const note = (await page.locator(".yard-hand").boundingBox())!;
    const chapter = (await page.getByRole("link", { name: "Capabilities & Craft" }).getByText("II").boundingBox())!;
    expect(note.x + note.width).toBeLessThanOrEqual(chapter.x);
  });

  test("RICH: desktop lights the sheet after it settles; phones never fetch three.js", async ({ page, browser }) => {
    await page.goto("/a/b/c");
    await expect(page.locator("html")).toHaveAttribute("data-rich", "on", { timeout: 15000 });
    await expect(page.locator(".yard-sheet canvas")).toHaveCount(1);

    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const phone = await context.newPage();
    const threeRequests: string[] = [];
    phone.on("request", (request) => {
      if (/\/assets\/three-/.test(request.url())) threeRequests.push(request.url());
    });
    try {
      await phone.goto("/a/b/c");
      await expect(phone.locator("html")).toHaveAttribute("data-rich", "off", { timeout: 10000 });
      expect(threeRequests).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("a render failure shows the hold-state crash fallback, focused and accessible", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // No test hook in the app: make a query the folio evaluates during its first render throw.
    await context.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query === "(pointer: fine)") throw new Error("test: forced render failure");
        return original(query);
      };
    });
    const page = await context.newPage();
    page.on("pageerror", () => {}); // the forced failure is expected
    try {
      await page.goto("/");
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toHaveText("All signals at stop.");
      await expect(heading).toBeFocused();
      await expect(page).toHaveTitle("Signals at stop | Jorge Bucio");
      await expect(page.locator(".yard-plan")).toHaveAttribute("data-state", "hold");
      await page.waitForTimeout(3000);
      expect(await personalNameHits(page)).toEqual([]);
      await expectZeroAxeViolations(page);

      const reloaded = page.waitForEvent("load");
      await page.getByRole("button", { name: "Reload the page" }).click();
      await reloaded;
    } finally {
      await context.close();
    }
  });

  test("a failed hero relief chunk keeps the still plate instead of the crash page", async ({ browser }) => {
    // Reduced motion mounts the lazy relief canvas straight away, so its chunk is requested on load.
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.route(/\/assets\/MonarchReliefCanvas-[^/]+\.js$/, (route) => route.abort());
    try {
      await page.goto("/");
      await page.waitForTimeout(2500);
      await expect(page.locator(".yard-crash")).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("JORGE BUCIO");
    } finally {
      await context.close();
    }
  });

  test("with JavaScript off the folio shows its notice instead of an empty page", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("This folio runs on script.");
      await expect(page.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", "https://github.com/ZynzTehr");
      await expect(page.getByRole("link", { name: "jorgeforwork88@gmail.com" })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  for (const viewport of [
    { width: 1440, height: 900, isMobile: false },
    { width: 390, height: 844, isMobile: true },
  ]) {
    test(`chapter deep links from the sidings land on their act at ${viewport.width}px`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, isMobile: viewport.isMobile, hasTouch: viewport.isMobile });
      const page = await context.newPage();
      try {
        for (const [hash, label] of [
          ["#craft", "II · Capabilities & Craft"],
          ["#connect", "V · Let's Connect"],
        ]) {
          // Arrive from another document, as a siding click on the 404 page does (not a same-document hash change).
          await page.goto("about:blank");
          await page.goto(`/${hash}`);
          await expect(page.locator('[data-slot="chapter-status"]')).toHaveText(label, { timeout: 15000 });
        }
      } finally {
        await context.close();
      }
    });
  }
});
