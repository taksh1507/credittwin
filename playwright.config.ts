import { defineConfig, devices } from "@playwright/test";

// Uses the installed Google Chrome, so no browser download is needed.
// Set PW_CHANNEL=chromium after `npx playwright install chromium` to use the bundled build.
const channel = process.env.PW_CHANNEL ?? "chrome";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: { baseURL: "http://localhost:3100", channel, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Galaxy S9+"], viewport: { width: 360, height: 780 }, channel } },
  ],
  webServer: { command: "npm run start", url: "http://localhost:3100", reuseExistingServer: true, timeout: 60_000 },
});
