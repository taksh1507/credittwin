import { expect, test, type Page } from "@playwright/test";
import { noOverflow, openDemo, openHome, settled, visit, watchErrors } from "./helpers";

/** Dates are relative to the day the test runs, because personal entries start from today. */
const inDays = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + n * 86_400_000));

const next = (page: Page) => page.getByRole("button", { name: "Continue" }).click();

async function toCards(page: Page) {
  await openHome(page);
  await page.getByRole("main").getByRole("button", { name: "Check my credit health" }).click();
  await page.getByRole("link", { name: "Skip for now" }).click();
  await page.getByLabel("Bank balance today").fill("30000");
  await next(page);
  await expect(page.getByRole("heading", { name: "What’s coming up?" })).toBeVisible();
  await next(page);
  await page.getByLabel("Current balance").fill("20000");
  await page.getByLabel("Credit limit").fill("60000");
  await page.getByLabel("Due date").fill(inDays(15));
}

test("a person without a score gets a plan from their own figures", async ({ page }) => {
  const errors = watchErrors(page);
  await toCards(page);
  await page.getByLabel("Minimum due").fill("1000");
  await next(page);
  await page.getByRole("button", { name: "See credit health" }).click();
  await expect(page.getByRole("heading", { name: "No score on file" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("₹20,000 owed across ₹60,000 of credit.");
  await expect(page.getByRole("main")).not.toContainText("718");
  await page.reload();
  await expect(page.getByRole("heading", { name: "No score on file" })).toBeVisible();
  await settled(page);
  await noOverflow(page, "own health");
  expect(errors).toEqual([]);
});

test("a rejected entry is explained and kept", async ({ page }) => {
  await toCards(page);
  await page.getByLabel("Minimum due").fill("999999");
  await next(page);
  await expect(page.getByRole("alert").filter({ hasText: /minimum due/i })).toBeVisible();
  await expect(page.getByLabel("Minimum due")).toHaveValue("9,99,999");
});

test("a failed calculation can be retried", async ({ page }) => {
  let fail = true;
  await page.route("**/api/simulate", (route) => (fail ? route.abort() : route.continue()));
  await openHome(page);
  await page.getByRole("main").getByRole("button", { name: "Try demo" }).click();
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(retry).toBeHidden();
  await expect(page.getByRole("main")).toContainText("You’re using 70% of your limit.");
});

test("an expired session is explained and can be restarted", async ({ page, context }) => {
  await openDemo(page);
  await visit(page, "/stress/salary", "What if salary comes late?");
  await context.clearCookies();
  await page.getByRole("slider").fill("11");
  await expect(page.getByText("Your session has expired.")).toBeVisible();
  await page.getByRole("button", { name: "Start a new session" }).click();
  await expect(page.getByText("Your session has expired.")).toBeHidden();
});

for (const width of [390, 768, 1024]) {
  test(`no page scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page);
    const paths = ["/", "/score", "/health", "/health/utilisation", "/plan", "/simulator", "/simulator/split", "/simulator/timing", "/simulator/goal",
      "/stress", "/stress/salary", "/stress/expense", "/progress", "/progress/score", "/progress/statements", "/plans"];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await settled(page);
      await noOverflow(page, `${path} at ${width}`);
    }
  });
}

test("an unknown plan is not found, and old links are redirected", async ({ page }) => {
  await openHome(page);
  await page.goto("/progress/00000000-0000-0000-0000-000000000000");
  await expect(page).toHaveURL(/\/plans\/00000000/);
  await expect(page.getByRole("heading", { name: "Plan not found" })).toBeVisible();
});

test("a late salary can be checked and fixed with the keyboard alone", async ({ page }) => {
  await openDemo(page);
  await visit(page, "/stress/salary", "What if salary comes late?");
  await page.getByRole("slider").focus();
  await page.keyboard.press("Home");
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowRight");
  const fix = page.getByRole("button", { name: "Use this fix" });
  await expect(fix).toBeVisible();
  await fix.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("salary 7 days late")).toBeVisible();
});
