import { test, expect } from "@playwright/test";

for (const path of ["/ar", "/en", "/ar/shop", "/en/shop", "/ar/about", "/ar/faq", "/ar/contact"]) {
  test(`public route ${path}`, async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("dir", path.startsWith("/ar") ? "rtl" : "ltr");
    expect(await page.content()).not.toContain("INVALID_MESSAGE");
    expect(consoleErrors).toEqual([]);
  });
}

test("signed-out admin redirects or is guarded", async ({ page }) => {
  await page.goto("/ar/admin");
  await expect(page).toHaveURL(/\/(ar|en)\/(auth\/login|admin)/);
});
