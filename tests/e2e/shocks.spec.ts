// Active shocks must survive every correction, navigation, save and reload.
import { expect, test, type Page } from "@playwright/test";
import { nav, openDemo, settled, visit, watchErrors } from "./helpers";

const KEY = "credittwin.workspaces.v2";
const BOTH = "salary 7 days late and ₹5,000 extra expense";

/** The active plan exactly as the app holds it. */
const active = (page: Page) =>
  page.evaluate((key) => {
    const saved = JSON.parse(sessionStorage.getItem(key)!);
    return saved[saved.active].profile;
  }, KEY);

async function state(page: Page) {
  const { draft, stress } = await active(page);
  return { A: draft.byCard.A, B: draft.byCard.B, total: draft.total, delay: stress.delayDays, expense: stress.emergency.amount };
}

/** Both shocks, with the corrected ₹8,500 and ₹1,500. */
const CORRECTED = { A: "850000", B: "150000", total: "1000000", delay: 7, expense: "500000" };

/** Replays the active plan through the server engine. */
async function replay(page: Page) {
  const response = await page.request.post("/api/simulate", { data: { profile: await active(page) } });
  expect(response.ok()).toBe(true);
  return (await response.json()).candidate;
}

async function lateSalaryFix(page: Page) {
  await visit(page, "/stress/salary", "What if salary comes late?");
  await page.getByRole("slider").fill("7");
  await settled(page);
  await page.getByRole("button", { name: "Use this fix" }).click();
  await expect(page.getByRole("heading", { name: "Your improvement plan" })).toBeVisible();
  await settled(page);
}

async function extraBillFix(page: Page) {
  await visit(page, "/stress/expense", "An unexpected expense");
  await page.getByRole("button", { name: "₹5,000", exact: true }).click();
  await settled(page);
  await page.getByRole("button", { name: "Adjust budget" }).click();
  await expect(page.getByRole("heading", { name: "Your improvement plan" })).toBeVisible();
  await settled(page);
}

async function bothShocks(page: Page) {
  await openDemo(page);
  await lateSalaryFix(page);
  await extraBillFix(page);
}

async function expectSafe(page: Page) {
  const path = await replay(page);
  expect(path.cash.reserveGap).toBe("0");
  expect(path.minimums.map((m: { status: string }) => m.status)).toEqual(["covered_by_draft", "covered_by_draft"]);
  expect(path.rows.find((r: { id: string }) => r.id === "income-dec").date).toBe("2027-01-06");
}

test("A: an extra bill keeps the salary delay already applied", async ({ page }) => {
  const errors = watchErrors(page);
  await openDemo(page);
  await lateSalaryFix(page);
  expect(await state(page)).toEqual({ A: "1350000", B: "150000", total: "1500000", delay: 7, expense: "0" });

  await visit(page, "/stress/expense", "An unexpected expense");
  await page.getByRole("button", { name: "₹5,000", exact: true }).click();
  await settled(page);
  await expect(page.getByRole("status").filter({ hasText: "salary 7 days late" })).toBeVisible();
  await page.getByRole("button", { name: "Adjust budget" }).click();
  await expect(page.getByRole("heading", { name: "Your improvement plan" })).toBeVisible();
  await settled(page);

  expect(await state(page)).toEqual(CORRECTED);
  await expectSafe(page);
  await expect(page.getByRole("main")).toContainText(BOTH);
  await expect(page.getByRole("main")).toContainText("6 Jan · Salary arrives");
  expect(errors).toEqual([]);
});

test("B: a late salary keeps the extra bill already applied", async ({ page }) => {
  await openDemo(page);
  await extraBillFix(page);
  expect(await state(page)).toEqual({ A: "1000000", B: "0", total: "1000000", delay: 0, expense: "500000" });
  await lateSalaryFix(page);
  expect(await state(page)).toEqual(CORRECTED);
  await expectSafe(page);
});

test("C: editing one active shock leaves the other alone", async ({ page }) => {
  await bothShocks(page);

  await visit(page, "/stress/salary", "What if salary comes late?");
  await page.getByRole("button", { name: "All to Card A" }).click();
  await page.getByRole("slider").fill("10");
  await settled(page);
  await page.getByRole("button", { name: "Use this fix" }).click();
  await expect(page.getByRole("heading", { name: "Your improvement plan" })).toBeVisible();
  await settled(page);
  expect(await state(page)).toEqual({ ...CORRECTED, delay: 10 });

  await visit(page, "/stress/expense", "An unexpected expense");
  await page.getByRole("button", { name: "₹10,000", exact: true }).click();
  await settled(page);
  await page.getByRole("button", { name: /^(Adjust budget|Use this fix)/ }).click();
  await expect(page.getByRole("heading", { name: "Your improvement plan" })).toBeVisible();
  await settled(page);
  expect(await state(page)).toMatchObject({ delay: 10, expense: "1000000" });
  expect((await replay(page)).cash.reserveGap).toBe("0");
});

test("D: shocks are removed one at a time, or all at once", async ({ page }) => {
  await bothShocks(page);

  await page.getByRole("button", { name: "Remove extra expense" }).click();
  await settled(page);
  expect(await state(page)).toMatchObject({ delay: 7, expense: "0" });

  await page.getByRole("button", { name: "Undo" }).click();
  await settled(page);
  await page.getByRole("button", { name: "Remove salary delay" }).click();
  await settled(page);
  expect(await state(page)).toMatchObject({ delay: 0, expense: "500000" });

  await page.getByRole("button", { name: "Reset to original" }).click();
  await settled(page);
  expect(await state(page)).toEqual({ A: "1250000", B: "250000", total: "1500000", delay: 0, expense: "0" });
});

test("E: navigation, saving and reloading keep both shocks", async ({ page }) => {
  await bothShocks(page);
  for (const to of ["Stress", "Simulate", "Progress", "Saved", "Plan"] as const) {
    await nav(page, to);
    await settled(page);
    expect(await state(page)).toEqual(CORRECTED);
  }
  await visit(page, "/simulator/split", "Split your payment");
  await expect(page.getByRole("main")).toContainText(BOTH);

  await visit(page, "/plan", "Your improvement plan");
  await page.getByRole("button", { name: "Save plan" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("7 days late");
  await expect(dialog).toContainText("₹5,000 extra expense");
  await dialog.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByRole("heading", { name: "Payment checklist" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("main")).toContainText("Salary 7 days late");
  await expect(page.getByRole("main")).toContainText("₹5,000 extra expense");

  await nav(page, "Progress");
  await expect(page.getByRole("main")).toContainText("₹5,000 extra expense");

  await visit(page, "/plans", "Saved plans");
  await page.getByRole("link", { name: "Open plan" }).click();
  await page.getByRole("button", { name: "Change my split" }).click();
  await expect(page.getByRole("heading", { name: "Split your payment" })).toBeVisible();
  await settled(page);
  expect(await state(page)).toEqual(CORRECTED);
  await page.reload();
  await settled(page);
  expect(await state(page)).toEqual(CORRECTED);
});

test("F: repeating a correction adds nothing twice", async ({ page }) => {
  await bothShocks(page);
  for (let i = 0; i < 2; i++) {
    await visit(page, "/stress/expense", "An unexpected expense");
    await page.getByRole("button", { name: "All to Card A" }).click();
    await settled(page);
    await page.getByRole("button", { name: /^(Adjust budget|Use this fix)/ }).click();
    await expect(page.getByRole("heading", { name: "Your improvement plan" })).toBeVisible();
    await settled(page);
    expect(await state(page)).toEqual(CORRECTED);
  }
  const path = await replay(page);
  expect(path.rows.filter((r: { id: string }) => r.id === "emergency")).toHaveLength(1);
  expect(path.payments.filter((p: { kind: string }) => p.kind === "draft")).toHaveLength(2);
});

test("G: the correction follows the card's own minimum", async ({ page }) => {
  await openDemo(page);
  await page.evaluate((key) => {
    const saved = JSON.parse(sessionStorage.getItem(key)!);
    for (const plan of [saved.demo.profile, saved.demo.original]) plan.cards[1].minimumDue = "180000";
    sessionStorage.setItem(key, JSON.stringify(saved));
  }, KEY);
  await page.reload();
  await settled(page);
  await lateSalaryFix(page);
  await extraBillFix(page);
  expect(await state(page)).toEqual({ ...CORRECTED, A: "820000", B: "180000" });
  await expectSafe(page);
});

test("the split screen names the current plan and the comparison separately", async ({ page }) => {
  await openDemo(page);
  await visit(page, "/simulator/split", "Split your payment");
  await expect(page.getByRole("main")).toContainText("Current plan: salary on 30 Dec");
  await expect(page.getByRole("main")).toContainText("Stress comparison: salary delayed 7 days, to 6 Jan");
  await page.getByLabel("Card A amount").fill("13501");
  await page.getByRole("button", { name: "Use this split" }).click();
  const confirmed = page.getByRole("status").filter({ hasText: "Now using ₹13,500 + ₹1,500" });
  await expect(confirmed).toContainText("Current plan: salary on 30 Dec");

  await lateSalaryFix(page);
  await visit(page, "/simulator/split", "Split your payment");
  await expect(page.getByRole("main")).toContainText("Current plan: salary delayed 7 days, to 6 Jan");
});

test("editing your own details keeps the active shocks", async ({ page }) => {
  await openDemo(page);
  // The sample's figures, entered as the person's own, with both shocks active.
  await page.evaluate((key) => {
    const saved = JSON.parse(sessionStorage.getItem(key)!);
    const personal = structuredClone(saved.demo);
    personal.profile.stress.delayDays = 7;
    personal.profile.stress.emergency.amount = "500000";
    sessionStorage.setItem(key, JSON.stringify({ ...saved, active: "personal", personal }));
  }, KEY);
  await page.goto("/start?step=4");
  await page.getByRole("button", { name: "See credit health" }).click();
  await expect(page.getByRole("heading", { name: "Credit health", level: 1 })).toBeVisible();
  await settled(page);
  expect(await state(page)).toMatchObject({ delay: 7, expense: "500000" });
});
