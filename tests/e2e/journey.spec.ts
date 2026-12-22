import { expect, test } from "@playwright/test";
import { advice, ask, nav, next, noOverflow, openExample, openHome, shot, watchErrors } from "./helpers";

test("advice, the split that matters, shocks, goal, timing, save and evidence", async ({ page }) => {
  const errors = watchErrors(page);
  await openHome(page);
  await noOverflow(page, "home");
  await shot(page, "01-home");

  await openExample(page);
  await expect(advice(page).getByRole("heading")).toHaveText("Pay ₹15,000 to Card A today");
  await expect(advice(page)).toContainText("this keeps you safe");
  await noOverflow(page, "advice");
  await shot(page, "02-advice");

  // A late salary turns the same payment into a missed minimum.
  const late = await ask(page, "What if my salary comes late?");
  await late.getByRole("slider").fill("7");
  await expect(late.getByRole("status")).toContainText("₹1,500 of your ₹5,000 safety money gets used");
  await expect(advice(page)).toContainText("this is not safe");
  await noOverflow(page, "late salary");
  await late.scrollIntoViewIfNeeded();
  await shot(page, "03-late-salary");

  // Same total, different split; then one rupee short.
  const split = await ask(page, "What if I split the money differently?");
  await expect(split.getByRole("group", { name: "All to Card A" })).toContainText("Still to pay after today: ₹1,500");
  await expect(split.getByRole("group", { name: "All to Card A" })).toContainText("55%");
  await expect(split.getByRole("group").nth(1)).toContainText("✓ Safe");
  const due = split.getByRole("status", { name: "Minimum still due after today" });
  await split.getByRole("textbox", { name: "Pay Card A today" }).fill("13501");
  await split.getByRole("textbox", { name: "Pay Card B today" }).fill("1499");
  await expect(due).toContainText("Card B minimum still due₹1pay by 5 Jan");
  await due.scrollIntoViewIfNeeded();
  await shot(page, "04-one-rupee-short");
  await expect(split).toContainText("move ₹1 from Card A to Card B");
  await split.getByRole("button", { name: "Fix it for me" }).click();
  await expect(due).toContainText("Card B minimum still due₹0");

  // A surprise expense on top of the late salary needs a smaller total.
  const surprise = await ask(page, "What if I get a surprise expense?");
  await surprise.getByRole("button", { name: "₹5,000" }).click();
  await expect(surprise.getByRole("status")).toContainText("✕");
  const again = await ask(page, "What if I split the money differently?");
  await expect(again).toContainText("pay ₹10,000 instead of ₹15,000");
  await noOverflow(page, "shock");
  await again.scrollIntoViewIfNeeded();
  await shot(page, "05-combined-shock");
  await page.getByRole("button", { name: "Back to normal" }).click();
  await expect(advice(page)).toContainText("this keeps you safe");

  // A changed input changes the answer.
  await advice(page).getByRole("link", { name: "Change my details" }).click();
  await next(page);
  await next(page);
  await page.getByRole("group", { name: /Card 2/ }).getByLabel("Minimum due").fill("1800");
  await next(page);
  await page.getByRole("button", { name: "Show my advice" }).click();
  await expect(advice(page)).toBeVisible();
  const edited = await ask(page, "What if I split the money differently?");
  await edited.getByRole("textbox", { name: "Pay Card B today" }).fill("0");
  await expect(edited.getByRole("status", { name: "Minimum still due after today" })).toContainText("Card B minimum still due₹1,800");

  // Goal and timing use the example again.
  await openExample(page);
  const goal = await ask(page, "How do I use less of my card limit?");
  await goal.getByLabel("By which date?").fill("2026-12-23");
  await expect(goal).toContainText("You need to pay ₹50,000. You are short by ₹35,000.");
  await noOverflow(page, "goal");
  await goal.scrollIntoViewIfNeeded();
  await shot(page, "06-goal");

  const timing = await ask(page, "Should I pay now or wait for salary?");
  await timing.getByLabel(/checking your credit report/).fill("2027-01-01");
  await expect(timing).toContainText("Paying early could show 55% instead of 70%");
  await noOverflow(page, "timing");
  await timing.scrollIntoViewIfNeeded();
  await shot(page, "07-pay-now-or-wait");

  // Save a split that pays both cards today.
  const chosen = await ask(page, "What if I split the money differently?");
  await chosen.getByRole("textbox", { name: "Pay Card A today" }).fill("12500");
  await chosen.getByRole("textbox", { name: "Pay Card B today" }).fill("2500");
  await expect(advice(page).getByRole("heading")).toContainText("₹2,500 to Card B");
  await page.getByRole("button", { name: "Save my plan" }).click();
  await expect(page.getByRole("heading", { name: /^Plan from/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Plan from/ })).toBeVisible();
  await noOverflow(page, "saved plan");
  await shot(page, "08-saved-plan");

  await page.getByText("Check against your bank or credit report (optional)").click();
  const samples = page.getByRole("button", { name: /^Add sample:/ });
  const timeline = page.locator(".timeline > li");
  const count = await samples.count();
  expect(count).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < count; i++) {
    const before = await timeline.count();
    await samples.nth(i).click();
    await expect.poll(() => timeline.count()).toBeGreaterThan(before);
    await expect(samples.nth(i)).toBeEnabled();
  }
  for (const status of ["Matches forecast", "Await newer data", "Check for an update", "Discrepancy"]) {
    await expect(page.locator(".timeline")).toContainText(status);
  }
  await noOverflow(page, "evidence");
  // The evidence table must be fully visible, not scrolled sideways inside its wrapper.
  const hidden = await page.locator(".stack-table").first().evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth);
  expect(hidden).toBeLessThanOrEqual(0);
  await page.getByRole("heading", { name: "Original, projected, observed" }).scrollIntoViewIfNeeded();
  await shot(page, "09-evidence");

  // The to-do list ticks off the rest.
  const paid = page.getByRole("button", { name: "I paid this" });
  for (let left = await paid.count(); left > 0; left--) {
    const before = await timeline.count();
    await paid.first().click();
    await expect.poll(() => timeline.count()).toBeGreaterThan(before);
  }
  await expect(paid).toHaveCount(0);

  const records = await timeline.count();
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Plan from/ })).toBeVisible();
  await page.getByText("Check against your bank or credit report (optional)").click();
  await expect(timeline).toHaveCount(records);
  await nav(page, "My saved plans");
  await expect(page.getByRole("link", { name: /Plan from/ }).first()).toBeVisible();
  await noOverflow(page, "saved plans");

  expect(errors).toEqual([]);
});
