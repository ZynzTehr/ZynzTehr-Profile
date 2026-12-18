import { expect, test } from "@playwright/test";

// Safari engine: the 404 page renders from the static build, and :has() throws the switch on hover and on focus.
test.describe("Wrong Spur 404 in WebKit", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test("renders the yard sheet with a 404 status and throws SW-1 on hover and on keyboard focus", async ({ page }) => {
    const response = await page.goto("/a/b/c");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wrong spur, right yard.");
    await expect(page.locator("[data-yard-address]")).toHaveText("/a/b/c");

    const dot = page.locator(".yard-art--wide .ya-lockdot");
    await page.locator(".yard-go").hover();
    await expect(dot).toHaveCSS("transform", "matrix(1, 0, 0, 1, 3.3, 15.7)");
    await page.mouse.move(5, 5);
    await expect(dot).toHaveCSS("transform", "none");

    // Safari moves keyboard focus between links with Option+Tab.
    for (let i = 0; i < 12 && !(await page.locator(".yard-go").evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Alt+Tab");
    }
    await expect(page.locator(".yard-go")).toBeFocused();
    await expect(dot).toHaveCSS("transform", "matrix(1, 0, 0, 1, 3.3, 15.7)");
  });
});
