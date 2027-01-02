import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator } from "@playwright/test";
import { RESUMES } from "../../src/data/resumes";

/** How many pixels of the top bar label's second line are cut off. Linux may round its letters up by a few. */
const cutOff = (bar: Locator) =>
  bar.locator('[data-slot="chapter-status"] > span').last().evaluate((line) => line.scrollWidth - line.clientWidth);

for (const { label, home, href, title, description } of RESUMES) {
  test.describe(`${label} version`, () => {
    test("the bar, the menu and the contact card all lead to its resume", async ({ page }) => {
      await page.goto(home);
      const bar = page.locator('[data-slot="chapter-bar"]');
      await expect(bar.getByRole("link", { name: "Resume" })).toHaveAttribute("href", href);

      const firstRow = page.locator('[data-slot="connect-channel-item"]').first();
      await expect(firstRow.getByRole("link", { name: `Resume ${label}` })).toHaveAttribute("href", href);

      await bar.getByRole("button", { name: "Menu" }).click();
      const menu = page.locator("#atelier-menu-dialog");
      await expect(menu.getByRole("link", { name: "Resume" })).toHaveAttribute("href", href);
    });

    test("its resume opens a PDF, fits a phone, passes Axe and leads back", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(href);
      // The page clips sideways overflow, so only the body's own width gives it away.
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
      for (const link of await page.locator("header a").all()) {
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id }) => id)).toEqual([]);

      const pdf = await page.request.get((await page.locator(".resume-pdf").getAttribute("href"))!);
      expect(pdf.headers()["content-type"]).toContain("application/pdf");

      await page.getByRole("link", { name: "Menifee, Southern California" }).click();
      await expect(page).toHaveURL(new RegExp(`:\\d+${home}$`));
      await expect(page.locator('[data-slot="chapter-bar"]')).toBeVisible();
    });

    test("its resume still fits at 200% zoom or 200% text, and prints on white", async ({ page }) => {
      await page.setViewportSize({ width: 195, height: 422 });
      await page.goto(href);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.body.scrollWidth)).toBe(195);

      await page.setViewportSize({ width: 390, height: 844 });
      const width = await page.evaluate(() => {
        const sizes = [...document.body.querySelectorAll<HTMLElement>("*")].map((el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const);
        for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
        return document.body.scrollWidth;
      });
      expect(width).toBe(390);

      await page.setViewportSize({ width: 1280, height: 800 });
      expect((await page.locator(".yard-bar__home > span").boundingBox())!.y).toBeGreaterThanOrEqual(0);

      await page.emulateMedia({ media: "print" });
      for (const sheet of ["html", "body"]) {
        await expect(page.locator(sheet)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(page.locator(sheet)).toHaveCSS("background-image", "none");
      }
    });

    if (title) {
      test("a shared link shows its own title, text and address", async ({ request }) => {
        // Read as sent: preview crawlers run no JavaScript.
        const html = await (await request.get(home)).text();
        const address = `https://jorgebucio.com${home.slice(0, -1)}`;
        for (const tag of [
          `<title>Jorge Bucio | ${title}</title>`,
          `<meta property="og:title" content="Jorge Bucio | ${title}" />`,
          `<meta property="og:url" content="${address}" />`,
          `<link rel="canonical" href="${address}" />`,
        ]) {
          expect(html).toContain(tag);
        }
        expect(html.split(`content="${description}"`)).toHaveLength(3);
        // The JavaScript notice has links home, and here home is this version.
        expect(html).not.toContain('href="/"');
      });
    }
  });
}

test("on a large phone every date sits under its title", async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto("/resume/");
  await page.evaluate(() => document.fonts.ready);
  for (const row of await page.locator(".resume-head:not(:has(a))").all()) {
    const title = (await row.locator("h3").boundingBox())!;
    const date = (await row.locator(":scope > :last-child").boundingBox())!;
    expect(date.y).toBeGreaterThanOrEqual(title.y + title.height);
  }
});

for (const width of [320, 360, 1024]) {
  test(`the longest top bar label fits beside the links at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#stack");
    const bar = page.locator('[data-slot="chapter-bar"]');
    await expect(bar.locator('[data-slot="chapter-status"]')).toHaveText("III · Technical Repertoire", { timeout: 15000 });
    await expect(bar.getByRole("link", { name: "Resume" })).toBeVisible({ visible: width >= 360 });
    expect(await cutOff(bar)).toBeLessThanOrEqual(3);

    const boxes = await bar
      .locator("a:visible, button")
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON() as DOMRect));
    boxes.forEach(({ left, height }, index) => {
      expect(left).toBeGreaterThanOrEqual(boxes[index - 1]?.right ?? 0);
      expect(height).toBeLessThanOrEqual(44); // one that wraps grows taller
    });
    expect(boxes.at(-1)!.right).toBeLessThanOrEqual(width);
  });
}

test("200% text on a phone shortens the top bar label and keeps the links on screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.addStyleTag({ content: '[data-slot="chapter-bar"] * { font-size: 28px !important; }' });
  const bar = page.locator('[data-slot="chapter-bar"]');
  const label = (await bar.locator('[data-slot="chapter-status"]').boundingBox())!;
  const resume = (await bar.getByRole("link", { name: "Resume" }).boundingBox())!;
  const menu = (await bar.getByRole("button", { name: "Menu" }).boundingBox())!;
  expect(label.x + label.width).toBeLessThanOrEqual(resume.x);
  expect(menu.x + menu.width).toBeLessThanOrEqual(360);
});

test("150% text on a laptop wraps the chapter links before it shortens the label", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '[data-slot="chapter-bar"] * { font-size: 22.5px !important; }' });
  expect(await cutOff(page.locator('[data-slot="chapter-bar"]'))).toBeLessThanOrEqual(3);
});
