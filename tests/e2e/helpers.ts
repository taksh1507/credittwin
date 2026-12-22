import { expect, type Page } from "@playwright/test";

/** Collects script errors and unexpected console errors for the whole test. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

export async function noOverflow(page: Page, where: string) {
  const width = page.viewportSize()!.width;
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scroll, `horizontal overflow on ${where}`).toBeLessThanOrEqual(width);
}

/** Waits until nothing is loading or being recalculated. */
export async function settled(page: Page) {
  await expect(page.locator(".skeleton, .stale")).toHaveCount(0);
  await expect(page.getByText("Calculating…")).toHaveCount(0);
}

export async function shot(page: Page, name: string) {
  const project = page.viewportSize()!.width < 700 ? "mobile" : "desktop";
  await settled(page);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `docs/screenshots/${project}-${name}.png`, fullPage: true, animations: "disabled", scale: "css" });
}

export async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("button", { name: "Try demo" })).toBeEnabled();
}

export async function openDemo(page: Page) {
  await openHome(page);
  await page.getByRole("main").getByRole("button", { name: "Try demo" }).click();
  await expect(page.getByRole("heading", { name: "Credit health", level: 1 })).toBeVisible();
  await settled(page);
}

export async function visit(page: Page, path: string, heading: string | RegExp) {
  await page.goto(path);
  await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  await settled(page);
}

/** The header links on wide screens, the floating bar on phones. */
export const nav = (page: Page, name: "Health" | "Plan" | "Simulate" | "Stress" | "Progress" | "Saved") => {
  const long = { Health: "Credit health", Plan: "Improvement plan", Simulate: "Simulator", Stress: "Stress tests", Progress: "Progress", Saved: "Saved plans" }[name];
  return page.viewportSize()!.width <= 840
    ? page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name }).click()
    : page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: long }).click();
};
