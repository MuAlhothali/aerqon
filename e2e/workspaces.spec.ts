import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => { await page.goto("/"); });

test("J1: switch to Meridian, verify the PostgreSQL fix only with fresh PASS evidence", async ({ page }) => {
  await page.getByRole("combobox", { name: "Switch workspace" }).selectOption("meridian");
  await expect(page.getByText("AERQON / Meridian Platform")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pre-launch platform security review" })).toBeVisible();
  await page.locator("nav").getByRole("button", { name: "Recheck", exact: true }).click();
  const postgres = page.locator(".comparison").filter({ hasText: "sg-meridian-postgres" });
  await expect(postgres.locator('[data-status="RESOLVED"]')).toBeVisible();
  const bastion = page.locator(".comparison").filter({ hasText: "sg-meridian-bastion" });
  await expect(bastion.locator('[data-status="OPEN"]')).toBeVisible();
});

test("J2: frameworks view shows informative alignment without a compliance score", async ({ page }) => {
  await page.getByRole("combobox", { name: "Switch workspace" }).selectOption("meridian");
  await page.locator("nav").getByRole("button", { name: "Frameworks", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Frameworks", level: 1 })).toBeVisible();
  const table = page.getByRole("table", { name: "Rule-to-control alignment" });
  await expect(table.getByRole("row", { name: /SG-003/ })).toContainText("EC2.19");
  await expect(page.getByText(/not a compliance assessment/)).toBeVisible();
  await expect(page.getByText(/not endorsed by NIST or the National Cybersecurity Authority/)).toBeVisible();
});

test("J3: Northstar keeps its six-rule pack after switching back", async ({ page }) => {
  const switcher = page.getByRole("combobox", { name: "Switch workspace" });
  await switcher.selectOption("meridian");
  await switcher.selectOption("northstar");
  await page.locator("nav").getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText("aerqon-core-1.4")).toBeVisible();
  await expect(page.getByRole("cell", { name: "SG-003" })).toHaveCount(0);
});
