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

export const advice = (page: Page) => page.getByRole("region", { name: "Our advice" });

export async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Show me an example" })).toBeEnabled();
}

/** The example profile's advice page. */
export async function openExample(page: Page) {
  await openHome(page);
  await page.getByRole("button", { name: "Show me an example" }).click();
  await expect(advice(page)).toBeVisible();
}

export const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name }).click();

/** Opens one of the questions and returns its answer area. */
export async function ask(page: Page, question: string) {
  const button = page.getByRole("button", { name: question });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  return page.getByRole("region", { name: question });
}

export const QUESTIONS = [
  "What if my salary comes late?",
  "What if I get a surprise expense?",
  "Should I pay now or wait for salary?",
  "How do I use less of my card limit?",
  "What if I split the money differently?",
];

export const next = (page: Page) => page.getByRole("button", { name: "Next →" }).click();
