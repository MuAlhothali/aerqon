import { expect, test } from "@playwright/test";

test("shows the AERQON foundation page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Assessment", level: 1 })).toBeVisible();
  await expect(page.locator(".demo-banner")).toContainText("NOT CUSTOMER DATA");
});

test("serves hardened security headers without blocking the page", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => { if (/Content Security Policy/i.test(message.text())) violations.push(message.text()); });
  const response = await page.goto("/");
  const headers = response!.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("object-src 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-powered-by"]).toBeUndefined();
  await expect(page.getByRole("heading", { name: "Assessment", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Findings" }).first().click();
  await expect(page.getByRole("heading", { name: "Findings", level: 1 })).toBeVisible();
  expect(violations).toEqual([]);
});
