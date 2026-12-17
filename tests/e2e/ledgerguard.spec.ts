import { test, expect } from "@playwright/test";

test("LedgerGuard full end-to-end compliance workflow", async ({ page }) => {
  // 1. Landing page & branding
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Smarter Transaction Monitoring\. Faster Financial Investigations\./i })
  ).toBeVisible();
  await expect(page.getByText(/Designed & Developed by Prashant Kumar/)).toBeVisible();

  // 2. Login via demo role button
  await page.goto("/login");
  await page.getByRole("button", { name: /Admin/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 15000 });
  await expect(page.getByText("Executive AML Dashboard")).toBeVisible();

  // 3. Generate synthetic transactions
  await page.goto("/simulator");
  await page.getByRole("button", { name: /Generate 100 Txns/i }).click();
  await expect(page.getByText(/Last batch: Generated 100 transactions/)).toBeVisible({ timeout: 30000 });

  // 4. Alerts & Cases
  await page.goto("/alerts");
  await expect(page.getByText("Smart Alert Queue")).toBeVisible();

  await page.goto("/cases");
  await expect(page.getByText("Case Management")).toBeVisible();
  await page.locator("a[href^='/cases/']").first().click();
  await expect(page.getByText("Case Entity Relationship Graph")).toBeVisible({ timeout: 15000 });

  // 5. Add note & verify persistence
  await page.getByPlaceholder(/Record KYC verification/i).fill("Playwright QA verification note.");
  await page.getByRole("button", { name: /Add Note/i }).click();
  await expect(page.getByText("Playwright QA verification note.")).toBeVisible({ timeout: 10000 });

  // 6. Generate AI Draft Narrative
  await page.getByRole("button", { name: /Draft AI Narrative/i }).click();
  await expect(page.getByText(/DRAFT_REQUIRING_ANALYST_APPROVAL/)).toBeVisible({ timeout: 10000 });

  // 7. Audit Trail check
  await page.goto("/audit");
  await expect(page.getByText("Immutable Audit Trail")).toBeVisible();
});
