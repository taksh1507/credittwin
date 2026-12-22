import { expect, test } from "@playwright/test";
import { nav, noOverflow, openDemo, settled, visit, watchErrors } from "./helpers";

test("split repair, late salary, extra bill, goal and timing share one scenario", async ({ page }) => {
  const errors = watchErrors(page);
  await openDemo(page);

  // One rupee short, the smallest fix, and the way back.
  await visit(page, "/simulator/split", "Split your payment");
  await page.getByLabel("Card A amount").fill("13501");
  await expect(page.getByText("₹1 short today")).toBeVisible();
  await expect(page.getByLabel("Card B amount")).toHaveValue("1,499");
  await page.getByRole("button", { name: "Use this split" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Now using ₹13,500 + ₹1,500" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).first().click();
  await settled(page);
  await expect(page.getByLabel("Card A amount")).toHaveValue("12,500");

  // Everything on Card A and a week's delay uses the reserve; the fix keeps the delay.
  await visit(page, "/stress/salary", "What if salary comes late?");
  await page.getByRole("slider").fill("7");
  await expect(page.getByText("Card B’s ₹1,500 minimum falls due before salary arrives.")).toBeVisible();
  await page.getByRole("button", { name: "Use this fix" }).click();
  await expect(page.getByRole("heading", { name: "Your improvement plan" })).toBeVisible();
  await expect(page.getByText("salary 7 days late")).toBeVisible();
  await nav(page, "Simulate");
  await expect(page.getByText("salary 7 days late")).toBeVisible();
  await page.getByRole("button", { name: "Reset to original" }).click();
  await expect(page.getByText("salary 7 days late")).toBeHidden();

  // An extra bill needs a smaller budget, and only a replayed one is offered.
  await visit(page, "/stress/expense", "An unexpected expense");
  await page.getByRole("button", { name: "₹5,000", exact: true }).click();
  await page.getByRole("button", { name: "Adjust budget" }).click();
  await expect(page.getByText("₹5,000 extra expense")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("₹10,000");
  await page.getByRole("button", { name: "Reset to original" }).click();

  await visit(page, "/simulator/goal", "Set a utilisation goal");
  await page.getByLabel("Exact target").fill("20");
  await expect(page.getByRole("main")).toContainText("₹50,000");
  await expect(page.getByText("Within budget")).toBeVisible();
  await page.getByLabel("Payments posted by").fill("2026-12-23");
  await expect(page.getByText("Within budget")).toBeHidden();
  await expect(page.getByRole("button", { name: "Save this goal plan" })).toBeHidden();

  await visit(page, "/simulator/timing", "Pay now or wait?");
  await expect(page.getByRole("heading", { name: /Paying early could show 55% instead of 70%/ })).toBeVisible();

  // Trial changes never touch a recorded score.
  await visit(page, "/progress", "Your progress");
  await expect(page.getByRole("main")).toContainText("Up 6 points since November");
  await expect(page.getByRole("main")).toContainText("718");
  expect(errors).toEqual([]);
});

test("save, reopen, record payments and compare a statement", async ({ page }) => {
  const errors = watchErrors(page);
  await openDemo(page);
  await visit(page, "/plan", "Your improvement plan");
  await page.getByRole("button", { name: "Save plan" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByRole("heading", { name: "Payment checklist" })).toBeVisible();
  const url = page.url();

  // A part payment, then the rest, then posting.
  await page.getByRole("button", { name: /^Mark paid: ₹12,500 to Card A/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount you paid").fill("5000");
  await dialog.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByRole("main")).toContainText("₹5,000 paid so far");
  await page.getByRole("button", { name: /^Mark paid: ₹12,500 to Card A/ }).click();
  await dialog.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByRole("main")).toContainText("1 of 4");
  await page.getByRole("button", { name: /^Confirm posted: Card A/ }).click();
  await dialog.getByRole("button", { name: "Confirm posted" }).click();
  await expect(page.getByRole("main")).toContainText("₹12,500 posted");

  await page.reload();
  await expect(page.getByRole("main")).toContainText("1 of 4");
  await noOverflow(page, "checklist");

  await visit(page, "/progress/statements", "Check your statements");
  const cardA = page.getByRole("form", { name: "Card A statement" });
  await cardA.getByLabel("Observed balance").fill("27500");
  await cardA.getByLabel("As of").fill("2026-12-23");
  await cardA.getByRole("button", { name: "Add observation" }).click();
  await expect(cardA).toContainText("Matches forecast");
  await page.getByText("Other evidence and history").click();
  const samples = page.getByRole("button", { name: /^Add sample:/ });
  expect(await samples.count()).toBeGreaterThanOrEqual(2);
  await noOverflow(page, "statements");

  await visit(page, "/plans", "Saved plans");
  await expect(page.getByRole("main")).toContainText("In progress");
  await page.getByRole("button", { name: "Delete December split plan" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete plan" }).click();
  await expect(page.getByRole("heading", { name: "No saved plans yet" })).toBeVisible();
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Plan not found" })).toBeVisible();
  expect(errors.filter((e) => !e.includes("404"))).toEqual([]);
});

test("scores are added, replaced, edited and deleted by hand", async ({ page }) => {
  await openDemo(page);
  await visit(page, "/progress/score", "Record a score");
  await page.getByLabel("Score on the report").fill("950");
  await page.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByText("Scores go up to 900")).toBeVisible();

  await page.getByLabel("Report date").fill("2026-12-22");
  await page.getByLabel("Score on the report").fill("730");
  await page.getByRole("button", { name: "Save entry" }).click();
  await page.getByRole("button", { name: "Replace entry" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Entry saved." })).toBeVisible();

  await page.getByRole("button", { name: "Edit the 22 Dec 2026 entry" }).click();
  await page.getByLabel("Score on the report").fill("721");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Entry updated." })).toBeVisible();

  await page.getByRole("button", { name: "Delete the 22 Dec 2026 entry" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete entry" }).click();
  await expect(page.getByRole("button", { name: "Delete the 22 Dec 2026 entry" })).toBeHidden();
});
