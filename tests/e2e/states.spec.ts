import { expect, test, type Page } from "@playwright/test";
import { advice, ask, nav, next, noOverflow, openExample, openHome, QUESTIONS, shot, watchErrors } from "./helpers";

/** Dates are relative to the day the test runs, because new entries start from today. */
const inDays = (n: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + n * 86_400_000));

async function fillCard(page: Page, minimum: string) {
  const card = page.getByRole("group", { name: /Card 1/ });
  await card.getByLabel("Total you owe now").fill("20000");
  await card.getByLabel("Card limit").fill("60000");
  await card.getByLabel("Minimum due").fill(minimum);
  await card.getByLabel("Due date").fill(inDays(15));
}

test("a person can enter their own details and get advice", async ({ page }) => {
  const errors = watchErrors(page);
  await openHome(page);
  await page.getByRole("link", { name: "Enter my details →" }).click();
  await next(page);
  await expect(page.getByRole("alert").filter({ hasText: "money in your bank" })).toBeVisible();
  await page.getByLabel("Money in your bank today").fill("30000");
  await shot(page, "10-step-money");
  await next(page);
  const first = page.getByRole("group", { name: "Row 1" });
  await first.getByLabel("Amount").fill("40000");
  await first.getByLabel("Next date").fill(inDays(7));
  await noOverflow(page, "money in and out");
  await shot(page, "11-step-in-and-out");
  await next(page);
  await fillCard(page, "1000");
  await noOverflow(page, "cards");
  await shot(page, "12-step-cards");
  await next(page);
  await shot(page, "13-step-choice");
  await page.getByRole("button", { name: "Show my advice" }).click();
  await expect(advice(page).getByRole("heading")).toHaveText("Pay ₹20,000 to Card A today");
  await expect(advice(page)).toContainText("this keeps you safe");
  await expect(page.getByText("This is an example")).toBeHidden();
  await noOverflow(page, "own advice");
  expect(errors).toEqual([]);
});

test("a rejected entry is explained and kept", async ({ page }) => {
  await openHome(page);
  await page.getByRole("link", { name: "Enter my details →" }).click();
  await page.getByLabel("Money in your bank today").fill("30000");
  await next(page);
  await next(page);
  await fillCard(page, "999999");
  await next(page);
  await page.getByRole("button", { name: "Show my advice" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /minimum/i })).toBeVisible();
  await page.getByRole("button", { name: "← Back" }).click();
  await expect(page.getByLabel("Minimum due")).toHaveValue("999999");
});

test("a failed calculation can be retried", async ({ page }) => {
  let fail = true;
  await page.route("**/api/simulate", (route) => (fail ? route.abort() : route.continue()));
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(retry).toBeHidden();
});

test("an expired session is explained and can be restarted", async ({ page, context }) => {
  await openExample(page);
  const late = await ask(page, "What if my salary comes late?");
  await context.clearCookies();
  await late.getByRole("slider").fill("7");
  await expect(page.getByText("Your demo session has expired.")).toBeVisible();
  await page.getByRole("button", { name: "Start a new session" }).click();
  await expect(page.getByText("Your demo session has expired.")).toBeHidden();
  await expect(advice(page)).toBeVisible();
});

test("no page scrolls sideways at tablet width", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await openExample(page);
  for (const name of QUESTIONS) {
    await ask(page, name);
    await noOverflow(page, name);
  }
  await nav(page, "Home");
  await noOverflow(page, "home at 768");
});

test("an unknown plan is not found", async ({ page }) => {
  await openHome(page);
  await page.goto("/progress/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "Plan not found" })).toBeVisible();
});

test("a late salary can be checked and fixed with the keyboard alone", async ({ page }) => {
  await openExample(page);
  await page.getByRole("button", { name: "What if my salary comes late?" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("slider").focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowRight");
  await expect(advice(page)).toContainText("this is not safe");
  await page.getByRole("button", { name: "What if I split the money differently?" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Fix it for me" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status", { name: "Minimum still due after today" })).toContainText("Card B minimum still due₹0");
});
