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

test("quick search opens with Ctrl+K and jumps to a finding", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Assurance metrics" })).toContainText("86.7");
  await page.keyboard.press("Control+K");
  const dialog = page.getByRole("dialog", { name: "Quick search" });
  await expect(dialog).toBeVisible();
  await page.keyboard.type("sg-demo-admin");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("SSH");
});

test("control matrix exports the evaluations as a CSV file", async ({ page }) => {
  await page.goto("/");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("aerqon-recheck-evaluations.csv");
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString("utf8"));
  expect(text).toContain("\"evaluationState\"");
  expect(text).toContain("\"sg-demo-admin\"");
});

test("Saudi framework references expand to labelled controls", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("region", { name: "Saudi framework references" });
  await expect(card).toBeVisible();
  await card.getByText("Non-CNI Private Sector Entities Cybersecurity Controls").click();
  await expect(card.getByText("Restriction of network ports, protocols and services")).toBeVisible();
  await expect(card.getByText(/does not certify compliance/)).toBeVisible();
});
