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

export async function shot(page: Page, name: string) {
  const project = page.viewportSize()!.width < 700 ? "mobile" : "desktop";
  await page.screenshot({ path: `docs/screenshots/${project}-${name}.png`, animations: "disabled", scale: "css" });
}

export async function openHealth(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Asha's credit health" })).toBeVisible();
}

export const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name }).click();

/** Waits until the server has recalculated for the current inputs. */
export const settled = (page: Page) => expect(page.getByText("Calculated from your inputs on the server.")).toBeVisible();
