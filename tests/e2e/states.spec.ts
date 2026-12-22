import { expect, test } from "@playwright/test";
import { nav, noOverflow, openHealth, settled } from "./helpers";

test("a failed calculation can be retried", async ({ page }) => {
  let fail = true;
  await page.route("**/api/simulate", (route) => (fail ? route.abort() : route.continue()));
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(page.getByRole("heading", { name: "Asha's credit health" })).toBeVisible();
  await expect(retry).toBeHidden();
});

test("an expired session is explained and can be restarted", async ({ page, context }) => {
  await openHealth(page);
  await nav(page, "My action plan");
  await settled(page);
  await context.clearCookies();
  await page.getByRole("button", { name: "Delay salary 7 days" }).click();
  await expect(page.getByText("Your demo session has expired.")).toBeVisible();
  await page.getByRole("button", { name: "Start a new session" }).click();
  await settled(page);
});

test("invalid entries are reported and kept", async ({ page }) => {
  await openHealth(page);
  await page.getByRole("button", { name: "Edit details" }).click();
  const minimum = page.getByRole("group", { name: "Card B" }).getByLabel("Minimum due");
  await minimum.fill("999999");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await expect(minimum).toHaveValue("999999");
  await noOverflow(page, "editor");
});

test("a blank profile works without invented figures", async ({ page }) => {
  await openHealth(page);
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByRole("button", { name: "Start blank" }).click();
  await page.getByRole("button", { name: "Yes, replace" }).click();
  await expect(page.getByRole("heading", { name: "My plan's credit health" })).toBeVisible();
  await noOverflow(page, "blank health");
  await nav(page, "My action plan");
  await settled(page);
  for (const name of ["Compare", "Fix", "Goal", "Stress test", "Timing", "Schedule"]) {
    await page.getByRole("tab", { name }).click();
    await expect(page.getByRole("tabpanel")).toBeVisible();
    await noOverflow(page, `blank ${name}`);
  }
  await expect(page.getByRole("button", { name: "Save this plan" })).toBeDisabled();
});

test("no page scrolls sideways at tablet width", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openHealth(page);
  await noOverflow(page, "health at 768");
  await nav(page, "My action plan");
  await settled(page);
  for (const name of ["Compare", "Fix", "Goal", "Stress test", "Timing", "Schedule"]) {
    await page.getByRole("tab", { name }).click();
    await noOverflow(page, `${name} at 768`);
  }
});

test("an unknown plan is not found", async ({ page }) => {
  await openHealth(page);
  await page.goto("/progress/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "Plan not found" })).toBeVisible();
});

test("the opening decision and repair work with the keyboard alone", async ({ page }) => {
  await openHealth(page);
  await page.getByRole("radio", { name: /All to Card A/ }).focus();
  await page.keyboard.press("Space");
  const reveal = page.getByRole("button", { name: "Delay the salary and reveal" });
  await reveal.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Find the smallest fix →" }).focus();
  await page.keyboard.press("Enter");
  await settled(page);
  await page.getByRole("button", { name: "Find smallest change" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Apply to draft" }).focus();
  await page.keyboard.press("Enter");
  await settled(page);
  await expect(page.getByRole("status", { name: "Outstanding minimums" })).toContainText("Card B minimum still due₹0");
});
