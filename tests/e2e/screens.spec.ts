// Visits all 22 designed screens with the sample data and records them for comparison.
import { expect, test } from "@playwright/test";
import { noOverflow, openDemo, openHome, shot, visit, watchErrors } from "./helpers";

test("the 22 screens render without sideways scroll or script errors", async ({ page }) => {
  const errors = watchErrors(page);
  const capture = async (name: string) => {
    await shot(page, name);
    await noOverflow(page, name);
  };

  await openHome(page);
  await capture("01-home");
  await openDemo(page);
  await visit(page, "/score", "Know your score?");
  await capture("02-score");

  await page.goto("/start?step=1");
  await page.getByLabel("Bank balance today").fill("50000");
  await page.getByLabel("Emergency reserve").fill("5000");
  await capture("03-cash");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What’s coming up?" })).toBeVisible();
  await capture("04-income");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Add your cards" })).toBeVisible();
  await page.getByLabel("Current balance").fill("40000");
  await page.getByLabel("Credit limit").fill("50000");
  await page.getByLabel("Minimum due").fill("2000");
  await page.getByLabel("Due date").fill("2027-01-04");
  await capture("05-cards");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "How much to pay?" })).toBeVisible();
  await capture("06-payment");

  await openDemo(page);
  await capture("07-health");
  const pages: [string, string, string | RegExp][] = [
    ["08-utilisation", "/health/utilisation", "Credit utilisation"],
    ["09-plan", "/plan", "Your improvement plan"],
    ["10-compare", "/simulator", "Decision simulator"],
    ["11-split", "/simulator/split", "Split your payment"],
    ["12-timing", "/simulator/timing", "Pay now or wait?"],
    ["13-goal", "/simulator/goal", "Set a utilisation goal"],
    ["14-stress", "/stress", "Stress tests"],
    ["15-late-salary", "/stress/salary", "What if salary comes late?"],
    ["16-expense", "/stress/expense", "An unexpected expense"],
  ];
  for (const [name, path, heading] of pages) {
    await visit(page, path, heading);
    await capture(name);
  }

  await visit(page, "/plan", "Your improvement plan");
  await page.getByRole("button", { name: "Save plan" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByRole("heading", { name: "Payment checklist" })).toBeVisible();
  await capture("21-checklist");
  await visit(page, "/progress", "Your progress");
  await capture("17-progress");
  await visit(page, "/progress/score", "Record a score");
  await capture("18-record-score");
  await visit(page, "/progress/statements", "Check your statements");
  await capture("19-statements");
  await visit(page, "/plans", "Saved plans");
  await capture("20-saved-plans");

  // Without a score, on the person's own figures.
  await page.getByRole("button", { name: "Help, reset and data options" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await page.getByRole("button", { name: "Delete and start over" }).click();
  await expect(page.getByRole("main").getByRole("button", { name: "Check my credit health" })).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Check my credit health" }).click();
  await page.getByRole("link", { name: "Skip for now" }).click();
  await page.getByLabel("Bank balance today").fill("50000");
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current balance").fill("40000");
  await page.getByLabel("Credit limit").fill("50000");
  await page.getByLabel("Minimum due").fill("2000");
  await page.getByLabel("Due date").fill(new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "See credit health" }).click();
  await expect(page.getByRole("heading", { name: "No score on file" })).toBeVisible();
  await capture("22-no-score");

  expect(errors).toEqual([]);
});
