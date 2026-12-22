import { expect, test } from "@playwright/test";
import { nav, noOverflow, openHealth, settled, shot, watchErrors } from "./helpers";

test("opening decision, repair, shocks, goal, timing, save and evidence", async ({ page }) => {
  const errors = watchErrors(page);
  await openHealth(page);
  await noOverflow(page, "health");
  await shot(page, "01-health");

  await page.getByRole("radio", { name: /All to Card A/ }).check();
  await page.getByRole("button", { name: "Delay the salary and reveal" }).click();
  const reveal = page.locator(".reveal");
  await expect(reveal).toContainText("₹1,500 still needed");
  await expect(reveal).toContainText("₹3,500");
  await expect(reveal.getByRole("row", { name: /Combined usage/ })).toContainText("55%");
  await noOverflow(page, "reveal");
  await reveal.scrollIntoViewIfNeeded();
  await shot(page, "02-same-total-different-result");

  await page.getByRole("button", { name: "Find the smallest fix →" }).click();
  await expect(page).toHaveURL(/tab=fix/);
  await settled(page);
  const live = page.getByRole("status", { name: "Outstanding minimums" });
  await page.getByRole("textbox", { name: "To Card B" }).fill("1499");
  await expect(live).toContainText("Card B minimum still due₹1by");
  await live.scrollIntoViewIfNeeded();
  await shot(page, "03-one-rupee-short");
  await page.getByRole("button", { name: "Move ₹1 more to Card B" }).click();
  await expect(live).toContainText("Card B minimum still due₹0");
  await expect(live).toContainText("Gap to reserve₹0");

  await page.getByRole("button", { name: "Restore original" }).click();
  await settled(page);
  await page.getByRole("button", { name: "Find smallest change" }).click();
  await expect(page.locator(".preview")).toContainText("Move ₹1,500 from Card A to Card B");
  await page.locator(".preview").scrollIntoViewIfNeeded();
  await shot(page, "04-smallest-correction");
  await page.getByRole("button", { name: "Apply to draft" }).click();
  await settled(page);
  await expect(live).toContainText("Card B minimum still due₹0");

  // A changed input changes the answer.
  await nav(page, "My credit health");
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByRole("group", { name: "Card B" }).getByLabel("Minimum due").fill("1800");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await nav(page, "My action plan");
  await page.getByRole("tab", { name: "Fix" }).click();
  await settled(page);
  await expect(live).toContainText("Card B minimum still due₹300");
  await page.getByRole("button", { name: "Find smallest change" }).click();
  await expect(page.locator(".preview")).toContainText("Move ₹300 from Card A to Card B");
  await page.getByRole("button", { name: "Apply to draft" }).click();
  await settled(page);

  // Delay (already on) plus an emergency.
  await page.getByRole("button", { name: "Add ₹5,000 emergency" }).click();
  await settled(page);
  await expect(page.getByRole("complementary", { name: "Proposal summary" })).toContainText("below reserve");
  await page.getByRole("tab", { name: "Stress test" }).click();
  await noOverflow(page, "stress");
  await shot(page, "05-combined-shock");
  await page.getByRole("tab", { name: "Fix" }).click();
  await page.getByRole("button", { name: "Find smallest change" }).click();
  await expect(page.locator(".preview")).toContainText("A different total is needed: ₹10,000 instead of ₹15,000");
  await page.locator(".preview").scrollIntoViewIfNeeded();
  await shot(page, "06-shock-repair");
  await page.getByRole("button", { name: "Apply to draft" }).click();
  await settled(page);
  await expect(live).toContainText("Gap to reserve₹0");

  await page.getByRole("button", { name: "Reset scenario" }).click();
  await settled(page);

  // Back to the sample proposal of ₹15,000 (the shock repair had reduced it).
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByRole("button", { name: "Reset inputs" }).click();
  await settled(page);

  await page.getByRole("tab", { name: "Goal" }).click();
  await page.getByLabel("Posted by").fill("2026-12-23");
  await settled(page);
  await expect(page.locator(".formula")).toContainText("= ₹50,000");
  await expect(page.locator("#tab-panel")).toContainText("Extra funding needed₹35,000");
  await noOverflow(page, "goal");
  await shot(page, "07-goal-early-date");
  await page.getByLabel("Posted by").fill("2026-12-31");
  await settled(page);
  await shot(page, "08-goal-year-end");

  await page.getByRole("tab", { name: "Timing" }).click();
  await page.getByRole("button", { name: /(^|\s)1 Jan$/ }).click();
  await settled(page);
  await expect(page.locator("#tab-panel")).toContainText("Paying early could show 55% instead of 70%");
  await noOverflow(page, "timing");
  await shot(page, "09-timing-early");
  await page.getByRole("button", { name: /10 Jan$/ }).click();
  await settled(page);
  await shot(page, "10-timing-later-review");

  // Keyboard: arrow keys move between tools.
  await page.getByRole("tab", { name: "Timing" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Schedule" })).toHaveAttribute("aria-selected", "true");

  // Start the saved plan from a clean sample with a split that covers both minimums.
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByRole("button", { name: "Reset inputs" }).click();
  await settled(page);
  await page.getByRole("tab", { name: "Fix" }).click();
  await page.getByRole("textbox", { name: "To Card B" }).fill("2500");
  await settled(page);
  await page.getByRole("tab", { name: "Compare" }).click();
  await noOverflow(page, "compare");
  await shot(page, "11-compare");
  await page.getByRole("tab", { name: "Schedule" }).click();
  await page.getByLabel("Name this plan").fill("Balanced early plan");
  await noOverflow(page, "schedule");
  await shot(page, "12-schedule");
  await page.getByRole("button", { name: "Save this plan" }).click();
  await expect(page.getByRole("heading", { name: "Balanced early plan" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Balanced early plan" })).toBeVisible();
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
  await noOverflow(page, "plan detail");
  // The evidence table must be fully visible, not scrolled sideways inside its wrapper.
  const hidden = await page.locator(".stack-table").first().evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth);
  expect(hidden).toBeLessThanOrEqual(0);
  await page.getByRole("heading", { name: "Original, projected, observed" }).scrollIntoViewIfNeeded();
  await shot(page, "13-saved-evidence");
  await page.getByRole("heading", { name: "Timeline" }).scrollIntoViewIfNeeded();
  await shot(page, "14-timeline");

  const records = await timeline.count();
  await page.reload();
  await expect(timeline).toHaveCount(records);
  await nav(page, "My progress");
  await expect(page.getByRole("link", { name: /Balanced early plan/ })).toBeVisible();
  await noOverflow(page, "progress");

  expect(errors).toEqual([]);
});
